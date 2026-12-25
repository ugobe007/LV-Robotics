const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const c=require('../js/event-calendar.js');
const now=Date.parse('2026-12-21T12:00:00-08:00');
test('verified archive is present newest first regardless of backend',()=>{
 const split=c.partition(c.mergeEvents([]),now);
 assert.deepEqual(split.past.map(e=>e.meetup_event_id),['317541729','316886110','316423143']);
 assert.equal(split.upcoming.length,0);
 for(const e of split.past) assert.equal(c.detailsUrl(e),'https://www.meetup.com/las-vegas-robotics-meetup/events/'+e.meetup_event_id+'/');
});
test('same Meetup ID and manual title/date duplicate do not duplicate cards',()=>{
 const e=c.archive[0];
 const rows=c.mergeEvents([{...e,registration_url:e.registration_url+'?eventOrigin=group_events_list'}, {...e,meetup_event_id:null,registration_url:null,slug:'manual',location_name:'Pololu'}]);
 assert.equal(rows.length,3);
 assert.equal(c.detailsUrl(rows.find(r=>r.title===e.title)),e.registration_url);
});
test('database events include future and completed but not draft/cancelled/invalid',()=>{
 const base={title:'January meeting',slug:'jan',start_date:'2027-01-08T17:30:00-08:00',status:'published'};
 const rows=c.mergeEvents([base,{...base,start_date:'2026-10-01T17:00:00-07:00',title:'Completed',status:'completed'}, {...base,title:'Draft',status:'draft'},{...base,title:'Cancelled',status:'cancelled'},{...base,title:'Invalid',start_date:'invalid'}]);
 const split=c.partition(rows,now);
 assert.deepEqual(split.upcoming.map(e=>e.title),['January meeting']);
 assert.equal(split.past.length,4);
});
test('only canonical group links are trusted; local detail slug encoded',()=>{
 assert.equal(c.meetupId({registration_url:'https://www.meetup.com.evil.test/las-vegas-robotics-meetup/events/123/'}),'');
 assert.equal(c.meetupId({registration_url:'https://www.meetup.com/other-group/events/123/'}),'');
 assert.equal(c.detailsUrl({slug:'x?bad=<script>',registration_url:'javascript:alert(1)'}),'event.html?slug=x%3Fbad%3D%3Cscript%3E');
});
test('no-js HTML has all verified links and no visitor-triggered sync',()=>{
 const root=path.join(__dirname,'..');
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const main=fs.readFileSync(path.join(root,'js/main.js'),'utf8');
 for(const e of c.archive){assert.ok(html.includes(c.detailsUrl(e)));assert.ok(html.includes(e.title));}
 assert.match(html,/event-calendar\.js\?v=8/);
 assert.doesNotMatch(main,/functions\/v1\/meetup-sync/);
});

test('archive filters use title, venue, and Las Vegas local year',()=>{const rows=c.partition(c.mergeEvents([]),now).past;assert.equal(c.filterPast(rows,'pololu','2026').length,2);assert.equal(c.filterPast(rows,'production robot','2026')[0].meetup_event_id,'316886110');assert.equal(c.filterPast(rows,'','2025').length,0);});
test('dedicated event page uses existing public configuration without writes',()=>{const root=path.join(__dirname,'..');const main=fs.readFileSync(path.join(root,'js/main.js'),'utf8');const dedicated=fs.readFileSync(path.join(root,'js/events-page.js'),'utf8');for(const key of ['SUPABASE_URL','SUPABASE_ANON_KEY']){const re=new RegExp("const "+key+" = '([^']+)'");assert.equal(dedicated.match(re)[1],main.match(re)[1]);}assert.match(dedicated,/method:'GET'/);assert.doesNotMatch(dedicated,/functions\/v1|service_role|method:'POST'/);const html=fs.readFileSync(path.join(root,'events.html'),'utf8');for(const e of c.archive)assert.ok(html.includes(c.detailsUrl(e)));});

test('save the date expires at Las Vegas midnight and yields to a published event',()=>{assert.equal(c.showSaveDate([],now),true);assert.equal(c.showSaveDate([],Date.parse('2027-01-22T07:59:00Z')),true);assert.equal(c.showSaveDate([],Date.parse('2027-01-22T08:00:00Z')),false);const e={title:'Confirmed',status:'published',start_date:'2027-01-22T01:00:00Z'};assert.equal(c.showSaveDate([e],now),false);assert.equal(c.showSaveDate([{...e,status:'draft'}],now),true);});
test('illustrative photos are distinguished from listing photos',()=>{assert.match(c.eventPhoto(c.archive[0]).label,/^Illustrative robotics photo · /);assert.equal(c.eventPhoto({...c.archive[0],image_url:'https://example.org/photo.jpg'}).label,'Event listing image');assert.match(c.eventPhoto({...c.archive[0],image_url:'javascript:alert(1)'}).label,/^Illustrative robotics photo · /);});

