/* Resilient public calendar. No server writes or sync calls from visitors. */
(function (root) {
  'use strict';
  const GROUP = 'https://www.meetup.com/las-vegas-robotics-meetup/events/';
  const TZ = 'America/Los_Angeles';
  const archive = [
    {meetup_event_id:'317541729',title:'Building Humanoids',start_date:'2026-12-10T17:30:00-08:00',end_date:'2026-12-10T19:30:00-08:00',location_name:'Pololu Corporation · Las Vegas',status:'published'},
    {meetup_event_id:'316886110',title:'From Prototype to Production Robot',start_date:'2026-10-22T17:30:00-07:00',end_date:'2026-10-22T19:30:00-07:00',location_name:'2200 Via Inspirada · Henderson',status:'published'},
    {meetup_event_id:'316423143',title:'Foundational Models',start_date:'2026-09-17T17:30:00-07:00',end_date:'2026-09-17T19:30:00-07:00',location_name:'Pololu Robotics and Electronics · Las Vegas',status:'published'}
  ].map(e=>({...e,registration_url:GROUP+e.meetup_event_id+'/'}));
  function meetupId(event) {
    try {
      const url = new URL(event.registration_url);
      if (url.protocol==='https:' && ['www.meetup.com','meetup.com'].includes(url.hostname) && !url.username && !url.password) {
        const result=url.pathname.match(/^\/las-vegas-robotics-meetup\/events\/(\d+)\/?$/i);
        if(result) return result[1];
      }
    } catch (_) { /* optional URL */ }
    const id=String(event.meetup_event_id || '');
    return /^\d+$/.test(id) ? id : '';
  }
  function eventDate(event) {
    const date=Date.parse(event.start_date);
    return Number.isFinite(date) ? date : NaN;
  }
  function identity(event) {
    return event.title.trim().toLowerCase().replace(/\s+/g,' ')+'|'+eventDate(event);
  }
  function mergeEvents(database, baseline=archive) {
    const rows=new Map();
    const titleDate=new Map();
    for (const e of [...baseline,...database]) {
      if (!e || typeof e.title!=='string' || !e.title.trim() || !Number.isFinite(eventDate(e)) || !['published','completed'].includes(e.status)) continue;
      const id=meetupId(e);
      const nameDate=identity(e);
      const key=(id && 'meetup:'+id) || titleDate.get(nameDate) || 'title:'+nameDate;
      const previousKey=titleDate.get(nameDate);
      const previous=rows.get(key) || rows.get(previousKey);
      // Do not discard verified Meetup URL when a manual duplicate has no URL.
      const merged={...previous,...e};
      const canonicalId=id || (previous && meetupId(previous));
      if(canonicalId){merged.meetup_event_id=canonicalId;merged.registration_url=GROUP+canonicalId+'/';}
      const canonicalKey=canonicalId ? 'meetup:'+canonicalId : key;
      if(previousKey && previousKey!==canonicalKey) rows.delete(previousKey);
      if(key!==canonicalKey) rows.delete(key);
      rows.set(canonicalKey, merged);
      titleDate.set(nameDate, canonicalKey);
    }
    return [...rows.values()];
  }
  function partition(events, now=Date.now()) {
    const upcoming=events.filter(e=>eventDate(e)>=now && e.status==='published').sort((a,b)=>eventDate(a)-eventDate(b));
    const past=events.filter(e=>eventDate(e)<now).sort((a,b)=>eventDate(b)-eventDate(a));
    return {upcoming,past};
  }
  function filterPast(events, query='', year='') {
    const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return events.filter(e=>{
      const text=[e.title,e.location_name,e.short_description].filter(Boolean).join(' ').toLowerCase();
      return (!year || dateText(e,{year:'numeric'})===year) && words.every(word=>text.includes(word));
    });
  }
  function detailsUrl(e) {
    const id=meetupId(e);
    if(id) return GROUP+id+'/';
    return typeof e.slug==='string' && e.slug ? 'event.html?slug='+encodeURIComponent(e.slug) : GROUP;
  }
  function dateText(e,opts) {
    return new Intl.DateTimeFormat('en-US',{timeZone:TZ,...opts}).format(new Date(e.start_date));
  }
  function element(tag, cls, value) {
    const el=document.createElement(tag);
    if(cls) el.className=cls;
    if(value!==undefined) el.textContent=value;
    return el;
  }
  function link(url,cls,label) {
    const a=element('a',cls,label); a.href=url; return a;
  }
  function upcomingCard(e) {
    const card=element('article','event-card');
    const imageURL = typeof e.image_url === 'string' && (/^https:\/\//i.test(e.image_url) || /^images\//.test(e.image_url)) ? e.image_url : '';
    if(imageURL){
      const visual=link(detailsUrl(e),'event-visual','');
      const img=element('img','event-image');
      img.src=imageURL;img.alt=e.title;img.loading='lazy';
      visual.append(img);card.classList.add('event-card-featured');card.append(visual);
    }
    const meta=element('div','event-meta-wrap');
    const date=element('div','event-date');
    date.append(element('span','month',dateText(e,{month:'short'})),element('span','day',dateText(e,{day:'numeric'})));
    const details=element('div','event-details');
    const id=meetupId(e);
    details.append(element('h3','',e.title));
    if(e.reason_to_attend || e.short_description) details.append(element('p','event-why-attend',e.reason_to_attend || e.short_description));
    details.append(element('p','event-time',dateText(e,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})),
      element('p','event-location', ['virtual','online'].includes(e.location_type) ? 'Online event' : e.location_name || 'Location to be announced'),
      link(detailsUrl(e),'btn btn-small',id?'View on Meetup':'View details'));
    meta.append(date,details);card.append(meta);return card;
  }
  function pastCard(e) {
    const card=link(detailsUrl(e),'past-event-card','');
    const date=element('div','past-event-date');
    date.append(element('span','m',dateText(e,{month:'short',day:'numeric'})),element('span','y',dateText(e,{year:'numeric'})));
    const body=element('div','past-event-body');
    body.append(element('h3','',e.title),element('p','past-event-meta',e.location_name||'Las Vegas, NV'));
    card.append(date,body);
    if(e.current_attendees>0) card.append(element('span','past-event-attendees',String(e.current_attendees)+' attendees'));
    return card;
  }
  function render(rows, live) {
    if(typeof document==='undefined') return;
    const upcoming=document.querySelector('#events .events-grid');
    const past=document.querySelector('#past-events .past-events-grid');
    if(!upcoming || !past) return;
    const split=partition(mergeEvents(rows));
    const fullPage=!!document.getElementById('event-filters');
    upcoming.replaceChildren(...split.upcoming.slice(0,fullPage?12:3).map(upcomingCard));
    if(!split.upcoming.length){
      const empty=element('div','events-empty');
      empty.append(element('h3','',live?'New events coming soon':'Check Meetup for upcoming events'),
        element('p','',live?'See our Meetup calendar for the latest announcements.':'The website calendar is temporarily unavailable. Visit our official Meetup calendar for current listings.'),
        link(GROUP,'btn btn-primary','View Meetup calendar'));
      upcoming.append(empty);
    }
    if(fullPage) {
      const filter=document.getElementById('event-filters');
      const search=document.getElementById('event-search');
      const year=document.getElementById('event-year');
      const results=document.getElementById('event-results');
      const previousYear=year.value;
      const years=[...new Set(split.past.map(e=>dateText(e,{year:'numeric'})))].sort().reverse();
      year.replaceChildren(element('option','','All years'));
      year.firstChild.value='';
      for(const value of years) { const option=element('option','',value);option.value=value;year.append(option); }
      year.value=years.includes(previousYear)?previousYear:'';
      function apply() {
        const found=filterPast(split.past,search.value,year.value);
        past.replaceChildren(...found.map(pastCard));
        if(!found.length) past.append(element('p','lv-event-note','No past events match these filters.'));
        results.textContent=found.length+' of '+split.past.length+' available past events';
      }
      search.oninput=apply;year.onchange=apply;
      document.getElementById('event-reset').onclick=()=>{search.value='';year.value='';apply();search.focus();};
      filter.hidden=false;apply();
    } else past.replaceChildren(...split.past.slice(0,24).map(pastCard));
    const note=document.getElementById('event-calendar-status');
    if(note) note.textContent=live?'Event listings from our website and verified Meetup archive.':'Showing verified Meetup archive; live listings may be unavailable.';
  }
  let active;
  function refreshRows(loadRows) {
    if(active)return active;
    render([],false);
    active=(async()=>{
      try{
        const result=await loadRows();
        if(result) render(result.rows,result.complete);
      } catch(err) { console.warn('Live event calendar unavailable; verified archive retained.',err); }
    })();
    return active;
  }
  function refresh(getClient) {
    return refreshRows(async()=>{
        const client=await getClient();
        if(!client)return;
        const now=new Date().toISOString();
        const queries=await Promise.allSettled([
          client.from('events').select('*').eq('status','published').gte('start_date',now).order('start_date',{ascending:true}).limit(12),
          client.from('events').select('*').in('status',['published','completed']).lt('start_date',now).order('start_date',{ascending:false}).limit(100)
        ]);
        const good=queries.filter(r=>r.status==='fulfilled' && !r.value.error && Array.isArray(r.value.data));
        return {rows:good.flatMap(r=>r.value.data),complete:good.length===2};
    });
  }
  const api={archive,meetupId,mergeEvents,partition,filterPast,detailsUrl,refresh,refreshRows};
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  else root.LVEventCalendar=api;
})(typeof globalThis!=='undefined'?globalThis:this);
