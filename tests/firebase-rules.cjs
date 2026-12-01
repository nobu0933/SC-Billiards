// Run after starting the Database Emulator on localhost:9000.
const {test,after,before}=require('node:test'),assert=require('node:assert/strict');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('../.tmp/firebase-test/node_modules/@firebase/rules-unit-testing');
const {ref,set,get,update,runTransaction}=require('../.tmp/firebase-test/node_modules/firebase/database');
let env;
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-sc-billiards',database:{host:'127.0.0.1',port:9000,rules:require('node:fs').readFileSync('firebase/database.rules.json','utf8')}});await env.clearDatabase();});
after(async()=>{await env?.cleanup();});
test('room membership, private state, lobby isolation and concurrent claims',async()=>{
 const host=env.authenticatedContext('host').database(),a=env.authenticatedContext('a').database(),b=env.authenticatedContext('b').database(),anon=env.unauthenticatedContext().database();
 const room='a'.repeat(32),hash='b'.repeat(64),path='rooms/'+room;
 const meta={host:'host',guest:'',hostName:'Host',guestName:'',rule:9,variant:'super',expires:Date.now()+30000};
 await assertFails(set(ref(anon,path+'/meta'),meta));
 await assertSucceeds(set(ref(host,path+'/meta'),meta));
 await assertSucceeds(set(ref(host,'lobbies/'+hash),{owner:'host',room,expires:Date.now()+20000}));
 await assertFails(get(ref(a,'lobbies')));await assertFails(get(ref(a,'rooms')));
 await assertSucceeds(get(ref(a,'lobbies/'+hash)));
 await assertFails(set(ref(a,path+'/frame'),{v:1}));
 const claims=await Promise.allSettled([[a,'a'],[b,'b']].map(async ([db,uid])=>{const known=(await get(ref(db,path+'/meta'))).val();return runTransaction(ref(db,path+'/meta'),value=>{const m=value||known;return m&&!m.guest?{...m,guest:uid,guestName:'Guest'}:undefined;},{applyLocally:false});}));
 assert.equal(claims.filter(r=>r.status==='fulfilled'&&r.value.committed).length,1);
 const result=(await get(ref(host,path+'/meta'))).val(),guest=result.guest==='a'?a:b,outsider=result.guest==='a'?b:a;
 const frame={v:1,round:1,scores:[0,0],body:'{}',shot:'null',closed:false};
 await assertSucceeds(set(ref(host,path+'/frame'),frame));
 await assertSucceeds(get(ref(guest,path+'/frame')));await assertFails(get(ref(outsider,path+'/frame')));
 await assertFails(set(ref(guest,path+'/frame'),frame));
 await assertFails(update(ref(guest,path+'/meta'),{host:result.guest}));
 await assertSucceeds(set(ref(guest,path+'/requests/'+result.guest),JSON.stringify({type:'shot',seq:1})));
 await assertFails(set(ref(outsider,path+'/requests/'+result.guest),'{}'));
 await assertFails(set(ref(guest,path+'/presence/host'),{time:Date.now()}));
 await assertSucceeds(set(ref(guest,path+'/presence/'+result.guest),{time:Date.now(),activity:Date.now(),readyRound:1,left:false}));
 await assertSucceeds(set(ref(guest,path+'/preview/'+result.guest),JSON.stringify({round:1,angle:.2,x:300,y:300,impact:{x:0,y:0}})));
 await assertFails(set(ref(guest,path+'/preview/host'),'{}'));
 await assertFails(set(ref(outsider,path+'/preview/'+result.guest),'{}'));
 const stamp={seq:1,kind:'laugh',time:Date.now()};
 await assertSucceeds(set(ref(guest,path+'/stamps/'+result.guest),stamp));
 await assertFails(set(ref(guest,path+'/stamps/'+result.guest),{...stamp,seq:2,time:stamp.time+1}));
 await assertFails(set(ref(guest,path+'/stamps/host'),stamp));
 await assertFails(set(ref(outsider,path+'/stamps/'+result.guest),stamp));
 await assertFails(get(ref(outsider,path+'/stamps')));
 await assertFails(set(ref(host,path+'/stamps/host'),{...stamp,kind:'arbitrary-url'}));
 await assertSucceeds(set(ref(host,path+'/stamps/host'),{seq:1,kind:'think',time:Date.now()}));
 await assertFails(set(ref(guest,path+'/requests/'+result.guest),'x'.repeat(1001)));
 await assertSucceeds(set(ref(host,'lobbies/'+hash),null));
});
test('transport pairs two clients and leaves a third waiting with the same phrase',async()=>{
 require('../src/game/physics.js');require('../src/game/super.js');require('../src/game/rules.js');require('../src/game/match.js');require('../src/online/online.js');
 const d=require('../.tmp/firebase-test/node_modules/firebase/database');
 const errors=[],clients=['one','two','three'].map(uid=>{
  const c=new PoolOnline({start(){},status(){},error(e){errors.push(e);}});
  Object.assign(c,{d,db:env.authenticatedContext(uid).database(),uid,playerName:uid,settings:{rule:9,variant:'super'},lobby:'lobbies/'+'c'.repeat(64)});return c;
 });
 try{
  await Promise.all(clients.slice(0,2).map(c=>c.findRoom()));
  await new Promise(r=>setTimeout(r,500));
  assert.equal(clients[0].room,clients[1].room);assert.notEqual(clients[0].seat,clients[1].seat);
  assert.ok(clients[0].live);assert.ok(clients[1].live);
  await clients[2].findRoom();assert.notEqual(clients[2].room,clients[0].room);assert.equal(clients[2].started,undefined);
  assert.deepEqual(errors,[]);
 }finally{for(const c of clients)await c.leave();}
});