test('photos are assigned once before archive filtering and unknown topics get no false portrait',()=>{
 const events=[...c.archive,{title:'Robots at Work',image_url:'https://www.lvrobotics.org/images/photo-library/staubli.jpg?w=200'},{title:'Rise of the Robot',image_url:'/images/photo-library/staubli.jpg'},{title:'RobotLAB Happy Hour'},{title:'Robots in Space'},{title:'Lunar Robots'}];
 const photos=c.planEventPhotos(events);
 assert.equal(photos.get(events[3]).label,'Event listing image');
 assert.equal(photos.has(events[1]),false);
 assert.equal(photos.has(events[4]),false);
 assert.equal(photos.has(events[5]),false);
 assert.equal(photos.has(events[6]),true);
 assert.equal(photos.has(events[7]),true);
 assert.equal(new Set([...photos.values()].map(p=>p.url)).size,photos.size);
});
test('community renderer hides the marked post and deduplicates media across authors, including static placements',()=>{
 const vm=require('node:vm');
 const main=fs.readFileSync(path.join(__dirname,'../js/main.js'),'utf8');
 const start=main.indexOf('const HIDDEN_COMMUNITY_POST'),end=main.indexOf('// Update post counter',start);
 const helpers=vm.runInNewContext(main.slice(start,end)+'\n({visibleCommunityPosts,communityPostLabel,escapePostText})',{URL});
 const rows=[
 {id:'d94dd9a7-dcfe-4bfc-8962-4f0a5f2b3ebb',text:'removed'},
 {id:'a',user_id:'a',media_type:'image',media_url:'images/robot.jpg',text:'Admin uploaded image'},
 {id:'b',user_id:'b',media_type:'image',media_url:'https://lvrobotics.org/images/robot.jpg?width=300'},
 {id:'c',user_id:'c',media_type:'image',media_url:'/images/static.jpg'},
 {id:'d',user_id:'d',text:'Actual discussion'}
 ];
 const result=helpers.visibleCommunityPosts(rows,['images/static.jpg']);
 assert.deepEqual(Array.from(result,r=>r.id),['a','d']);
 assert.equal(helpers.communityPostLabel(rows[1]),'Photo archive');
 assert.equal(helpers.communityPostLabel(rows[4]),'Community post');
 assert.equal(helpers.communityPostLabel(rows[4],'d'),'Your post');
 assert.equal(helpers.escapePostText('<script>'),'&lt;script&gt;');
});

test('licensed topic images are specific and uniquely attributed',()=>{
 const topics=['Robots at Work','Robot Builders','Robots in Space','Robots in Healthcare — AI Embodied Robots as Care Providers'];
 const expected=['factory-palletizing.jpg','first-arena.jpg','perseverance.jpg','surgical-xi.jpg'];
 const events=topics.map(title=>({title}));const photos=c.planEventPhotos(events);
 events.forEach((e,i)=>{const p=photos.get(e);assert.ok(p.url.endsWith(expected[i]));assert.match(p.label,/^Illustrative robotics photo · /);});
 assert.equal(new Set([...photos.values()].map(p=>p.url)).size,4);
});


test('editorial photo library and compact CSS are present on the public pages',()=>{
 const root=path.join(__dirname,'..');
 for(const file of ["index.html","community.html","events.html","robots.html","about.html","vision.html","sponsorship.html","membership.html","research/index.html","news/index.html","contact.html","members.html","welcome.html","hackathon.html","partner-community.html","partner-companies.html","partner-educators.html"]) {
  assert.match(fs.readFileSync(path.join(root,file),'utf8'),/compact-layout\.css\?v=1/);
 }
 const community=fs.readFileSync(path.join(root,'community.html'),'utf8');
 const gallery=community.match(/<section class="lv-editorial-photos lv-meetups"[^>]*>[\s\S]*?<\/section>/)[0];
 const urls=[...gallery.matchAll(/<img src="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(urls.length,7);assert.equal(new Set(urls).size,7);
 for(const url of urls)assert.match(url,/^images\/meetups\/[a-z-]+-2024\.webp$/);
 assert.doesNotMatch(community,/images\/(photo-library|photo-collection|editorial)\//,'community page shows no stock photographs');
 for(const p of ["images/editorial/unitree-g1.jpg","images/editorial/spot.jpg","images/editorial/first-robot.jpg","images/editorial/surgical-xi.jpg","images/editorial/atlas.jpg","images/editorial/perseverance.jpg","images/editorial/factory-palletizing.jpg","images/editorial/first-arena.jpg","images/editorial/mobile-manipulator.jpg","images/editorial/cobot.png"]) assert.ok(fs.statSync(path.join(root,p)).size>1000,p);
});
