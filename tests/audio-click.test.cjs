const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function audio(){
 const urls=[],sandbox={fetch:async url=>{urls.push(url);return {ok:true,arrayBuffer:async()=>new ArrayBuffer(0)};}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../src/ui/audio.js'),'utf8'),sandbox);
 const result=new sandbox.PoolAudio();result.unlock=()=>{};return {result,urls};
}
test('UI clicks load put.mp3 and obey the sound-effects toggle',()=>{
 const {result:a,urls}=audio(),calls=[];a.buffers.put={};a.play=(...args)=>calls.push(args);
 assert.ok(urls.includes('assets/audio/put.mp3'));a.click();assert.equal(calls[0][0],'put');
 a.setEnabled(false);a.click();assert.equal(calls.length,1);
 a.setEnabled(true);a.click();assert.equal(calls.length,2);
});
test('the first click can wait for decoding and is cancelled if sound is disabled meanwhile',async()=>{
 const {result:a}=audio(),calls=[];let finish;
 a.ready=new Promise(resolve=>finish=resolve);a.play=(...args)=>calls.push(args);
 a.click();assert.equal(calls.length,0);a.setEnabled(false);finish();
 await a.ready;assert.equal(calls.length,0);
});
