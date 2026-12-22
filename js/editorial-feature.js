'use strict';
(async()=>{const root=document.getElementById('home-editorial-feature');if(!root)return;try{
  const r=await fetch('news/briefs/featured.json',{cache:'no-cache'});if(!r.ok)return;
  const data=await r.json();if(data.schema!==1||typeof data.title!=='string'||!data.title.trim()||data.title.length>300||typeof data.path!=='string'||!/^\d{4}-\d{2}-\d{2}\.html#story-([1-9]|1[0-2])$/.test(data.path))return;
  const label=document.createElement('p');label.textContent='Editor’s pick';const link=document.createElement('a');link.className='lv-home-text-link';link.href='news/briefs/'+data.path;link.textContent=data.title;root.append(label,link);root.hidden=false;
}catch{/* Preserve static subscription and archive links. */}})();
