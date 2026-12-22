"use strict";
(function(){
  const grid=document.getElementById("home-directory-preview"),source=document.getElementById("home-directory-source");
  if(!grid||!source||typeof MASTER_HUMANOID_CATALOG==="undefined"||!Array.isArray(MASTER_HUMANOID_CATALOG))return;
  const catalog=MASTER_HUMANOID_CATALOG;
  const count=document.getElementById("home-directory-count");
  if(count)count.textContent=" · "+catalog.length+" models";
  const picked=["Atlas","Apollo 2","G1"].map(name=>catalog.find(x=>x.name===name)).filter(Boolean);
  if(!picked.length)return;
  const safePhoto=value=>{try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password?u.href:null;}catch{return null;}};
  grid.replaceChildren();
  for(const model of picked){
    const card=document.createElement("a");card.className="lv-directory-card";card.href="robots.html#directory";
    const photo=document.createElement("div");photo.className="lv-directory-photo";
    const noPhoto=document.createElement("span");noPhoto.textContent="Photo reference unavailable";photo.append(noPhoto);
    const url=safePhoto(model.photo_url);
    if(url){const img=document.createElement("img");img.alt=model.name+" directory reference photo";img.loading="lazy";img.referrerPolicy="no-referrer";img.addEventListener("error",()=>img.remove(),{once:true});img.src=url;photo.append(img);}
    const content=document.createElement("div");content.className="lv-directory-card-content";
    const country=document.createElement("p");country.textContent=model.country||"Country not listed";
    const name=document.createElement("h3");name.textContent=model.name;
    const vendor=document.createElement("p");vendor.textContent=model.vendor||"Manufacturer not listed";
    const details=document.createElement("span");details.textContent="View directory →";
    content.append(country,name,vendor,details);card.append(photo,content);grid.append(card);
  }
  source.textContent=catalog.length+" models in the existing directory · Reference photos and specifications as catalogued; verify technical claims with manufacturers.";
})();
