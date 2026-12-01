const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function setup(){
  let now=0,next=0;const timers=new Map(),players=[];
  class Audio {
    constructor(src){this.src=src;this.paused=true;this.volume=0;this.currentTime=0;this.plays=0;players.push(this);}
    play(){this.plays++;if(this.blocked)return Promise.reject(new Error('gesture needed'));this.paused=false;return Promise.resolve();}
    pause(){this.paused=true;}
  }
  const sandbox={Audio,document:{hidden:false},performance:{now:()=>now},setInterval:fn=>{timers.set(++next,fn);return next;},clearInterval:id=>timers.delete(id)};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/ui/music.js'),'utf8'),sandbox);
  return {music:new sandbox.PoolMusic(),players,sandbox,finish(){now+=500;for(const fn of [...timers.values()])fn();},timers};
}
test('music waits for interaction, loops the lounge track, and routes practice/matching to the same song',()=>{
  const {music:m,players,finish}=setup();m.setScene(null);assert.equal(players.length,0);
  m.unlock();finish();assert.equal(players.length,1);assert.equal(players[0].loop,true);
  assert.match(players[0].src,/after-hours\.mp3$/);assert.equal(players[0].paused,false);
  assert.equal(players[0].volume,m.volume);
  players[0].currentTime=52;m.setScene('practice');m.setScene(null);m.unlock();
  assert.equal(players[0].currentTime,52);assert.equal(players[0].plays,1);
});
test('all competitive modes share one track and scene changes crossfade without restarting between sets',()=>{
  const {music:m,players,finish,timers}=setup();m.unlock();finish();
  m.setScene('cpu');assert.equal(players.length,2);assert.equal(players[0].paused,false);
  assert.match(players[1].src,/velvet-break\.mp3$/);finish();
  assert.equal(players[0].paused,true);assert.equal(players[1].volume,m.volume);assert.equal(timers.size,0);
  players[1].currentTime=93;
  for(const mode of ['local','online','cpu'])m.setScene(mode);
  assert.equal(players[1].plays,1);assert.equal(players[1].currentTime,93);
  m.setScene(null);finish();assert.equal(players[1].paused,true);assert.equal(players[0].paused,false);
});
test('muting pauses music independently, preserves playback position, and works before the first gesture',()=>{
  const {music:m,players,finish}=setup();m.setEnabled(false);m.unlock();assert.equal(players.length,0);
  m.setEnabled(true);finish();players[0].currentTime=27;m.setEnabled(false);
  assert.equal(players[0].paused,true);assert.equal(players[0].volume,0);
  m.setEnabled(true);finish();assert.equal(players[0].paused,false);assert.equal(players[0].currentTime,27);
});
test('backgrounding cancels crossfades; returning restores the current track without stale music',()=>{
  const {music:m,players,finish,sandbox,timers}=setup();m.unlock();finish();m.setScene('online');
  sandbox.document.hidden=true;m.pause();assert.equal(timers.size,0);assert.ok(players.every(p=>p.paused));
  m.recover();assert.ok(players.every(p=>p.paused));sandbox.document.hidden=false;m.recover();finish();
  assert.equal(players[0].paused,true);assert.equal(players[1].paused,false);
});
test('an autoplay rejection is retried at the next gesture',async()=>{
  const {music:m,players,finish}=setup();m.player('after-hours').blocked=true;
  m.unlock();await Promise.resolve();finish();assert.equal(players[0].paused,true);
  players[0].blocked=false;m.unlock();finish();assert.equal(players[0].paused,false);
});
test('rapid scene changes and muting cancel pending fades and leave no old track playing',()=>{
  const {music:m,players,finish,timers}=setup();m.unlock();m.setScene('cpu');m.setScene('practice');
  assert.equal(timers.size,1);m.setEnabled(false);assert.equal(timers.size,0);
  finish();assert.ok(players.every(p=>p.paused&&p.volume===0));
  m.setEnabled(true);finish();assert.equal(players[0].paused,false);assert.equal(players[1].paused,true);
  assert.equal(players.length,2);
});
