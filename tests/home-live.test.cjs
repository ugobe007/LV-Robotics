const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {photos,nextIndex,eligibleHeadlines}=require('../js/home-live.js');
test('exactly five distinct existing local gallery images, captions, and wraparound',()=>{
 assert.equal(photos.length,5);assert.equal(new Set(photos.map(p=>p.src)).size,5);
 for(const p of photos){assert.ok(fs.existsSync(path.join(__dirname,'..',p.src)),p.src);assert.ok(p.alt&&p.caption);}
 assert.equal(nextIndex(4,1),0);assert.equal(nextIndex(0,-1),4);
});
test('preview selects three newest approved-publisher headlines, rejecting unsafe domains and invalid dates',()=>{
 const now=Date.parse('2026-12-21T12:00:00Z');
 const row=(day,title,url)=>({title,source:'IEEE Spectrum',url,published_at:'2026-12-'+day+'T12:00:00Z'});
 const articles=[row('18','older','https://spectrum.ieee.org/older'),row('20','newer','https://spectrum.ieee.org/newer'),row('19','middle','https://spectrum.ieee.org/middle'),row('17','lowest','https://spectrum.ieee.org/lowest'),row('21','unsafe','https://spectrum.ieee.org.evil.test/a'),row('22','future','https://spectrum.ieee.org/future'),row('20','duplicate','https://spectrum.ieee.org/newer'),null,{...row('21','invalid date','https://spectrum.ieee.org/invalid'),published_at:'invalid'}];
 assert.deepEqual(eligibleHeadlines({schema:1,articles},now).map(x=>x.title),['newer','middle','older']);
 assert.deepEqual(eligibleHeadlines({schema:2,articles},now),[]);
 assert.deepEqual(eligibleHeadlines(null,now),[]);
});
test('no-JS homepage exposes a first photo, a news archive link, and no fake headlines',()=>{
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 assert.equal(photos[0].src,"images/hero/robot-vegas.jpg"); assert.equal(photos[0].fit,"cover"); assert.ok(html.includes('src="images/hero/robot-vegas.jpg"')); assert.ok(html.includes('rel="preload" as="image" href="images/hero/robot-vegas.jpg"')); assert.ok(html.includes(photos[0].alt)); assert.ok(html.includes(photos[0].caption)); assert.equal(photos.filter(p=>p.src.includes("robot-vegas.jpg")).length,1); assert.match(html,/src="images\/community-1.jpg"/);assert.match(html,/id="home-news-list" class="lv-headline-grid"><\/div>/);
 assert.match(html,/href="news\/"[^>]*>All robotics news/);
});

test('the original community photo has one homepage placement, with distinct replacements',()=>{
 const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
 const pages=['index.html','community.html','membership.html','members.html','research/index.html'];
 assert.equal(pages.map(p=>read(p)).join('\n').match(/community-1\.jpg/g).length,1);
 assert.ok(!photos.some(p=>p.src.includes('community-1.jpg')));
 const demo='images/community-collection/humanoid-demo.webp';
 assert.ok(!photos.some(p=>p.src===demo));
 assert.equal(read('community.html').split(demo).length-1,1,'Local photo keeps one placement');
 const replacements=[demo];
 for(const p of pages.slice(1)){
  const match=p==="members.html"
   ? read(p).match(/<img\s+class="mc-integrated-photo"\s+src="([^"]+)"/)
   : read(p).match(/class="lv-collection-hero"><img src="(?:\.\.\/)?([^"]+)"/);
  assert.ok(match,p); replacements.push(match[1]);
 }
 assert.equal(new Set(replacements).size,5);
 assert.ok(!photos.some(p=>p.src===replacements[1]),"Community hero must not be repeated in homepage gallery");
 for(const asset of replacements) assert.ok(fs.existsSync(path.join(__dirname,'..',asset)),asset);
});

// CI runs this file, so it also runs the robot directory checks.
require('./robot-directory.test.cjs');
