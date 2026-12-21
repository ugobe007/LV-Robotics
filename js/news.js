'use strict';
(() => {
  const status = document.getElementById('feed-status');
  const list = document.getElementById('news-list');
  const search = document.getElementById('news-search');
  const topic = document.getElementById('news-topic');
  let articles = [];
  const date = value => new Date(value).toLocaleDateString('en-US', {year:'numeric',month:'short',day:'numeric',timeZone:'UTC'});
  const safeURL = value => { try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; } catch { return null; } };
  const render = () => {
    list.replaceChildren();
    const query = search.value.trim().toLowerCase();
    const found = articles.filter(a => (!topic.value || a.topic === topic.value) && (!query || (a.title+' '+a.source).toLowerCase().includes(query)));
    if (!found.length) {
      const p = document.createElement('p'); p.className='lv-muted'; p.textContent=articles.length?'No headlines match these filters.':'No news edition has been published yet.'; list.append(p);return;
    }
    for (const a of found) {
      const url = safeURL(a.url); if (!url) continue;
      const card = document.createElement('article'); card.className='lv-story';
      const category=document.createElement('p'); category.className='lv-kicker'; category.textContent=a.topic;
      const heading=document.createElement('h2'); heading.textContent=a.title;
      const meta=document.createElement('p'); meta.textContent=a.source+' · '+date(a.published_at);
      const link=document.createElement('a'); link.href=url; link.target='_blank'; link.rel='noopener noreferrer'; link.textContent='Read original article ↗'; link.setAttribute('aria-label','Read original article: '+a.title);
      card.append(category,heading,meta,link);list.append(card);
    }
  };
  search.addEventListener('input',render); topic.addEventListener('change',render);
  fetch('feed.json',{cache:'no-cache'}).then(r=>{if(!r.ok) throw new Error('feed unavailable');return r.json();}).then(data=>{
    if(data.schema!==1 || !Array.isArray(data.articles)) throw new Error('invalid feed');
    articles=data.articles.filter(a=>typeof a.title==='string' && typeof a.source==='string' && safeURL(a.url) && Number.isFinite(Date.parse(a.published_at)));
    const stamp=Date.parse(data.generated_at);
    if(!Number.isFinite(stamp)) status.textContent='Awaiting the first reviewed news edition.';
    else if(Date.now()-stamp>48*3600000) status.textContent='Last reviewed edition: '+date(stamp)+' · Refresh overdue.';
    else status.textContent='Last reviewed edition: '+date(stamp)+' · '+articles.length+' headlines.';
    render();
  }).catch(()=>{status.textContent='News temporarily unavailable. Please try again later.';render();});
})();
