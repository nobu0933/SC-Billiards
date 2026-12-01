const {test}=require('node:test'),assert=require('node:assert/strict');
require('../src/ui/inspection.js');
const I=PoolInspection;
test('a Cooper selection includes both numbers and a pocketed number cannot be selected from the tray',()=>{
 const pair={id:3,kind:'cooper',ids:[3,12],x:100,y:100};
 assert.deepEqual(I.numbers(pair),[3,12]);
 assert.equal(I.remaining([pair],3),true);assert.equal(I.remaining([pair],12),true);
 pair.sunk=true;assert.equal(I.remaining([pair],3),false);
 assert.equal(I.remaining([{id:3,kind:'hole',x:0,y:0}],3),false);
});
test('touching a target selects it, while cue-ball placement takes priority nearby',()=>{
 const cue={id:0,x:20,y:20},target={id:1,x:100,y:100};
 assert.equal(I.hit([cue,target],{x:103,y:101},8),target);
 assert.equal(I.hit([cue,target],{x:60,y:60},8),null);
 target.sunk=true;assert.equal(I.hit([cue,target],{x:100,y:100},8),null);
 target.sunk=false;cue.x=90;cue.y=100;
 assert.equal(I.hit([cue,target],{x:95,y:100},8),null);
});
test('a number stays selectable if another electron or Cooper with that number remains',()=>{
 const balls=[{id:8,sunk:true},{id:8,sunk:false},{id:3,kind:'cooper',ids:[3,12]}];
 assert.equal(I.remaining(balls,8),true);balls[1].sunk=true;assert.equal(I.remaining(balls,8),false);
 assert.equal(I.remaining(balls,12),true);assert.equal(I.remaining(balls,15),false);
});
test('a sunk tray item selects only an immediately adjacent remaining number, preferring the closer side',()=>{
 const ids=[1,2,3,4,5],balls=ids.map(id=>({id,sunk:id===3}));
 assert.equal(I.trayChoice(balls,ids,2,[30,12,0,8,30]),3);
 assert.equal(I.trayChoice(balls,ids,2,[30,8,0,12,30]),1);
 balls[1].sunk=true;assert.equal(I.trayChoice(balls,ids,2),3);
 balls[3].sunk=true;assert.equal(I.trayChoice(balls,ids,2),-1);
 assert.equal(I.trayChoice(balls,ids,0),0);
});
test('tray fallback does not wrap at an edge and accepts a neighbor still present in a Cooper pair',()=>{
 const balls=[{id:1,sunk:true},{id:2,kind:'cooper',ids:[2,12]}];
 assert.equal(I.trayChoice(balls,[1,2,3],0),1);
 assert.equal(I.trayChoice(balls,[15,1],1),-1);
});
