/* Home photo gallery + reviewed news preview. No backend writes or external fetches. */
(function(root){
 'use strict';
 const photos = [
   {src:'images/editorial/valkyrie.jpg',alt:'NASA Valkyrie humanoid robot in a dark blue studio',caption:'NASA Valkyrie · NASA / Stafford, Blair, Geeseman, 2013',position:'center',fit:'contain'},
   {src:'images/community-collection/humanoid-demo.webp',alt:'Two people examining a humanoid robot with exposed components',caption:'Getting hands-on with humanoid robotics.',position:'center',fit:'contain'},
   {src:'images/hero/gxo-apollo-hero.png',alt:'A humanoid robot carrying a cardboard box in a warehouse',caption:'Robots at work: warehouse automation.',position:'center'},
   {src:'images/hero/unitree-running.jpg',alt:'Two humanoid robots running across an outdoor crosswalk',caption:'Humanoid robots in motion.',position:'center'},
   {src:'images/hero/community.jpg',alt:'Engineers collaborating around a robotic arm in a workshop',caption:'Collaboration around real robotics systems.',position:'50% 38%'}
 ];
 const hosts={
  'The Robot Report':['therobotreport.com','www.therobotreport.com'],
  'IEEE Spectrum':['spectrum.ieee.org'],
  'MIT News':['news.mit.edu'],
  'CMU Robotics Institute':['www.ri.cmu.edu','ri.cmu.edu']
 };
 function nextIndex(index,step){return (index+step+photos.length)%photos.length;}
 function eligibleHeadlines(data,now=Date.now()){
    if(!data || data.schema!==1 || !Array.isArray(data.articles))return [];
    const found=[];const seen=new Set();
    for(const article of data.articles){
      if(!article || typeof article.title!=='string' || !article.title.trim() || typeof article.source!=='string' || !Object.hasOwn(hosts,article.source))continue;
      const date=Date.parse(article.published_at);
      if(!Number.isFinite(date) || date>now+2*3600000)continue;
      let url;
      try{url=new URL(article.url);}catch(_){continue;}
      if(url.protocol!=='https:' || url.username || url.password || url.port || !hosts[article.source].includes(url.hostname) || seen.has(url.href))continue;
      seen.add(url.href);
      found.push({...article,url:url.href});
    }
    return found.sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at)).slice(0,3);
 }
 function initGallery(){
    const gallery=document.querySelector('.lv-home-carousel');
    if(!gallery)return;
    const img=gallery.querySelector('img');
    const caption=document.getElementById('hero-photo-caption');
    const controls=document.getElementById('hero-photo-controls');
    const count=document.getElementById('hero-photo-count');
    const previous=document.getElementById('hero-photo-prev');
    const next=document.getElementById('hero-photo-next');
    const toggle=document.getElementById('hero-photo-toggle');
    const announce=document.getElementById('hero-photo-announcement');
    const motion=root.matchMedia('(prefers-reduced-motion: reduce)');
    let index=0, paused=motion.matches, hovering=false, timer=null, request=0;
    function schedule(){
      clearTimeout(timer);timer=null;
      if(!paused && !hovering && !document.hidden)timer=setTimeout(()=>show(nextIndex(index,1),false),7000);
    }
    function setPaused(value){
      paused=value;
      toggle.textContent=paused?'Play':'Pause';
      toggle.setAttribute('aria-label',paused?'Play slideshow':'Pause slideshow');
      schedule();
    }
    async function show(target,manual){
      clearTimeout(timer);timer=null;
      const token=++request;
      const photo=photos[target];
      // Keep the existing photo until the next image is ready. Only request the next frame when necessary.
      const candidate=new Image();
      candidate.src=photo.src;
      try{await candidate.decode();}catch(_){
        if(token===request){if(manual)announce.textContent='Photo unavailable; use previous or next to try again.';schedule();}
        return;
      }
      if(token!==request)return;
      if(!manual && (paused || hovering || document.hidden)){schedule();return;}
      index=target;
      img.src=photo.src;img.alt=photo.alt;img.style.objectPosition=photo.position;img.style.objectFit=photo.fit||'cover';
      caption.textContent=photo.caption;
      count.textContent=(index+1)+' / '+photos.length;
      count.setAttribute('aria-label','Photo '+(index+1)+' of '+photos.length);
      if(manual)announce.textContent='Photo '+(index+1)+' of '+photos.length+': '+photo.caption;
      schedule();
    }
    previous.addEventListener('click',()=>{setPaused(true);show(nextIndex(index,-1),true);});
    next.addEventListener('click',()=>{setPaused(true);show(nextIndex(index,1),true);});
    toggle.addEventListener('click',()=>setPaused(!paused));
    gallery.addEventListener('mouseenter',()=>{hovering=true;schedule();});
    gallery.addEventListener('mouseleave',()=>{hovering=false;schedule();});
    gallery.addEventListener('focusin',e=>{if(!gallery.contains(e.relatedTarget) && e.target.matches(':focus-visible'))setPaused(true);});
    document.addEventListener('visibilitychange',schedule);
    motion.addEventListener('change',()=>{if(motion.matches)setPaused(true);});
    controls.hidden=false;setPaused(paused);
 }
 const dateText=value=>new Intl.DateTimeFormat('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(value));
 async function initNews(){
    const status=document.getElementById('home-news-status');
    const list=document.getElementById('home-news-list');
    if(!status || !list)return;
    try{
      const response=await fetch('news/feed.json',{cache:'no-cache',credentials:'same-origin',signal:AbortSignal.timeout(8000)});
      if(!response.ok)throw new Error('unavailable');
      const data=await response.json();
      if(data.schema!==1 || !Array.isArray(data.articles))throw new Error('invalid');
      const articles=eligibleHeadlines(data);
      const stamp=Date.parse(data.generated_at);
      if(!articles.length || !Number.isFinite(stamp)){status.textContent='No reviewed headlines are available yet. Visit the news archive.';return;}
      status.textContent='Reviewed edition · '+dateText(stamp)+(Date.now()-stamp>48*3600000?' · Refresh overdue':'');
      for(const a of articles){
        const card=document.createElement('a');card.className='lv-headline-card';card.href=a.url;card.target='_blank';card.rel='noopener noreferrer';
        const meta=document.createElement('span');meta.className='lv-headline-source';meta.textContent=a.source+' · '+dateText(a.published_at);
        const title=document.createElement('span');title.className='lv-headline-title';title.textContent=a.title;
        const arrow=document.createElement('span');arrow.className='lv-headline-arrow';arrow.setAttribute('aria-hidden','true');arrow.textContent='↗';
        card.append(meta,title,arrow);list.append(card);
      }
    }catch(_){status.textContent='News preview unavailable. Visit the news archive.';}
 }
 const api={photos,nextIndex,eligibleHeadlines};
 if(typeof module!=='undefined' && module.exports)module.exports=api;
 else {initGallery();initNews();}
})(typeof globalThis!=='undefined'?globalThis:this);
