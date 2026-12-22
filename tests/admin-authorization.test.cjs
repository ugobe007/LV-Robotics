const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('admin.html', 'utf8');
const start = html.indexOf('async function resolveAdminUser(client)');
const end = html.indexOf('function closeAdminAccess', start);
assert.ok(start >= 0 && end > start);
const source = html.slice(start, end);
const ctx = vm.createContext({});
vm.runInContext(source, ctx);

function fixture({role='super_admin', user={id:'fixture-user', email:'fixture@example.invalid'}, authError=null, roleError=null}={}) {
    const calls=[];
    const client={
        auth:{getUser:async()=>{calls.push('getUser');return {data:{user},error:authError};}},
        from:table=>{calls.push(table);return {select:field=>{calls.push(field);return {eq:(key,value)=>{calls.push(key,value);return {maybeSingle:async()=>({data:role===null?null:{role},error:roleError})};}};}};}
    };
    return {client,calls};
}
test('verified super administrator admitted from own role',async()=>{
    const f=fixture();const user=await ctx.resolveAdminUser(f.client);
    assert.equal(user.id,'fixture-user');
    assert.deepEqual(f.calls,['getUser','admin_users','role','user_id','fixture-user']);
});
for(const role of ['moderator','admin',null,'unknown']){
    test('deny unapproved role '+role,async()=>{
        const f=fixture({role});assert.equal(await ctx.resolveAdminUser(f.client),null);
    });
}
test('deny anonymous or failed identity without role query',async()=>{
    for(const config of [{user:null},{authError:new Error('fixture')}]) {
        const f=fixture(config);assert.equal(await ctx.resolveAdminUser(f.client),null);
        assert.deepEqual(f.calls,['getUser']);
    }
});
test('deny unavailable role query',async()=>{
    const f=fixture({roleError:new Error('fixture')});
    assert.equal(await ctx.resolveAdminUser(f.client),null);
    assert.equal(await ctx.resolveAdminUser({auth:{getUser:async()=>{throw Error('fixture');}}}),null);
});
test('admin workspace starts hidden and no hard-coded role allowlist remains',()=>{
    assert.match(html,/id="adminWorkspace" hidden style="display:none"/);
    assert.doesNotMatch(html,/ADMIN_EMAILS|checkAdminStatus/);
    assert.match(html,/auth\.onAuthStateChange/);
    assert.match(html,/id="adminAccessStatus"/);
});
