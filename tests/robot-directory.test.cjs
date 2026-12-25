// Robot Intelligence shows published data only: no invented scores, specs, safety claims or jobs.
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');
const root=path.join(__dirname,'..');const source=fs.readFileSync(path.join(root,'js/main.js'),'utf8');
const raw=JSON.parse(fs.readFileSync(path.join(root,'data/humanoid_guide_robots.json'),'utf8'));
function load(){
 const els={robotProfileModal:{style:{}},robotModalBody:{innerHTML:''}};
 const context={console,URL,Set,setTimeout,clearTimeout,window:{addEventListener(){},location:{search:''}},localStorage:{getItem:()=>null,setItem(){}},
  document:{getElementById:id=>els[id]||null,querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},createElement:()=>({setAttribute(){},appendChild(){},style:{}}),head:{appendChild(){}},body:{style:{}}},
  IntersectionObserver:class{observe(){}unobserve(){}disconnect(){}}};
 vm.createContext(context);
 vm.runInContext(source+'\n;globalThis.api={catalog:MASTER_HUMANOID_CATALOG,find:rfrFindRobots,exact:rfrExactRobot,open:openRobotProfile,card:rfrRobotCardHtml,status:rfrDirectoryStatus};',context);
 return {...context.api,els};
}
const api=load();
const none=v=>v==null||['','n/a','not specified','none'].includes(String(v).trim().toLowerCase());
test('directory matches its source and leaves unpublished values empty',()=>{
 assert.equal(api.catalog.length,raw.length);
 raw.forEach((r,i)=>{const c=api.catalog[i];assert.equal(c.product_link,r.product_link);
  for(const [a,b] of [['height_cm','height_cm'],['weight_kg','weight_kg'],['payload_kg','payload_kg'],['dof_overall','dof_overall'],['runtime_hours','runtime_hours'],['compute','compute'],['llm','ai_llm'],['markets','target_markets']])if(none(r[b]))assert.equal(c[a],null,c.name+' '+a);});
});
test('cards and profiles say when a value is not published, and show no score of their own',()=>{
 const gap=api.catalog.find(r=>!r.runtime_hours);assert.match(api.card(gap),/Not published/);
 for(const r of api.catalog){api.open(r);const html=api.els.robotModalBody.innerHTML;assert.doesNotMatch(html,/HEIR|ISO \d|\bundefined\b|\bnull\b|Verified|[Cc]ap[Ee]x/,r.name);assert.match(html,/have not tested or verified/);}
});
test('benchmark profile shows only the live benchmark score',()=>{
 api.open(null,{name:'Example X',vendor:'Example',status:'pilot',score_total:71.4,heif_total:2.857});
 assert.match(api.els.robotModalBody.innerHTML,/>71</);assert.match(api.els.robotModalBody.innerHTML,/HEIR 2\.86\/5/);
});
test('lookup finds listed robots and admits when there is no match',()=>{
 assert.ok(api.find('https://www.unitree.com/').length>=5);assert.ok(api.find('unitree.com').every(r=>r.vendor==='Unitree Robotics'));
 assert.equal(api.find('https://humanoid.guide/product/neo/')[0].name,'1X NEO');assert.ok(api.find('Optimus').length>=1);
 for(const q of ['https://unknown-robot-startup.example','zzzz','robot','epson.com'])assert.equal(api.find(q).length,0,q);
});
test('a benchmark robot never borrows a different robot’s details',()=>{
 assert.equal(api.exact('A2 Ultra Mega','AgiBot'),null);assert.equal(api.exact('G1','Some Other Maker'),null);
 assert.equal(api.exact('Agibot A2','Agibot (Zhiyuan Robotics)').name,'A2');
});
test('invented jobs and application messages stay out',()=>{
 for(const banned of [/matched_jobs/,/capex/i,/Autopilot/i,/Application Success/,/ISO 10218/,/Enterprise Operations Hub/,/Edge AI Compute/])assert.doesNotMatch(source,banned);
});
test('invented partner figures and testimonials stay out',()=>{
 const pages=['partner-companies','partner-educators','partner-community','community','sponsorship','welcome','about','index','hackathon','membership'];
 const banned=[/\b2,000\+/,/\b5,000\+/,/\$150K/,/\$50,000/,/\$100,000/,/500\+/,/Teachers Trained/,/Partner Schools/,/Student Satisfaction/,/already investing/i,/(leading organizations|industry leaders) investing/i,/High School Robotics Coach/,/STEM Department Head/,/Equipment Donor/,/Financial Donor/,/Community Volunteer & Mentor/];
 for(const page of pages){const html=fs.readFileSync(path.join(root,page+'.html'),'utf8');for(const claim of banned)assert.doesNotMatch(html,claim,page);}
});
test('sponsorship prices and school programs match what the owner confirmed',()=>{
 const read=f=>fs.readFileSync(path.join(root,f),'utf8');const levels=['$2,500','$5,000','$10,000','$25,000'];
 assert.deepEqual([...read('sponsorship.html').matchAll(/hack-tier-price">([^<]+)</g)].map(m=>m[1]),levels);
 assert.deepEqual([...read('partner-companies.html').matchAll(/pp-level-price">([^<]+)</g)].map(m=>m[1]),levels);
 assert.deepEqual([...read('hackathon.html').matchAll(/\$[\d,]+/g)].map(m=>m[0]),['$5,000','$2,500','$1,000']);
 assert.doesNotMatch(read('sponsorship.html'),/>Partnerships</);assert.match(read('hackathon.html'),/id="sponsor"/);
 assert.doesNotMatch(read('hackathon.html'),/sponsorship\.html#hackathon-sponsorship|\$25,000/);
 for(const page of ['partner-educators','partner-companies','partner-community','community','sponsorship'])for(const old of [/curriculum/i,/bootcamp/i,/summer camp/i,/lending library/i,/teacher workshop/i,/Most Popular|POPULAR/])assert.doesNotMatch(read(page+'.html'),old,page);
});
