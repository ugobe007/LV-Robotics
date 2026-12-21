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
    upcoming.replaceChildren(...split.upcoming.slice(0,3).map(upcomingCard));
    if(!split.upcoming.length){
      const empty=element('div','events-empty');
      empty.append(element('h3','',live?'New events coming soon':'Check Meetup for upcoming events'),
        element('p','',live?'See our Meetup calendar for the latest announcements.':'The website calendar is temporarily unavailable. Visit our official Meetup calendar for current listings.'),
        link(GROUP,'btn btn-primary','View Meetup calendar'));
      upcoming.append(empty);
    }
    past.replaceChildren(...split.past.slice(0,24).map(pastCard));
    const note=document.getElementById('event-calendar-status');
    if(note) note.textContent=live?'Event listings from our website and verified Meetup archive.':'Showing verified Meetup archive; live listings may be unavailable.';
  }
  let active;
  function refresh(getClient) {
    if(active)return active;
    render([],false);
    active=(async()=>{
      try{
        const client=await getClient();
        if(!client)return;
        const now=new Date().toISOString();
        const queries=await Promise.allSettled([
          client.from('events').select('*').eq('status','published').gte('start_date',now).order('start_date',{ascending:true}).limit(12),
          client.from('events').select('*').in('status',['published','completed']).lt('start_date',now).order('start_date',{ascending:false}).limit(100)
        ]);
        const good=queries.filter(r=>r.status==='fulfilled' && !r.value.error && Array.isArray(r.value.data));
        render(good.flatMap(r=>r.value.data),good.length===2);
      } catch (err) {
        console.warn('Live event calendar unavailable; verified archive retained.',err);
      }
    })();
    return active;
  }
  const api={archive,meetupId,mergeEvents,partition,detailsUrl,refresh};
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  else root.LVEventCalendar=api;
})(typeof globalThis!=='undefined'?globalThis:this);
