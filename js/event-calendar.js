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
  function localDay(time) {
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(time)).map(p=>[p.type,p.value]));
    return parts.year+'-'+parts.month+'-'+parts.day;
  }
  function showSaveDate(rows, now=Date.now(), day='2027-01-21') {
    return localDay(now)<=day && !rows.some(e=>e.status==='published' && Number.isFinite(eventDate(e)) && localDay(eventDate(e))===day);
  }
  // Assign each image once across the complete calendar, before filtering.
  const reservedPhotos=["images/community-1.jpg", "images/community-collection/humanoid-demo.webp", "images/community-collection/interview.webp", "images/community-collection/research-conversation.webp", "images/community-collection/stage-talk.webp", "images/community-collection/student-robot.webp", "images/community-collection/ted-larson.webp", "images/community-collection/todd.webp", "images/editorial/atlas.jpg", "images/editorial/first-robot.jpg", "images/editorial/mobile-manipulator.jpg", "images/editorial/spot.jpg", "images/editorial/unitree-g1.jpg", "images/editorial/valkyrie.jpg", "images/hero/community.jpg", "images/hero/gxo-apollo-hero.png", "images/hero/robot-vegas.jpg", "images/hero/unitree-running.jpg", "images/photo-library/ameca.jpg", "images/photo-library/androids.webp", "images/photo-library/bellabot.jpg", "images/photo-library/carton-line.webp", "images/photo-library/delivery-miami.jpg", "images/photo-library/dexterous-testbed.jpg", "images/photo-library/factory-machine.jpg", "images/photo-library/figure-kitchen.webp", "images/photo-library/food-packaging.webp", "images/photo-library/food-service.webp", "images/photo-library/humanoid-handling.webp", "images/photo-library/humanoid-line.webp", "images/photo-library/industrial-arm.jpg", "images/photo-library/kuka-production.webp", "images/photo-library/mercedes-workstation.webp", "images/photo-library/mobility-expo.jpg", "images/photo-library/nao.jpg", "images/photo-library/packaging-arm.webp", "images/photo-library/pepper.jpg", "images/photo-library/precision-tool.jpg", "images/photo-library/reem-c.jpg", "images/photo-library/robot-expo-2.jpg", "images/photo-library/science-festival.jpg", "images/photo-library/student-competition.jpg", "images/photo-library/unitree-goodwood.jpg", "images/photo-library/waymo.jpg"];
  const illustrativeByTitle={
    'lunar robots':'images/photo-library/lunabotics.jpg',
    'robots in the sky':'images/photo-library/drone-test.jpg',
    'building humanoids':'images/photo-library/humanoid-fleet.webp',
    'from prototype to production robot':'images/photo-library/staubli.jpg',
    'foundational models':'images/photo-library/humanoid-programming.jpg',
    'robots at work':'images/editorial/factory-palletizing.jpg',
    'robot builders':'images/editorial/first-arena.jpg',
    'robots in space':'images/editorial/perseverance.jpg',
    'robots in healthcare — ai embodied robots as care providers':'images/editorial/surgical-xi.jpg'
  };
  function listingPhoto(e){
    if(typeof e.image_url!=='string')return '';
    if(/^\/?images\/[a-z0-9_./-]+$/i.test(e.image_url)&&!e.image_url.split('/').includes('..'))return e.image_url;
    try {const u=new URL(e.image_url);if(u.protocol==='https:'&&!u.username&&!u.password)return u.href;}catch{}
    return '';
  }
  function photoKey(value){
    const u=new URL(value,'https://www.lvrobotics.org/');
    if(['www.lvrobotics.org','lvrobotics.org','lv-robotics.fly.dev'].includes(u.hostname))u.hostname='www.lvrobotics.org';
    if(u.hostname==='www.lvrobotics.org'||u.hostname==='images.unsplash.com'||u.pathname.includes('/storage/v1/object/public/'))u.search='';
    u.hash='';return u.href;
  }
  function fallbackPhoto(e){return illustrativeByTitle[e.title.trim().toLowerCase()]||'';}
  const illustrativeCredits={
    'images/photo-library/staubli.jpg':'Clemenspool · CC0 1.0',
    'images/photo-library/lunabotics.jpg':'NASA / Cory S Huston · public domain',
    'images/photo-library/drone-test.jpg':'Natasha L. / Lupinia Studios · CC0',
    'images/photo-library/humanoid-fleet.webp':'Courtesy of LV Robotics',
    'images/photo-library/humanoid-programming.jpg':'ZhanatKappassov · CC0 1.0',
    'images/editorial/factory-palletizing.jpg':'KUKA / Bachmann · public domain',
    'images/editorial/first-arena.jpg':'Gracielaaleon · CC0',
    'images/editorial/perseverance.jpg':'NASA/JPL-Caltech/MSSS',
    'images/editorial/surgical-xi.jpg':'Alvarogarciamd · CC BY-SA 4.0'
  };
  function fallbackLabel(url){return 'Illustrative robotics photo'+(illustrativeCredits[url]?' · '+illustrativeCredits[url]:'');}
  function eventPhoto(e){
    const url=listingPhoto(e),fallback=fallbackPhoto(e);
    return url?{url,label:'Event listing image'}:fallback?{url:fallback,label:fallbackLabel(fallback)}:null;
  }
  function planEventPhotos(events){
    const assigned=new Map(),used=new Set(reservedPhotos.map(photoKey));
    function assign(e,url,label){
      if(!url||assigned.has(e)||used.has(photoKey(url)))return;
      assigned.set(e,{url,label});used.add(photoKey(url));
    }
    for(const e of events)assign(e,listingPhoto(e),'Event listing image');
    for(const e of events)assign(e,fallbackPhoto(e),fallbackLabel(fallbackPhoto(e)));
    return assigned;
  }
  function addVisual(visual,photo){
    const img=element('img','event-image'),caption=element('span','',photo.label);
    img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
    img.addEventListener('error',()=>{const card=visual.parentElement;visual.remove();card?.classList.remove('event-card-featured','has-event-photo');},{once:true});
    img.src=photo.url;visual.append(img,caption);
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
  function upcomingCard(e,photo) {
    const card=element('article','event-card');
    if(photo){
      const visual=link(detailsUrl(e),'event-visual','');addVisual(visual,photo);
      card.classList.add('event-card-featured');card.append(visual);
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
  function pastCard(e,photo) {
    const card=link(detailsUrl(e),'past-event-card','');
    const date=element('div','past-event-date');
    date.append(element('span','m',dateText(e,{month:'short',day:'numeric'})),element('span','y',dateText(e,{year:'numeric'})));
    const body=element('div','past-event-body');
    body.append(element('h3','',e.title),element('p','past-event-meta',e.location_name||'Las Vegas, NV'));
    if(photo){const visual=element('div','lv-past-visual');addVisual(visual,photo);card.classList.add('has-event-photo');card.append(visual);}
    card.append(date,body);
    if(e.current_attendees>0) card.append(element('span','past-event-attendees',String(e.current_attendees)+' attendees'));
    return card;
  }
  function render(rows, live) {
    if(typeof document==='undefined') return;
    const upcoming=document.querySelector('#events .events-grid');
    const past=document.querySelector('#past-events .past-events-grid');
    if(!upcoming || !past) return;
    const merged=mergeEvents(rows);
    const split=partition(merged);
    const notice=document.querySelector('[data-save-date]');
    if(notice)notice.hidden=!showSaveDate(merged,Date.now(),notice.dataset.saveDate);
    const fullPage=!!document.getElementById('event-filters');
    const photos=planEventPhotos([...split.upcoming,...split.past]);
    upcoming.replaceChildren(...split.upcoming.slice(0,fullPage?12:3).map(e=>upcomingCard(e,fullPage||photos.get(e)?.label==='Event listing image'?photos.get(e):null)));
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
        past.replaceChildren(...found.map(e=>pastCard(e,photos.get(e))));
        if(!found.length) past.append(element('p','lv-event-note','No past events match these filters.'));
        results.textContent=found.length+' of '+split.past.length+' available past events';
      }
      search.oninput=apply;year.onchange=apply;
      document.getElementById('event-reset').onclick=()=>{search.value='';year.value='';apply();search.focus();};
      filter.hidden=false;apply();
    } else past.replaceChildren(...split.past.slice(0,3).map(e=>pastCard(e)));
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
  const api={archive,meetupId,mergeEvents,partition,filterPast,detailsUrl,showSaveDate,eventPhoto,planEventPhotos,refresh,refreshRows};
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  else root.LVEventCalendar=api;
})(typeof globalThis!=='undefined'?globalThis:this);
