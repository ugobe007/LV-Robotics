const {test}=require("node:test");
const assert=require("node:assert/strict");
const {buildDraft}=require("../js/inquiries.js");
const data=(fields)=>new Map(Object.entries(fields));
const contact={name:"Test Member", email:"test@example.test", subject:"Robot & AI", message:"Two lines\nHello & goodbye"};
test("contact uses fixed recipient and preserves encoded fields",()=>{
 const u=new URL(buildDraft("contact",data(contact)));
 assert.equal(u.pathname,"info@lvrobotics.org");
 assert.equal(u.searchParams.get("subject"),"LV Robotics inquiry: Robot & AI");
 assert.match(u.searchParams.get("body"),/Two lines\nHello & goodbye/);
});
test("subject cannot add headers or recipients",()=>{
 const u=new URL(buildDraft("contact",data({...contact,subject:"Hi\r\nBcc: other@example.test &bcc=bad"})));
 assert.deepEqual([...u.searchParams.keys()],["subject","body"]);
 assert.doesNotMatch(u.searchParams.get("subject"),/[\r\n]/);
});
test("sponsorship uses fixed recipient and selected tier",()=>{
 const u=new URL(buildDraft("sponsorship",data({...contact,organization:"Fixture company",type:"hack-5000",phone:"123"})));
 assert.equal(u.pathname,"partnerships@lvrobotics.org");
 assert.match(u.searchParams.get("body"),/Challenge/);
 assert.match(u.searchParams.get("body"),/Fixture company/);
});
test("reject incomplete, unknown, and excessively long drafts",()=>{
 assert.throws(()=>buildDraft("contact",data({...contact,message:" "})),/required/);
 assert.throws(()=>buildDraft("other",data(contact)),/Unknown/);
 assert.throws(()=>buildDraft("contact",data({...contact,message:"🚀".repeat(800)})),/too long/);
});
