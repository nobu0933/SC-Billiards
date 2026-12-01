const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function setup(){
 let instances=0;
 class Audio {
  constructor(){instances++;this.state='suspended';this.currentTime=0;this.destination={};this.resumes=0;}
  createGain(){return {gain:{value:1,setValueAtTime(){}},connect(){}};}
  createDynamicsCompressor(){return {threshold:{},ratio:{},connect(){}};}
  decodeAudioData(){return Promise.resolve({decoded:true});}
  resume(){this.resumes++;if(!this.stuck)this.state='running';return Promise.resolve();}
  close(){this.state='closed';return Promise.resolve();}
  suspend(){this.state='suspended';return Promise.resolve();}
 }
 const sandbox={AudioContext:Audio,document:{hidden:false},Date,fetch:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)})};
 vm.runInNewContext(fs.readFileSync(require.resolve('../src/ui/audio.js'),'utf8'),sandbox);
 return {audio:new sandbox.PoolAudio(),instances:()=>instances};
}
test('interrupted audio resumes after app switching, and closed contexts are recreated with cached sounds',async()=>{
 const {audio:a,instances}=setup();await a.unlock(true);await a.ready;
 const first=a.context,buffer=a.buffers.cue;
 first.state='interrupted';a.recover();await a.resumePending;
 assert.equal(first.state,'running');assert.equal(instances(),1);
 first.state='closed';await a.unlock(true);await a.ready;
 assert.equal(instances(),2);assert.equal(a.context.state,'running');assert.equal(a.buffers.cue,buffer);
});
test('a context stuck after interruption is replaced on the next gesture',async()=>{
 const {audio:a,instances}=setup();await a.unlock(true);
 const first=a.context;first.state='interrupted';first.stuck=true;
 await a.unlock();assert.equal(a.failedContext,first);
 await a.unlock(true);assert.equal(instances(),2);assert.equal(a.context.state,'running');
});
test('backgrounding stops active voices and prevents stale voice limits from muting later playback',async()=>{
 const {audio:a}=setup();await a.unlock(true);let stopped=0;
 a.activeSources.add({stop(){stopped++;},disconnect(){}});a.voices=12;
 a.pause();assert.equal(stopped,1);assert.equal(a.voices,0);assert.equal(a.activeSources.size,0);
 a.recover();await a.resumePending;assert.equal(a.context.state,'running');
});
