/* Review-only editorial workspace. No database writes, browser persistence, or delivery API. */
(function (global) {
  'use strict';
  const desks = ['Physical AI','Robots at Work','Humanoid Watch','Las Vegas Robotics','LV Robotics Research',"The President's Perspective"];
  const text = (v, max=2000) => typeof v === 'string' ? v.trim().slice(0,max) : '';
  const date = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
  function url(v) {
    if(typeof v !== 'string' || v.length>1500 || /[\s\\]/.test(v)) return null;
    try { const u=new URL(v); return u.protocol==='https:' && !u.username && !u.password && u.hostname.includes('.') && !u.port ? u.href : null; } catch { return null; }
  }
  function parsePacket(p) {
    if(!p || p.schema!==1 || !date(p.date_pacific) || !['review_required','hold_no_reviewed_headlines'].includes(p.status) ||
       !['daily_candidates','weekly_reviewed_headlines','manual_editor_notes'].every(k=>Array.isArray(p[k]) && p[k].length<=250)) throw Error('Select a valid editorial-desk.json from the daily review artifact.');
    const items=new Map();
    for(const [key,origin] of [['daily_candidates','New candidate'],['weekly_reviewed_headlines','Committed headline'],['manual_editor_notes','Manual research note']]){
      for(const n of p[key]){
        if(!n || typeof n!=='object') throw Error('Invalid story record.');
        const link=url(n.url), headline=text(n.title||n.headline,300), source=text(n.source,120);
        const stamp=n.published_at;
        let day=text(stamp,10);
        if(typeof stamp==='string' && stamp.length>10 && !Number.isNaN(Date.parse(stamp))){
          const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(stamp));
          const part=t=>parts.find(p=>p.type===t).value;
          day=part('year')+'-'+part('month')+'-'+part('day');
        }
        if(!link || !headline || !source || !date(day) || day>p.date_pacific || !desks.slice(0,5).includes(n.section)) throw Error('Invalid story metadata.');
        const previous=items.get(link);
        const record={url:link,title:headline,source,date:day,section:n.section,origin,evidence:text(n.evidence_hint||n.evidence_type,300)||'Evidence not assessed',
          proposed:text(n.observation,2000),question:text(n.question,1000),background:n.date_context==='background'||Date.parse(day)<Date.parse(p.date_pacific)-6*86400000,
          selected:false,verified:false,analysis:''};
        if(!previous || origin==='Manual research note') items.set(link,record);
      }
    }
    return {date:p.date_pacific,items:[...items.values()],packet:p};
  }
  function edition(s) {
    const stories=s.items.filter(n=>n.selected);
    if(!date(s.date)||!text(s.title,150)||!stories.length||stories.length>12) throw Error('Enter an edition title and select 1–12 stories.');
    if(stories.some(n=>!n.verified || !text(n.analysis,2000))) throw Error('Every selected story needs a source check and editorial analysis.');
    if(!stories.some(n=>n.url===s.feature)) throw Error('Choose a selected story for the homepage.');
    if(s.perspective.trim()&&!s.perspectiveApproved) throw Error('Confirm the President’s Perspective is authorized.');
    return {schema:1,type:'lv-editorial-release',date:s.date,title:text(s.title,150),stories:stories.map(n=>({title:n.title,url:n.url,source:n.source,date:n.date,section:n.section,evidence:n.evidence,background:n.background,analysis:text(n.analysis,2000)})),feature:s.feature,perspective:text(s.perspective,4000),approved:true};
  }
  function preview(s) {
    const selected=s.items.filter(n=>n.selected);
    return [s.title,'LV Robotics Weekly Brief | '+s.date,'',...selected.flatMap(n=>[n.title,n.section+' | '+n.source+' | '+n.date+(n.background?' | Background':''),n.analysis||'[Editorial analysis required]', 'Source: '+n.url,'']),...(s.perspective.trim()?["The President’s Perspective",s.perspective,'']:[])].join('\n');
  }
  function social(s) {
    const n=s.items.find(n=>n.selected&&n.url===s.feature);
    if(!n) throw Error('Choose a featured story first.');
    return {linkedin:n.title+'\n\n'+n.analysis+'\n\nSource: '+n.url+'\n\nLV Robotics Weekly Brief — https://www.lvrobotics.org/news/briefs/',x:('LV Robotics | '+n.title).slice(0,220)+' https://www.lvrobotics.org/news/briefs/'};
  }
  let root=null,state=null,authorize=null,generation=0;
  function node(tag,content,cls){const n=document.createElement(tag);if(content!==undefined)n.textContent=content;if(cls)n.className=cls;return n;}
  function input(tag,value,placeholder,max,change,onEdit=invalidate){const n=node(tag);n.value=value;n.placeholder=placeholder;n.maxLength=max;n.addEventListener('input',()=>{change(n.value);onEdit();});return n;}
  function check(label,value,change){const l=node('label',undefined,'ed-check'),i=node('input');i.type='checkbox';i.checked=value;i.addEventListener('change',()=>{change(i.checked);invalidate();});l.append(i,document.createTextNode(label));return l;}
  function button(label,action,cls=''){const b=node('button',label,'ed-button '+cls);b.type='button';b.addEventListener('click',action);return b;}
  function message(t){const n=root?.querySelector('[data-message]');if(n)n.textContent=t;}
  function invalidate(){if(!state)return;state.approved=false;state.socialApproved=false;const p=root?.querySelector('[data-preview]');if(p)p.textContent=preview(state); const status=root?.querySelector('[data-approval]');if(status)status.textContent='Draft · changes require review';const btn=root?.querySelector('[data-export]');if(btn)btn.disabled=true;const b=root?.querySelector('[data-social-export]');if(b)b.disabled=true;}
  async function gated(action){const revision=generation;try{const allowed=authorize && await authorize();if(revision!==generation || !root)return;if(!allowed){state=null;render();message('Your administrator access changed. Reload and sign in.');return;}await action();}catch(e){message(e.message||'Unable to complete action.');}}
  function invalidateSocial(){if(!state)return;state.socialApproved=false;const b=root?.querySelector('[data-social-export]');if(b)b.disabled=true;}
  function download(name,content,type='application/json'){const blob=new Blob([content],{type});const a=node('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
  function loadDraft(raw) {
    const p=parsePacket(raw.type==='lv-editorial-workspace'?raw.packet:raw);
    state={...p,title:'The LV Robotics Weekly Brief',perspective:'',perspectiveApproved:false,feature:'',approved:false,socialApproved:false,linkedin:'',x:''};
    if(raw.type==='lv-editorial-workspace'){
      state.title=text(raw.title,150)||state.title;state.perspective=text(raw.perspective,4000);
      for(const item of state.items){const saved=Array.isArray(raw.edits)&&raw.edits.find(e=>e&&e.url===item.url);if(saved){item.selected=saved.selected===true;item.analysis=text(saved.analysis);}}
      state.feature=state.items.some(n=>n.selected&&n.url===raw.feature)?raw.feature:'';
      state.linkedin=text(raw.linkedin,3000);state.x=text(raw.x,280);
    }
    render();message('Imported '+state.items.length+' sources. Verify original links and edit your analysis before approving.');
  }
  function mount(element,guard){root=element;authorize=guard;generation++;state=null;render();}
  function clear(){generation++;state=null;authorize=null;if(root)root.replaceChildren();root=null;}
  function render(){
    if(!root)return;root.replaceChildren();
    const head=node('div',undefined,'ed-header'),h=node('div');h.append(node('p','LV ROBOTICS NEWSROOM','ed-kicker'),node('h2','The Editor-in-Chief'),node('p','Review the evidence. Write the analysis. Approve the edition.'));head.append(h,node('span','Review only','ed-pill'));root.append(head);
    const toolbar=node('div',undefined,'ed-toolbar'),label=node('label','Import editorial desk or saved workspace'),file=node('input');file.type='file';file.accept='.json,application/json';file.addEventListener('change',()=>gated(async()=>{const f=file.files[0];if(!f)return;if(f.size>2e6)throw Error('File must be below 2 MB.');const revision=generation;const raw=JSON.parse(await f.text());if(root&&revision===generation)loadDraft(raw);}));
    label.append(file);toolbar.append(label);const runs=node('a','Daily news review runs ↗');runs.href='https://github.com/ugobe007/LV-Robotics/actions/workflows/news-refresh.yml';runs.target='_blank';runs.rel='noopener noreferrer';toolbar.append(runs);
    if(state)toolbar.append(button('Save workspace',()=>gated(()=>download('lv-editorial-workspace.json',JSON.stringify({schema:1,type:'lv-editorial-workspace',packet:state.packet,title:state.title,perspective:state.perspective,feature:state.feature,linkedin:state.linkedin,x:state.x,edits:state.items.map(n=>({url:n.url,selected:n.selected,analysis:n.analysis}))},null,2)))));
    root.append(toolbar);const msg=node('p','Download and extract editorial-desk.json from the daily-news-review artifact. Drafts stay in memory unless you save a workspace file.','ed-message');msg.dataset.message='';msg.setAttribute('role','status');root.append(msg);
    if(!state){root.append(node('div','No editorial packet loaded. Import a daily review packet to begin.','ed-empty'));return;}
    const layout=node('div',undefined,'ed-layout'), queue=node('div',undefined,'ed-panel'),work=node('div',undefined,'ed-panel');
    queue.append(node('h3','Story desk'),node('p',state.items.length+' sources · '+state.date+' Pacific'));
    const filter=node('select');for(const d of ['All desks',...desks.slice(0,5)]){const o=node('option',d);o.value=d;filter.append(o);}queue.append(filter);const cards=node('div',undefined,'ed-cards');queue.append(cards);
    function drawCards(){cards.replaceChildren();for(const n of state.items.filter(n=>filter.value==='All desks'||n.section===filter.value)){const c=node('article',undefined,'ed-story');c.append(node('p',n.section+' · '+n.origin+(n.background?' · Background':''),'ed-meta'),node('h4',n.title),node('p',n.source+' · '+n.date),node('p',n.evidence,'ed-evidence'));const a=node('a','Open original source ↗');a.href=n.url;a.target='_blank';a.rel='noopener noreferrer';c.append(a);if(n.proposed)c.append(node('p','Proposed observation: '+n.proposed));if(n.question)c.append(node('p','Verification question: '+n.question));c.append(check('Include in edition',n.selected,v=>{n.selected=v;if(!v&&state.feature===n.url)state.feature='';refreshFeature();}));c.append(check('I checked the original source and evidence status',n.verified,v=>n.verified=v));const l=node('label','My editorial analysis');l.append(input('textarea',n.analysis,'Why this matters; qualify claims and limitations.',2000,v=>n.analysis=v));c.append(l);cards.append(c);}if(!cards.children.length)cards.append(node('p','No sources in this desk.'));}
    filter.addEventListener('change',drawCards);
    work.append(node('h3','Compose edition'));const title=node('label','Edition title');title.append(input('input',state.title,'Edition title',150,v=>state.title=v));work.append(title);
    const feature=node('select');const fl=node('label','Homepage featured story');fl.append(feature);work.append(fl);
    function refreshFeature(){feature.replaceChildren(node('option','Choose a selected story'));feature.firstChild.value='';for(const n of state.items.filter(n=>n.selected)){const o=node('option',n.title);o.value=n.url;feature.append(o);}feature.value=state.feature;}
    feature.addEventListener('change',()=>{state.feature=feature.value;invalidate();});refreshFeature();drawCards();
    const perspective=node('label','President’s Perspective (optional)');perspective.append(input('textarea',state.perspective,'Write your own commentary.',4000,v=>{state.perspective=v;state.perspectiveApproved=false;authBox.querySelector('input').checked=false;}));work.append(perspective);
    const authBox=check('I authorize this commentary for publication',state.perspectiveApproved,v=>state.perspectiveApproved=v);work.append(authBox);
    work.append(node('h3','Newsletter preview'));const pre=node('pre',preview(state),'ed-preview');pre.dataset.preview='';work.append(pre);
    const status=node('p','Draft · changes require review','ed-message');status.dataset.approval='';work.append(status);
    const ex=button('Export approved website edition',()=>gated(()=>{if(!state.approved)throw Error('Approve the current edition first.');download('lv-editorial-release-'+state.date+'.json',JSON.stringify(edition(state),null,2));message('Release packet exported, not published. Submit it for a separate GitHub publishing PR.');}));ex.dataset.export='';ex.disabled=true;
    work.append(button('Approve current edition',()=>gated(()=>{edition(state);state.approved=true;ex.disabled=false;status.textContent='Approved for export · not published';message('Edition approved for export. Website publication still requires a separate PR.');}),'ed-primary'),ex,button('Export newsletter text draft',()=>gated(()=>{if(!state.approved)throw Error('Approve the current edition first.');edition(state);download('lv-weekly-brief-'+state.date+'.txt',preview(state),'text/plain');message('Text draft exported. No email has been sent.');})));
    work.append(node('h3','Social drafts'),node('p','Separate review for LinkedIn and X. No posting connection.'));
    const linked=input('textarea',state.linkedin,'LinkedIn draft',3000,v=>state.linkedin=v,invalidateSocial),x=input('textarea',state.x,'X draft (280 characters)',280,v=>state.x=v,invalidateSocial);const ll=node('label','LinkedIn'),xl=node('label','X');ll.append(linked);xl.append(x);
    const sx=button('Export reviewed social drafts',()=>gated(()=>{if(!state.approved||!state.socialApproved)throw Error('Approve the current edition and social drafts first.');download('lv-social-drafts-'+state.date+'.json',JSON.stringify({schema:1,status:'approved_for_manual_review',send:false,posted:false,linkedin:state.linkedin,x:state.x},null,2));}));sx.dataset.socialExport='';sx.disabled=true;
    work.append(button('Create social drafts from featured story',()=>{try{const d=social(state);linked.value=state.linkedin=d.linkedin;x.value=state.x=d.x;invalidateSocial();}catch(e){message(e.message);}}),ll,xl,button('Approve social drafts',()=>gated(()=>{if(!state.approved)throw Error('Approve the current edition first.');if(!state.linkedin.trim()||!state.x.trim()||state.x.length>280)throw Error('Review both social drafts; X must be 280 characters or fewer.');state.socialApproved=true;sx.disabled=false;message('Social drafts approved for manual review. Nothing posted.');})),sx);
    layout.append(queue,work);root.append(layout);
  }
  const api={parsePacket,edition,preview,social,mount,clear};
  if(typeof module!=='undefined')module.exports=api;else global.LVEditor=api;
})(typeof window!=='undefined'?window:globalThis);
