const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function setup(){
  const urls=[],sandbox={document:{hidden:false},fetch:async url=>{urls.push(url);return {ok:true,arrayBuffer:async()=>new ArrayBuffer(0)};}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/ui/audio.js'),'utf8'),sandbox);
  const audio=new sandbox.PoolAudio();return {audio,urls,sandbox};
}
test('notification assets load as MP3 and notices respect mute and background state',()=>{
  const {audio:a,urls,sandbox}=setup(),played=[];
  a.context={state:'running'};a.unlock=()=>{};a.play=name=>played.push(name);
  for(const name of ['point','matching','time-alert','foul','change']){
    assert.ok(urls.includes(`assets/audio/${name}.mp3`));a.buffers[name]={};a.notice(name);
  }
  assert.deepEqual(played,['point','matching','time-alert','foul','change']);
  a.setEnabled(false);a.notice('point');assert.equal(played.length,5);
  a.setEnabled(true);sandbox.document.hidden=true;a.notice('matching');assert.equal(played.length,5);
});
test('turn change sounds in both directions in every mode, excluding fouls, replay and set completion',()=>{
  const {audio:a}=setup(),played=[];a.notice=name=>played.push(name);
  const m={state:{mode:'cpu'},phase:'aiming'};let sequence=0;
  const finish=(turn,nextTurn,foul=null,winner=null)=>{
    m.foulEvent={sequence:++sequence,turn,nextTurn,foul,winner};a.checkFoul(m);a.checkFoul(m);
  };
  for(const mode of ['cpu','local','online']){
    m.state.mode=mode;const count=played.filter(name=>name==='change').length;
    finish(0,1);finish(1,0);
    assert.equal(played.filter(name=>name==='change').length,count+2);
    for(const foul of ['scratch','wrong','railFoul','breakFoul']){finish(0,1,foul);finish(1,0,foul);}
    finish(0,0);finish(1,0,null,0);
    m.replay={};finish(0,1);m.replay=null;
    assert.equal(played.filter(name=>name==='change').length,count+2);
  }
  m.state.mode='practice';const count=played.length;finish(0,0);assert.equal(played.length,count);
});
test('all fouls sound once after stopping, for both local players and only oneself in other modes',()=>{
  const {audio:a}=setup(),played=[];a.notice=name=>played.push(name);
  const m={state:{mode:'cpu'},phase:'moving',foulEvent:{sequence:1,turn:0,foul:'scratch'}};
  a.checkFoul(m);assert.equal(played.length,0);
  m.phase='placing';a.checkFoul(m);a.checkFoul(m);assert.deepEqual(played,['foul']);
  m.foulEvent={sequence:2,turn:1,foul:'wrong'};a.checkFoul(m);assert.equal(played.length,1);
  m.state.mode='online';m.foulEvent={sequence:3,turn:1,foul:'railFoul'};a.checkFoul(m,1);assert.equal(played.length,2);
  m.state.mode='local';
  for(const turn of [0,1]){
    m.foulEvent={sequence:4+turn,turn,foul:'scratch'};a.checkFoul(m);
  }
  assert.equal(played.length,4);
  m.phase='break-alert';m.foulEvent={sequence:6,turn:1,foul:'breakFoul'};a.checkFoul(m);assert.equal(played.length,5);
  m.replay={};m.foulEvent={sequence:7,turn:0,foul:'wrong'};a.checkFoul(m);assert.equal(played.length,5);
  m.replay=null;m.phase='ended';a.checkFoul(m);assert.equal(played.length,6);
  m.foulEvent={sequence:8,turn:0,foul:null};a.checkFoul(m);assert.equal(played.length,6);
});
test('time warning fires once below ten actual seconds and resets for the next shot',()=>{
  const {audio:a}=setup(),played=[];a.notice=name=>played.push(name);
  const m={state:{mode:'local'},phase:'placing',deadline:60000};
  a.checkTime(m,50000);assert.equal(played.length,0);
  a.checkTime(m,50001);a.checkTime(m,51000);assert.deepEqual(played,['time-alert']);
  m.phase='moving';a.checkTime(m,52000);
  m.phase='aiming';m.deadline=120000;a.checkTime(m,110001);assert.equal(played.length,2);
});
test('practice never warns; offline replay does not re-arm a warned turn; online live time still warns',()=>{
  const {audio:a}=setup(),played=[];a.notice=name=>played.push(name);
  const m={state:{mode:'practice'},phase:'aiming',deadline:60000};
  a.checkTime(m,55000);assert.equal(played.length,0);
  m.state.mode='local';a.checkTime(m,55000);assert.equal(played.length,1);
  m.replay={};m.phase='replay-moving';a.checkTime(m,56000);
  m.replay=null;m.phase='aiming';a.checkTime(m,57000);assert.equal(played.length,1);
  const online={state:{mode:'online'},phase:'aiming',deadline:60000};
  a.checkTime(online,55000);assert.equal(played.length,2);
});
