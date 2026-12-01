/* Original PCM effects; audio never consumes the game's replay random stream. */
(function(root){
  class PoolAudio {
    constructor(){
      this.context=null;this.buffers={};this.last={};this.voices=0;this.enabled=true;this.activeSources=new Set();this.sourceGains=new Map();
      this.timeWarnings=new WeakSet();
      this.foulWarnings=new WeakMap();
      this.files=Promise.all(['cue','collision','pocket','rail','cooperA','cooperC','breakWall','breakCue','put','point','matching','time-alert','foul','change'].map(async name=>{
        const special={cooperA:'A-formation',cooperC:'C-formation',breakWall:'C-breakup-wall',breakCue:'C-breakup-cue'};
        const response=await fetch('assets/audio/'+(special[name]?'previews/cooper/'+special[name]:name)+(['put','point','matching','time-alert','foul','change'].includes(name)?'.mp3':'.wav'));
        if(!response.ok)throw new Error('Sound asset unavailable');
        return [name,await response.arrayBuffer()];
      }).map(task=>task.catch(()=>null))).then(files=>files.filter(Boolean));
    }
    createContext(Audio){
      const old=this.context;
      if(old){old.onstatechange=null;this.stopVoices();if(old.state!=='closed')old.close?.().catch(()=>{});}
      const context=new Audio();this.context=context;this.last={};this.resumePending=null;
      this.failedContext=null;this.resumeAttemptAt=0;
      const master=context.createGain();master.gain.value=this.enabled?.65:0;
      const limiter=context.createDynamicsCompressor();limiter.threshold.value=-12;limiter.ratio.value=8;
      master.connect(limiter);limiter.connect(context.destination);this.master=master;
      context.onstatechange=()=>{if(context===this.context&&context.state==='running'){this.last={};this.failedContext=null;}};
      this.ready=this.files.then(files=>Promise.all(files.map(async ([name,data])=>{
        if(this.buffers[name])return;
        try{const buffer=await context.decodeAudioData(data.slice(0));if(context===this.context)this.buffers[name]=buffer;}catch(e){/* A failed sound does not disable other effects. */}
      }))).catch(()=>{});
    }
    unlock(gesture=false){
      const Audio=root.AudioContext||root.webkitAudioContext;
      if(!Audio)return;
      if(!this.context||this.context.state==='closed')this.createContext(Audio);
      let context=this.context;
      // Some mobile contexts remain interrupted after resume. Rebuild only on a later user gesture.
      if(gesture&&context.state!=='running'&&(this.failedContext===context||this.resumePending&&Date.now()-this.resumeAttemptAt>1000)){
        this.createContext(Audio);context=this.context;
      }
      if(context.state==='running'||!this.enabled||this.resumePending&&!gesture)return;
      this.resumeAttemptAt=Date.now();
      try{
        const pending=Promise.resolve(context.resume()).then(()=>{
          if(context!==this.context)return;
          if(context.state!=='running')this.failedContext=context;
          else {this.last={};this.failedContext=null;}
        }).catch(()=>{if(context===this.context)this.failedContext=context;}).finally(()=>{
          if(this.resumePending===pending)this.resumePending=null;
        });
        this.resumePending=pending;return pending;
      }catch(e){this.failedContext=context;}
    }
    recover(){if(this.context&&this.enabled&&!document.hidden)this.unlock();}
    stopVoices(){
      for(const source of this.activeSources){
        source.onended=null;try{source.stop();}catch(e){}source.disconnect?.();this.sourceGains.get(source)?.disconnect();
      }
      this.activeSources.clear();this.sourceGains.clear();this.voices=0;
    }
    pause(){
      this.stopVoices();
      if(this.context&&this.context.state!=='closed'){
        try{Promise.resolve(this.context.suspend?.()).catch(()=>{});}catch(e){}
      }
    }
    click(){
      if(!this.enabled)return;
      const resumed=this.unlock(true),context=this.context;
      const play=()=>{if(this.enabled&&this.context===context)this.play('put',.5);};
      if(this.buffers.put&&(!context||context.state==='running'))play();
      else Promise.all([this.ready,resumed]).then(play);
    }
    notice(name){
      if(!this.enabled||!this.context||document.hidden)return;
      const resumed=this.unlock(),context=this.context;
      const volume={change:.30,foul:.195,'time-alert':.2925,matching:.39,point:.52}[name]??.65;
      const play=()=>{if(this.enabled&&this.context===context&&!document.hidden)this.play(name,volume);};
      if(this.buffers[name]&&context.state==='running')play();
      else Promise.all([this.ready,resumed]).then(play);
    }
    checkFoul(match,seat=0){
      const event=match.foulEvent;
      if(match.replay||!event||['striking','moving','online-wait'].includes(match.phase))return;
      if(this.foulWarnings.get(match)===event.sequence)return;
      this.foulWarnings.set(match,event.sequence);
      if(event.foul&&(match.state.mode==='local'||event.turn===seat))this.notice('foul');
      if(!event.foul&&['aiming','placing'].includes(match.phase)&&Number.isInteger(event.nextTurn)&&event.nextTurn!==event.turn&&event.winner==null)this.notice('change');
    }
    checkTime(match,now){
      if(!match)return;
      // Offline replay freezes the current turn; it must not re-arm its warning.
      if(match.replay&&match.state.mode!=='online')return;
      if(match.state.mode==='practice'||!['aiming','placing'].includes(match.phase)){
        this.timeWarnings.delete(match);return;
      }
      const remaining=Number.isFinite(match.deadline)?(match.deadline-now)/1000:match.remaining(now);
      if(remaining>=10){this.timeWarnings.delete(match);return;}
      if(!this.timeWarnings.has(match)){this.timeWarnings.add(match);this.notice('time-alert');}
    }
    setEnabled(enabled){
      this.enabled=Boolean(enabled);
      if(this.master)this.master.gain.setValueAtTime(this.enabled?.65:0,this.context.currentTime);
      if(!this.enabled){
        this.stopVoices();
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
      source.connect(gain);gain.connect(this.master);this.voices++;this.activeSources.add(source);this.sourceGains.set(source,gain);
      source.onended=()=>{if(this.activeSources.delete(source))this.voices=Math.max(0,this.voices-1);this.sourceGains.delete(source);source.disconnect();gain.disconnect();};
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
