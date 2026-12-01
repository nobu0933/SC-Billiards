/* Original PCM effects; audio never consumes the game's replay random stream. */
(function(root){
  class PoolAudio {
    constructor(){
      this.context=null;this.buffers={};this.last={};this.voices=0;this.enabled=true;this.activeSources=new Set();
      this.files=Promise.all(['cue','collision','pocket','rail','cooperA','cooperC','breakWall','breakCue','put'].map(async name=>{
        const special={cooperA:'A-formation',cooperC:'C-formation',breakWall:'C-breakup-wall',breakCue:'C-breakup-cue'};
        const response=await fetch('assets/audio/'+(special[name]?'previews/cooper/'+special[name]:name)+(name==='put'?'.mp3':'.wav'));
        if(!response.ok)throw new Error('Sound asset unavailable');
        return [name,await response.arrayBuffer()];
      })).catch(()=>[]);
    }
    unlock(){
      const Audio=root.AudioContext||root.webkitAudioContext;
      if(!Audio)return;
      if(!this.context){
        this.context=new Audio();
        const master=this.context.createGain();master.gain.value=this.enabled?.65:0;
        const limiter=this.context.createDynamicsCompressor();
        limiter.threshold.value=-12;limiter.ratio.value=8;
        master.connect(limiter);limiter.connect(this.context.destination);this.master=master;
        this.ready=this.files.then(files=>Promise.all(files.map(async ([name,data])=>{
          this.buffers[name]=await this.context.decodeAudioData(data);
        }))).catch(()=>{});
      }
      if(this.context.state==='suspended')this.context.resume().catch(()=>{});
    }
    click(){
      if(!this.enabled)return;
      this.unlock();
      if(this.buffers.put)this.play('put',.5);
      else this.ready?.then(()=>{if(this.enabled)this.play('put',.5);});
    }
    setEnabled(enabled){
      this.enabled=Boolean(enabled);
      if(this.master)this.master.gain.setValueAtTime(this.enabled?.65:0,this.context.currentTime);
      if(!this.enabled){
        for(const source of this.activeSources)source.stop();
        this.activeSources.clear();
      }
    }
    play(name,strength,rate=1){
      const c=this.context;
      if(strength<=0||!this.enabled||!c||c.state!=='running'||!this.buffers[name]||document.hidden||this.voices>=12)return;
      const now=c.currentTime,interval=(name==='collision'||name.startsWith('cooper')||name.startsWith('break'))?.035:name==='pocket'?.065:name==='rail'?.055:.02;
      if(now-(this.last[name]??-1)<interval)return;
      this.last[name]=now;
      const source=c.createBufferSource(),gain=c.createGain();
      source.buffer=this.buffers[name];
      source.playbackRate.value=rate;
      gain.gain.value=Math.max(0,Math.min(1,strength));
      source.connect(gain);gain.connect(this.master);this.voices++;this.activeSources.add(source);
      source.onended=()=>{this.voices--;this.activeSources.delete(source);source.disconnect();gain.disconnect();};
      source.start();
    }
    flush(events){
      if(!this.enabled){events.cue=events.impact=events.cooper=events.pocket=events.rail=events.breakWall=events.breakCue=0;return;}
      if(events.cue)this.play('cue',.25+.6*events.cue);
      if(events.impact>8)this.play('collision',.12+.7*Math.sqrt(Math.min(1,events.impact/1100)));
      if(events.cooper>8){
        const blend=Math.max(0,Math.min(1,(events.cooper-120)/880));
        const volume=.12+.7*Math.sqrt(Math.min(1,events.cooper/1100));
        // Linear blending preserves the shared collision transient without doubling it.
        this.play('cooperA',volume*(1-blend));this.play('cooperC',volume*blend);
      }
      for(const key of ['breakWall','breakCue'])if(events[key]>8){
        const speed=Math.min(1,events[key]/1100);
        this.play(key,.18+.58*Math.sqrt(speed),.94+.12*speed);
      }
      if(events.pocket)this.play('pocket',.32);
      if(events.rail>8)this.play('rail',.08+.26*Math.sqrt(Math.min(1,events.rail/1000)));
      events.cue=events.impact=events.cooper=events.pocket=events.rail=events.breakWall=events.breakCue=0;
    }
  }
  root.PoolAudio=PoolAudio;
})(globalThis);
