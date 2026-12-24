/* Local CSV validation; only the approved, minimized email list crosses the wire. */
(function(root){
const rawSha='91ce183fc544e379e82efe24917c78d6d3f18c14a2966eb381a095c83dbf1bec';
const require=(ok)=>{if(!ok)throw Error('invalid file');};
function parse(text){
 const rows=[];let row=[],cell='',quoted=false,closed=false;
 const field=()=>{row.push(cell);cell='';closed=false;};
 const line=()=>{field();rows.push(row);row=[];};
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
  if(c===','){field();continue;}
  if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;line();continue;}
  require(!closed);
  if(c==='"'){require(cell==='');quoted=true;}else cell+=c;
 }
 require(!quoted);if(row.length||cell||closed)line();
 return rows;
}
async function approvedFile(bytes,expected=rawSha){
 require(bytes.byteLength<=10000000);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 require(digest===expected);
 const rows=parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 const headers=rows.shift();require(headers&&new Set(headers).size===headers.length);
 const mi=headers.indexOf('Member ID'),ei=headers.indexOf('Email');require(mi>=0&&ei>=0&&rows.length===698);
 const ids=new Set(),emails=new Set();
 for(const r of rows){require(r.length===headers.length);const id=r[mi].trim(),e=r[ei].trim().toLowerCase();require(/^\d{1,32}$/.test(id)&&!ids.has(id));ids.add(id);if(e){require(e.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)&&!emails.has(e));emails.add(e);}}
 require(ids.size===698&&emails.size===379);return [...emails].sort();
}
function mount(getSession){
 const file=document.getElementById('cb-file'),button=document.getElementById('cb-preview'),status=document.getElementById('cb-status'),out=document.getElementById('cb-result');
 if(!file||!button||!status||!out)return;
 let epoch=0,controller=null;
 function clear(){epoch++;controller?.abort();controller=null;file.value='';out.textContent='';status.textContent='';button.disabled=false;}
 root.LVCommunityBridge.clear=clear;
 button.addEventListener('click',async()=>{
  const rev=++epoch;button.disabled=true;out.textContent='';status.textContent='Validating the reviewed export…';
  try{
   const f=file.files[0];require(f&&f.size<=10000000);
   const emails=await approvedFile(await f.arrayBuffer());
   const session=await getSession();require(session?.access_token&&rev===epoch);
   controller=new AbortController();
   const timer=setTimeout(()=>controller?.abort(),100000);
   let response;try{response=await fetch('https://ubanpswucfkdvixityoe.supabase.co/functions/v1/newsletter-sync',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json','x-community-preview':'1'},body:JSON.stringify({emails}),cache:'no-store',redirect:'error',signal:controller.signal});}finally{clearTimeout(timer);}
   const result=await response.json();if(rev!==epoch)return;
   if(!response.ok||result.ok!==true){status.textContent='Preview stopped ('+response.status+'). '+(typeof result.code==='string'&&/^[a-z_]+$/.test(result.code)?result.code:'No verified result.');return;}
   require(result.mode==='read_only_candidate_preview'&&result.project==='ubanpswucfkdvixityoe'&&result.segment_id==='defb6ebf-adc3-4b02-92f7-342e6ea17ff7'&&result.meetup_addresses===379&&result.database_writes===0&&result.resend_writes===0&&result.emails_sent===0&&result.activation_ready===false);
   // Explicit key allowlist: do not display unexpected server fields.
   const keys=['meetup_members','meetup_addresses','without_email','website_opt_ins','overlap_with_website_opt_ins','meetup_held_by_website','meetup_held_by_provider','meetup_candidate_count','potential_combined_recipients','current_segment_contacts','candidate_create','candidate_add_existing','candidate_keep','candidate_remove','database_writes','resend_writes','emails_sent'];
   const safe={};for(const k of keys){require(Number.isSafeInteger(result[k])&&result[k]>=0);safe[k]=result[k];}
   out.textContent=JSON.stringify(safe,null,2);status.textContent='Read-only preview complete. No contacts enrolled. Copy only these counts for review.';
  }catch{if(rev===epoch)status.textContent='Preview stopped. Confirm the original CSV, administrator session, and deployed function.';}
  finally{if(rev===epoch){file.value='';button.disabled=false;controller=null;}}
 });
}
root.LVCommunityBridge={parse,approvedFile,mount,clear(){}};
if(typeof module==='object')module.exports=root.LVCommunityBridge;
})(typeof window==='undefined'?globalThis:window);
