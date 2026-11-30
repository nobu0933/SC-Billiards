(function(){
  'use strict';
  const $=id=>document.getElementById(id),P=PoolPhysics,R=PoolRules;
  const ctx=$('table').getContext('2d'),pc=$('power-art').getContext('2d');
  let lang='en',rule=8,variant='super',reflectionGuide=true,match=null,sound=true,music=true,drag=null,power=0,scale=1,rotated=false,offsetX=0,offsetY=0;
  let online=null,modalAction='home',onlineStatus='';
  const inputBlocked=()=>!!online&&!online.canControl();
  const andreev=true,samePairReturn=false; // Fixed rules: POCKET / SPLIT.
  const images={},textures={},cache={};
  const audio=new PoolAudio();
  for(const event of ['pointerdown','keydown'])document.addEventListener(event,()=>audio.unlock(),{capture:true});
  let hoverPoint=null,hoveredNumber=null,rightImpactDrag=null;
  let renderDensity=1;
  let ballRenderer=null;
  let rendererError='';
  let setScores=[0,0],awardedWinner=null,resultStarted=0;
  const front=$('front-layer').getContext('2d');
  const colors=['#ffffff','#e5df53','#8e91ed','#b97d85','#9f89bd','#dca478','#d8dc54','#b3a994','#14241b'];
  const text={
    en:{breakRetry:'Break foul — break again at maximum power',place:'Drag the cue ball, then aim and shoot',turn:'Aim and shoot',moving:'',replay:'REPLAY',scratch:'Scratch — place the cue ball',wrong:'Wrong first ball — place the cue ball',breakFoul:'Break foul — place the cue ball',railFoul:'No rail after contact — place the cue ball',home:'Return to title?',cancel:'Cancel',yes:'Return',again:'Play again',soon:'This mode is coming later.',win:'wins!',clear:'Practice complete!',lose:'Practice lost — early or foul 8-ball',power:'POWER'},
    ja:{breakRetry:'ブレイクファウル — 最大パワーで打ち直し',place:'手球を動かして、狙いを定めてください',turn:'狙いを定めてショット',moving:'',replay:'リプレイ中',scratch:'スクラッチ — 手球を配置してください',wrong:'最初に当てた球が違います — 手球を配置',breakFoul:'ブレイクファウル — 手球を配置',railFoul:'クッション未到達 — 手球を配置',home:'タイトルへ戻りますか？',cancel:'キャンセル',yes:'戻る',again:'もう一度',soon:'このモードは今後実装予定です。',win:'の勝利！',clear:'練習クリア！',lose:'敗北 — 8番の早入れ・ファウル',power:'パワー'}
  };
  const tr=key=>text[lang][key]??key;
  async function load(src){
    let url=src,temporary=false;
    if(src.endsWith('.svg')){
      const source=await (await fetch(src)).text();
      const doc=new DOMParser().parseFromString(source,'image/svg+xml');
      const svg=doc.documentElement,box=svg.getAttribute('viewBox').split(/\s+/).map(Number);
      svg.setAttribute('width',box[2]);svg.setAttribute('height',box[3]);
      url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));temporary=true;
    }
    return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>{if(temporary)URL.revokeObjectURL(url);resolve(img);};img.onerror=reject;img.src=url;});
  }
  async function assets(){
    await Promise.all(Array.from({length:16},async(_,id)=>{
      const path='assets/items/ball_'+String(id).padStart(2,'0')+'.svg';
      images[id]=await load(path);
      // Crop the supplied SVG to its visible ball circle for the remaining-ball strip.
      const c=document.createElement('canvas');c.width=c.height=48;
      c.getContext('2d').drawImage(images[id],4.65,4.65,5.7,5.7,0,0,48,48);
      cache[id]=c.toDataURL();
      const source=await (await fetch(path)).text();
      const doc=new DOMParser().parseFromString(source,'image/svg+xml');
      const numbered=doc.querySelector('[id="_レイヤー_4"]');
      if(numbered){
        const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
        svg.setAttribute('xmlns','http://www.w3.org/2000/svg');svg.setAttribute('viewBox','6 6 3 3');
        const style=doc.querySelector('style');if(style)svg.appendChild(style.cloneNode(true));
        svg.appendChild(numbered.cloneNode(true));
        const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));
        const img=await load(url);URL.revokeObjectURL(url);
        const stamp=document.createElement('canvas');stamp.width=stamp.height=256;
        stamp.getContext('2d').drawImage(img,0,0,256,256);
        textures[id]=stamp;
      }
    }));
    images.cue=await load('assets/items/cue.svg');images.pocket=await load('assets/items/pocket.svg');
    await Promise.all(Array.from({length:15},async(_,i)=>{
      const id=i+1;images['hole'+id]=await load('assets/items/hole_'+String(id).padStart(2,'0')+'.svg');
    }));
    images.cooperGlow=await load('assets/items/cooper-glow-c.svg');
    images.magneticGlow=await load('assets/items/magnetic-glow-c.svg');
  }
  function resize(){
    rotated=innerHeight>innerWidth;
    scale=Math.min((rotated?innerHeight:innerWidth)/1080,(rotated?innerWidth:innerHeight)/720);
    renderDensity=Math.max(1,scale*(window.devicePixelRatio||1));
    for(const [id,width,height] of [['table',1080,720],['front-layer',1080,720],['power-art',44,426],['diagram',360,180]]){
      const canvas=$(id);
      canvas.width=Math.ceil(width*renderDensity);
      canvas.height=Math.ceil(height*renderDensity);
      const context=canvas.getContext('2d');
      context.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
      context.imageSmoothingEnabled=true;
      context.imageSmoothingQuality='high';
    }
    if(ballRenderer)ballRenderer.resize(renderDensity);
    diagram();
    offsetX=(innerWidth-(rotated?720:1080)*scale)/2;
    offsetY=(innerHeight-(rotated?1080:720)*scale)/2;
    $('stage').style.transform=rotated
      ?'translate('+ (offsetX+720*scale)+'px,'+offsetY+'px) rotate(90deg) scale('+scale+')'
      :'translate('+offsetX+'px,'+offsetY+'px) scale('+scale+')';
  }
  function point(e){
    return rotated?{x:(e.clientY-offsetY)/scale,y:720-(e.clientX-offsetX)/scale}
      :{x:(e.clientX-offsetX)/scale,y:(e.clientY-offsetY)/scale};
  }
  function diagram(){
    const c=$('diagram').getContext('2d');c.clearRect(0,0,360,180);
    c.strokeStyle='#dcd6ac';c.lineWidth=3;c.strokeRect(2,2,356,176);c.fillStyle='#dcd6ac';
    c.beginPath();c.arc(92,92,7.2,0,Math.PI*2);c.fill();
    const rows=rule===8?[1,2,3,4,5]:[1,2,3,2,1];
    rows.forEach((n,i)=>{for(let j=0;j<n;j++){c.beginPath();c.arc(238+i*12,92+(j-(n-1)/2)*14,6.9,0,Math.PI*2);c.fill();}});
  }
  function name(turn,raw=false){if(online?.meta)return !raw&&turn===online.seat?'You':turn===0?online.meta.hostName:online.meta.guestName;return turn===0?(match.state.name||'Player'):match.state.mode==='cpu'?'CPU':'Player 2';}
  function start(mode,breaker=0,keepScores=false,networkMatch=null){
    if(!keepScores)setScores=[0,0];
    awardedWinner=null;resultStarted=0;
    match=networkMatch||new PoolMatch(rule,mode,$('player-name').value||'Player',variant,andreev,samePairReturn);
    if(!networkMatch){match.state.turn=breaker;match.breaker=breaker;match.aim();}
    $('title-screen').hidden=true;$('game-screen').hidden=false;
    $('mode-label').textContent=mode==='cpu'?'VS CPU':mode.toUpperCase();$('balls').replaceChildren();
    for(let id=1;id<=(rule===8?15:9);id++){
      const img=new Image();img.src=cache[id];img.alt=String(id);img.dataset.id=id;$('balls').appendChild(img);
      img.onpointerenter=()=>{hoveredNumber=id;};
      img.onpointerleave=()=>{if(hoveredNumber===id)hoveredNumber=null;};
    }
    drag=null;rightImpactDrag=null;hoverPoint=null;hoveredNumber=null;power=0;sync();
  }
  function syncSetResult(live){
    // Replay uses the completed live state; undo restores a state with no winner.
    const winner=live.mode==='practice'?null:live.winner;
    if(winner!==awardedWinner){
      if(awardedWinner!==null)setScores[awardedWinner]--;
      awardedWinner=winner;
      if(winner!==null)setScores[winner]++;
      resultStarted=performance.now();
    }
    const ended=match.phase==='ended'&&!match.replay;
    $('set-result').hidden=!ended||live.mode==='practice';
    $('set-scoreboard').hidden=live.mode==='practice';
    const heading=live.mode==='practice'?(live.winner===0?tr('clear'):tr('lose')):
      (online?(live.winner===online.seat?'You':'Opponent'):name(live.winner))+(lang==='ja'?'がセットを獲得！':' wins the set!');
    if(ended&&$('set-heading').textContent!==heading)$('set-heading').textContent=heading;
    const incremented=performance.now()-resultStarted>=750;
    for(const [side,turn] of [['left',online?1-online.seat:1],['right',online?online.seat:0]]){
      const label=$(side+'-set-score'),player=$(side+'-player');
      label.hidden=live.mode==='practice';
      label.textContent=setScores[turn];
      label.setAttribute('aria-label',name(turn)+': '+setScores[turn]+(lang==='ja'?' セット':' sets'));
      label.style.left=(side==='left'?player.offsetLeft+player.offsetWidth+12:player.offsetLeft-48)+'px';
      $('set-'+side+'-name').textContent=online?(turn===online.seat?'You':'Opponent'):name(turn);
      const number=$('set-'+side+'-number');
      const winning=ended&&turn===awardedWinner;
      number.querySelector('.set-score-old').textContent=setScores[turn]-(winning?1:0);
      number.querySelector('.set-score-new').textContent=setScores[turn];
      number.classList.toggle('score-increment',winning&&incremented);
    }
  }
  function syncLobbyLanguage(){
    const ja=lang==='ja';
    $('online-heading').textContent=ja?'オンライン対戦':'Online match';
    $('online-instructions').textContent=ja?'パスワードを入力してフレンドマッチ\n空欄の場合世界中のプレイヤーとランダムマッチ':'Enter a password for a friend match\nLeave blank to match with players worldwide';
    $('passphrase').placeholder=ja?'4桁の数字を入力':'Enter up to 4 digits';
    $('passphrase').setAttribute('aria-label',ja?'対戦パスワード':'Match password');
    $('online-join').textContent=ja?'対戦':'Join';
    $('online-cancel').textContent=ja?'キャンセル':'Cancel';
  }
  function lobbyWaiting(waiting){
    $('passphrase').hidden=waiting;$('passphrase').readOnly=waiting;
    $('online-password').hidden=!waiting;
    $('online-password').textContent=$('passphrase').value.split('').join(' ')||(lang==='ja'?'ランダムマッチ':'Random match');
    $('online-join').disabled=waiting;
  }
  function sync(){
    syncLobbyLanguage();
    $('english').setAttribute('aria-pressed',lang==='en');$('japanese').setAttribute('aria-pressed',lang==='ja');
    $('question').textContent=modalAction==='home'?tr('home'):(lang==='ja'?(modalAction==='surrender'?'このセットを降参しますか？':'対戦から退出しますか？ セット途中なら敗北になります。'):(modalAction==='surrender'?'Surrender this set?':'Leave the match? An unfinished set counts as a loss.'));$('cancel').textContent=tr('cancel');$('confirm').textContent=modalAction==='home'?tr('yes'):(lang==='ja'?'はい':'Confirm');$('again').textContent=tr('again');$('power-label').textContent=tr('power');
    if(!match)return;
    $('undo').hidden=$('home').hidden=!!online;
    $('surrender').hidden=$('leave-online').hidden=!online;
    $('surrender').textContent=lang==='ja'?'降参':'Surrender';
    $('leave-online').textContent=lang==='ja'?'退出':'Leave';
    $('surrender').disabled=!!online&&(online.peerLeft||online.live?.phase==='ended');
    const s=match.state,live=online?.live?.state||match.replay?.liveState||s;
    $('again').textContent=live.mode==='practice'?tr('again'):(lang==='ja'?'次のセットへ':'Next set');
    $('again').classList.toggle('next-set',live.mode!=='practice');
    for(const [id,turn] of [['left-player',online?1-online.seat:1],['right-player',online?online.seat:0]]){
      $(id).hidden=live.mode==='practice'&&turn===1;
      $(id).classList.toggle('active',live.turn===turn);
      $(id).querySelector('.name').textContent=name(turn,true);
      $(id).querySelector('.you-tag').hidden=!online;
      $(id).querySelector('.you-tag').textContent=turn===online?.seat?'You':'Opponent';
      const seconds=live.turn===turn?(online?online.live.remaining(online.now()):match.remaining()):60;
      $(id).classList.toggle('time-warning',live.mode!=='practice'&&live.winner===null&&live.turn===turn&&seconds<10);
      $(id).querySelector('.clock').textContent=live.mode==='practice'?'':Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
    }
    syncSetResult(live);
    $('break-alert').hidden=match.phase!=='break-alert';
    $('break-alert').textContent=lang==='ja'?'ブレイクファウル':'Break foul';
    for(const img of $('balls').children)img.classList.toggle('sunk',s.balls.filter(b=>b.kind!=='hole'&&(b.ids||[b.id]).includes(Number(img.dataset.id))).every(b=>b.sunk));
    $('low-owner').textContent=s.groups.includes('low')?name(s.groups.indexOf('low'))+' ▸':'';
    $('high-owner').textContent=s.mode!=='practice'&&s.groups.includes('high')?'◂ '+name(s.groups.indexOf('high')):'';
    if(s.mode==='practice'&&s.groups[0]==='high'){$('low-owner').textContent='';$('high-owner').textContent='◂ '+name(0);}
    $('message').textContent=onlineStatus||rendererError || (match.replay?tr('replay'):match.phase==='ended'?(s.mode==='practice'?(s.winner===0?tr('clear'):tr('lose')):name(s.winner)+' '+tr('win')):online&&live.turn!==online.seat&&['aiming','placing'].includes(online.live.phase)?(lang==='ja'?'相手が操作中':'Opponent is playing'):tr(match.message));
    $('set-result').classList.toggle('online-result',!!online);
    $('online-result-message').textContent=onlineStatus;
    $('again').hidden=match.phase!=='ended';
    if(online?.peerLeft)$('again').textContent=lang==='ja'?'退出':'Leave';
    $('again').disabled=!!online?.nextWaiting&&!online.peerLeft;
    $('message').hidden=match.phase==='ended';
    $('undo').disabled=!match.canUndo();
    $('replay').disabled=!match.replay&&!match.canReplay();
    $('replay').querySelector('img').src='assets/icon/'+(match.replay&&!match.replay.paused?'pause':'replay')+'.svg';
    $('replay').setAttribute('aria-label',match.replay&&!match.replay.paused?'Pause replay':match.replay?'Resume replay':'Replay');
    $('power').disabled=match.isCPU()||inputBlocked()||!!match.replay||match.phase==='break-alert'||match.phase==='moving'||match.phase==='ended';
    $('impact').disabled=match.isCPU()||inputBlocked()||!!match.replay||['break-alert','striking','moving','ended'].includes(match.phase);
  }
  const light = {x:540, y:200, height:600};
  function shadowPoint(x,y,height){
    const projection=height/(light.height-height);
    return {x:x+(x-light.x)*projection,y:y+(y-light.y)*projection};
  }
  function cueShape(){
    const angle=match.angle;
    const dx=Math.cos(angle),dy=Math.sin(angle);
    const shownPower=match.replay?.stage==='drawing'
      ?match.pendingPower*(1-match.replay.drawTime/match.replay.drawDuration)
      :match.replay?.stage==='ready'?match.pendingPower
      :match.phase==='striking'||match.replay?.stage==='striking'
        ?match.pendingPower*Math.max(0,match.strikeTime/.12):(match.cpuPower||(online&&match.state.turn!==online.seat?match.previewPower||0:power));
    const distance=17+shownPower*80;
    const ball=match.state.balls[0];
    return {angle,dx,dy,x:ball.x-dx*distance,y:ball.y-dy*distance};
  }
  function drawCueShadow(cue){
    // Project both ends from their heights above the cloth onto the table plane.
    const corners=[[-430,-4,24],[-430,4,24],[0,2,10],[0,-2,10]];
    ctx.fillStyle='#2e503e';
    ctx.beginPath();
    corners.forEach(([along,across,height],index)=>{
      const x=cue.x+along*cue.dx-across*cue.dy;
      const y=cue.y+along*cue.dy+across*cue.dx;
      const projected=shadowPoint(x,y,height);
      if(index===0)ctx.moveTo(projected.x,projected.y);
      else ctx.lineTo(projected.x,projected.y);
    });
    ctx.closePath();
    ctx.fill();
  }
  function drawCue(cue){
    front.save();
    front.translate(cue.x,cue.y);
    front.rotate(cue.angle);
    front.scale(-1,1);
    front.drawImage(images.cue,35.87,8.85,144,3,0,-4,430,8);
    front.restore();
  }
  function drawBallShadow(ball){
    const radius=P.T.radius;
    const shadow=shadowPoint(ball.x,ball.y,radius);
    ctx.fillStyle='#234c38';
    ctx.beginPath();
    ctx.ellipse(shadow.x,shadow.y,radius,radius*.83,0,0,7);
    ctx.fill();
  }
  function line(x,y,dx,dy,len){
    const n=Math.hypot(dx,dy);if(n<.001)return;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+dx/n*len,y+dy/n*len);ctx.stroke();
  }
  function drawCooperPreview(ball,radius){
    const [left,right]=ball.ids,cx=ball.x,cy=ball.y;
    front.save();front.beginPath();front.arc(cx,cy,radius,0,Math.PI*2);front.clip();
    front.drawImage(images[left],4.65,4.65,2.85,5.7,cx-radius,cy-radius,radius,2*radius);
    front.drawImage(images[right],7.5,4.65,2.85,5.7,cx,cy-radius,radius,2*radius);
    front.restore();
    front.fillStyle='#fff';front.beginPath();front.arc(cx,cy,radius*.46,0,Math.PI*2);front.fill();
    const number=ball.ids[Math.floor(Date.now()/500)%2];
    if(textures[number])front.drawImage(textures[number],cx-radius*.43,cy-radius*.43,radius*.86,radius*.86);
  }
  function drawSurfaceOutline(points,color){
    ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(...points[0]);
    for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);
    ctx.closePath();ctx.fill();
  }
  function offsetSurface(points,amount){
    const cx=P.grid.centerX,cy=P.grid.centerY;
    return points.map(([x,y])=>[x+(x-cx)*amount/380,y+(y-cy)*amount/380]);
  }
  // Build the trim on the raised edge of the wall. The wall face covers
  // the inward half of each stroke, leaving a nine-unit band outside.
  const wallTop=offsetSurface(P.surfaceOutline,9);
  const trimOutline=new Path2D();
  trimOutline.moveTo(...wallTop[0]);
  for(const point of wallTop.slice(1))trimOutline.lineTo(...point);
  trimOutline.closePath();
  const trimWidth=9;
  const [[trimLeft,trimTop],[trimRight,trimBottom]]=offsetSurface(
    [[P.T.left,P.T.top],[P.T.right,P.T.bottom]],9);
  function draw(){
    if(!match)return;
    const s=match.state,c=s.balls[0];
    ctx.clearRect(0,0,1080,720);
    front.clearRect(0,0,1080,720);
    ctx.fillStyle='#e1cbb3';ctx.beginPath();ctx.roundRect(93,85,894,504,18);ctx.fill();
    // The raised trim and the wall face sit outside the physical green contour.
    ctx.save();
    ctx.lineWidth=2*trimWidth;
    ctx.lineJoin='round';
    ctx.strokeStyle='#1e2a22';
    ctx.stroke(trimOutline);
    // The rail's outer edges cut both pocket-band ends flush with the cushion.
    ctx.beginPath();
    ctx.rect(trimLeft-trimWidth,trimTop-trimWidth,
      trimRight-trimLeft+2*trimWidth,trimBottom-trimTop+2*trimWidth);
    ctx.clip();
    ctx.strokeStyle=s.variant==='super'?'#597571':'#517900';
    ctx.stroke(trimOutline);
    ctx.restore();
    drawSurfaceOutline(wallTop,'#3a594a');
    drawSurfaceOutline(P.surfaceOutline,s.variant==='super'?'#597571':'#477800');
    ctx.strokeStyle='#6d847c';ctx.lineWidth=.6;
    for(let i=1;i<P.grid.columns;i++){
      const x=P.T.left+(P.T.right-P.T.left)*i/P.grid.columns;
      ctx.beginPath();ctx.moveTo(x,P.T.top);ctx.lineTo(x,P.T.bottom);ctx.stroke();
    }
    for(let i=1;i<P.grid.rows;i++){
      const y=P.T.top+(P.T.bottom-P.T.top)*i/P.grid.rows;
      ctx.beginPath();ctx.moveTo(P.T.left,y);ctx.lineTo(P.T.right,y);ctx.stroke();
    }
    if(s.variant==='super')for(const flash of s.fieldFlashes||[]){
      const fade=Math.max(0,1-(Date.now()-flash.start)/500);
      const horizontal=flash.side==='top'||flash.side==='bottom';
      const bound=flash.side==='left'?P.T.left:flash.side==='right'?P.T.right:
        flash.side==='top'?P.T.top:P.T.bottom;
      const low=horizontal?P.T.left:P.T.top,high=horizontal?P.T.right:P.T.bottom;
      ctx.save();ctx.globalAlpha=fade;ctx.lineCap='round';ctx.beginPath();
      if(horizontal){ctx.moveTo(Math.max(low,flash.at-48),bound);ctx.lineTo(Math.min(high,flash.at+48),bound);}
      else{ctx.moveTo(bound,Math.max(low,flash.at-48));ctx.lineTo(bound,Math.min(high,flash.at+48));}
      ctx.strokeStyle='#b97d85';ctx.lineWidth=9;ctx.shadowColor='#b97d85';ctx.shadowBlur=12;
      ctx.globalAlpha=fade*.45;ctx.stroke();
      ctx.shadowBlur=0;ctx.globalAlpha=fade;ctx.lineWidth=4;ctx.stroke();
      ctx.strokeStyle='#f8dce0';ctx.lineWidth=2.2;ctx.stroke();ctx.restore();
    }
    for(const b of s.balls)if(!b.sunk)drawBallShadow(b);
    const centerX=P.grid.centerX,centerY=P.grid.centerY;
    for(const [i,[x,y]] of P.pockets.entries()){
      const radius=P.pocketRadius(i);
      // The SVG's visible inner wall faces down (+Y) in its default orientation.
      const angle=Math.atan2(y-centerY,x-centerX)-Math.PI/2;
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(angle);
      ctx.drawImage(images.pocket,4.65,4.65,5.7,5.7,-radius,-radius,2*radius,2*radius);
      ctx.restore();
    }
    if(s.variant==='super')for(const h of s.holes){
      const angle=Math.atan2(h.y-centerY,h.x-centerX)-Math.PI/2;
      ctx.save();ctx.translate(h.x,h.y);ctx.rotate(angle);
      ctx.drawImage(images.pocket,4.65,4.65,5.7,5.7,-12,-12,24,24);ctx.restore();
    }
    if(s.variant==='super')for(const b of s.balls)if(!b.sunk&&
      (b.kind==='cooper'||b.magneticCue||(b.id===0&&b.magneticContact&&Date.now()-b.magneticContact.start<220))){
      const radius=P.T.radius;
      const afterglow=!b.magneticCue&&b.id===0&&b.magneticContact;
      if(afterglow){ctx.save();ctx.globalAlpha=Math.max(0,1-(Date.now()-b.magneticContact.start)/220);}
      ctx.drawImage(b.kind==='cooper'?images.cooperGlow:images.magneticGlow,
        b.x-radius*2,b.y-radius*2,radius*4,radius*4);
      if(afterglow)ctx.restore();
      if(b.magneticCue&&b.magneticContact){
        const fade=Math.max(0,1-(Date.now()-b.magneticContact.start)/220);
        if(fade){
          ctx.save();ctx.globalAlpha=fade;ctx.strokeStyle='#ffe2e5';ctx.lineWidth=2.5;
          ctx.shadowColor='#d95870';ctx.shadowBlur=9;
          ctx.beginPath();ctx.arc(b.x,b.y,radius*1.7,
            b.magneticContact.angle-.55,b.magneticContact.angle+.55);ctx.stroke();ctx.restore();
        }
      }
    }
    const cueVisible=match.phase!=='break-alert'&&match.phase!=='moving'&&match.phase!=='ended'&&match.replay?.stage!=='moving'&&!c.sunk;
    const cue=cueVisible?cueShape():null;
    if(cueVisible&&!match.replay){
      const a=match.angle,dx=Math.cos(a),dy=Math.sin(a),hit=P.trace(s.balls.filter(b=>b.kind!=='hole'),a);
      ctx.save();ctx.beginPath();ctx.moveTo(...P.surfaceOutline[0]);
      for(let i=1;i<P.surfaceOutline.length;i++)ctx.lineTo(...P.surfaceOutline[i]);
      ctx.closePath();ctx.clip();
      ctx.strokeStyle='#dbe6a3';ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(c.x,c.y);ctx.lineTo(hit.x,hit.y);ctx.stroke();
      ctx.beginPath();ctx.arc(hit.x,hit.y,P.T.radius,0,7);
      if(hit.hit&&!(hit.hit.ids||[hit.hit.id]).some(id=>R.legal(s).includes(id))){
        ctx.fillStyle='rgba(224,57,64,.55)';ctx.fill();
      }
      ctx.stroke();
      if(reflectionGuide&&hit.hit){
        const nx=(hit.hit.x-hit.x)/(2*P.T.radius),ny=(hit.hit.y-hit.y)/(2*P.T.radius),dot=dx*nx+dy*ny;
        line(hit.hit.x,hit.hit.y,nx,ny,125);line(hit.x,hit.y,dx-dot*nx,dy-dot*ny,65);
      }else if(reflectionGuide&&hit.normal){
        const [nx,ny]=hit.normal,dot=dx*nx+dy*ny;line(hit.x,hit.y,dx-2*dot*nx,dy-2*dot*ny,95);
      }
      ctx.restore();
      drawCueShadow(cue);
    }
    if(cueVisible&&match.replay)drawCueShadow(cue);
    if(match.canPlace()&&!c.sunk){
      ctx.beginPath();
      ctx.arc(c.x,c.y,P.T.radius*(c.magneticCue?2.4:1.8),0,Math.PI*2);
      ctx.strokeStyle='#d8d940';
      ctx.lineWidth=P.T.radius*.34;
      ctx.stroke();
    }
    const hovered=hoverPoint&&!drag&&$('modal').hidden
      ?s.balls.find(b=>b.id&&!b.sunk&&Math.hypot(b.x-hoverPoint.x,b.y-hoverPoint.y)<=P.T.radius):null;
    const highlightedNumbers=new Set(hovered?(hovered.ids||[hovered.id]):[]);
    if(hoveredNumber!==null)highlightedNumbers.add(hoveredNumber);
    if(highlightedNumbers.size&&$('modal').hidden){
      ctx.strokeStyle='#e6ed5b';ctx.lineWidth=2.8;
      for(const b of s.balls)if(!b.sunk&&b.id>0&&(b.ids||[b.id]).some(id=>highlightedNumbers.has(id))){
        ctx.beginPath();ctx.arc(b.x,b.y,P.T.radius*1.55,0,Math.PI*2);ctx.stroke();
      }
    }
    match.pocketEffects=match.pocketEffects.filter(b=>P.pocketVisual(b));
    if(ballRenderer)ballRenderer.draw([...s.balls.filter(b=>!b.sunk),...match.pocketEffects],P.T.radius);
    if(cue)drawCue(cue);
    if(hovered){
        const radius=P.T.radius*3;
        if(hovered.kind==='cooper'&&hovered.ids)drawCooperPreview(hovered,radius);
        else front.drawImage(hovered.kind==='hole'?images['hole'+hovered.id]:images[hovered.id],4.65,4.65,5.7,5.7,
          hovered.x-radius,hovered.y-radius,radius*2,radius*2);
    }
    pc.clearRect(0,0,44,426);pc.fillStyle='#315d39';pc.beginPath();pc.roundRect(8,0,27,421,12);pc.fill();
    const gauge=match.replay?.stage==='drawing'
      ?match.pendingPower*(1-match.replay.drawTime/match.replay.drawDuration)
      :match.replay?.stage==='ready'?match.pendingPower
      :match.phase==='striking'||match.replay?.stage==='striking'
        ?match.pendingPower*Math.max(0,match.strikeTime/.12):(match.cpuPower||(online&&match.state.turn!==online.seat?match.previewPower||0:power));
    const top=9+gauge*270;
    pc.save();pc.beginPath();pc.roundRect(10,8,23,413,9);pc.clip();
    pc.fillStyle=['#c9df54','#e5df53','#e5a34e','#df6250'][Math.min(3,Math.floor(gauge*4))];pc.fillRect(10,8,23,top-8);
    pc.translate(20,top);pc.rotate(Math.PI/2);pc.drawImage(images.cue,35.87,8.85,144,3,0,-4,412,8);pc.restore();
    $('impact-dot').style.left=22+match.impact.x*15+'px';
    $('impact-dot').style.top=22+match.impact.y*15+'px';
  }
  function onlineError(error){
    const code=String(error?.code||error?.message||'');
    const message=code==='wait-timeout'?(lang==='ja'?'30秒以内に対戦相手が見つからなかったためキャンセルしました。':'No opponent found within 30 seconds. Matchmaking cancelled.') :code.toLowerCase().includes('permission')
      ?(lang==='ja'?'Firebaseのアクセスルールを公開してください。':'Publish the Firebase access rules first.')
      :code==='phrase'?(lang==='ja'?'合言葉は数字4桁以内で入力してください（空欄でランダム対戦）。':'Use up to four digits, or leave blank for random matchmaking.')
      :(lang==='ja'?'オンライン接続に失敗しました。通信環境とFirebase設定を確認してください。':'Connection failed. Check your network and Firebase settings.');
    $('online-status').textContent=message;if(online?.live)onlineStatus=message;
    if(code==='wait-timeout'){online=null;lobbyWaiting(false);}
  }
  $('passphrase').oninput=e=>{e.target.value=e.target.value.replace(/[^0-9]/g,'').slice(0,4);};
  $('online-form').onsubmit=async e=>{
    e.preventDefault();if(online)return;
    lobbyWaiting(true);
    const session=new PoolOnline({error:onlineError,
      status:value=>{
        const messages={waiting:['対戦相手を待っています…','Waiting for an opponent…'],left:['相手が退出しました','The other player has left.'],
          'result-timeout':['30秒以内に選択されなかったため退出しました','You left because no selection was made within 30 seconds.'],
          'idle-timeout':['90秒間操作しなかったため退出します','You are leaving after 90 seconds without input.']};
        const msg=(messages[value]||messages.left)[lang==='ja'?0:1];
        $('online-status').textContent=msg;if(value!=='waiting')onlineStatus=msg;
        if(value==='idle-timeout'){$('idle-question').textContent=msg;$('idle-exit').textContent=lang==='ja'?'退出':'Leave';$('idle-modal').hidden=false;}
      },
      start:(m,meta,seat,scores)=>{rule=meta.rule;variant=meta.variant;setScores=[...scores];onlineStatus='';session.nextWaiting=false;$('online-lobby').hidden=true;start('online',m.state.turn,true,m);}
    });online=session;
    const phrase=$('passphrase').value;$('passphrase').readOnly=true;
    try{await session.connect(phrase,{rule,variant,name:$('player-name').value});}
    catch(error){onlineError(error);await session.leave();if(online===session)online=null;lobbyWaiting(false);}
  };
  $('idle-exit').onclick=()=>{$('idle-modal').hidden=true;modalAction='leave';$('confirm').click();};
  document.addEventListener('pointerdown',()=>online?.touch(),true);
  document.addEventListener('pointermove',e=>{if(e.buttons)online?.touch();},true);
  window.addEventListener('pagehide',()=>{if(online?.presence)online.d.set(online.presence,{left:true,time:online.d.serverTimestamp()}).catch(()=>{});});
  $('online-cancel').onclick=async()=>{if(online){await online.leave();online=null;}$('online-lobby').hidden=true;lobbyWaiting(false);};
  for(const [id,action] of [['surrender','surrender'],['leave-online','leave']])$(id).onclick=()=>{modalAction=action;$('modal').hidden=false;drag=null;rightImpactDrag=null;power=0;sync();$('cancel').focus();};
  $('player-name').addEventListener('input',e=>{e.target.value=e.target.value.replace(/[^a-z0-9]/gi,'').slice(0,10);});
  $('english').onclick=()=>{lang='en';document.documentElement.lang=lang;sync();};
  $('japanese').onclick=()=>{lang='ja';document.documentElement.lang=lang;sync();};
  for(const b of document.querySelectorAll('[data-rule]'))b.onclick=()=>{
    rule=Number(b.dataset.rule);for(const other of document.querySelectorAll('[data-rule]'))other.setAttribute('aria-pressed',other===b);diagram();
  };
  for(const b of document.querySelectorAll('[data-variant]'))b.onclick=()=>{
    variant=b.dataset.variant;
    for(const other of document.querySelectorAll('[data-variant]'))other.setAttribute('aria-pressed',other===b);
  };
  for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{
    if(b.dataset.mode==='online'){$('online-lobby').hidden=false;lobbyWaiting(false);syncLobbyLanguage();$('online-status').textContent='';$('passphrase').focus();return;}start(b.dataset.mode);
  };
  for(const b of document.querySelectorAll('.music'))b.onclick=()=>{
    music=!music;for(const other of document.querySelectorAll('.music')){other.querySelector('img').src='assets/icon/bgm-'+(music?'on':'off')+'.svg';other.setAttribute('aria-pressed',music);}
  };
  for(const b of document.querySelectorAll('.sound'))b.onclick=()=>{
    sound=!sound;audio.setEnabled(sound);for(const other of document.querySelectorAll('.sound')){other.querySelector('img').src='assets/icon/sound-'+(sound?'on':'off')+'.svg';other.setAttribute('aria-pressed',sound);}
  };
  $('home').onclick=()=>{modalAction='home';sync();$('modal').hidden=false;drag=null;rightImpactDrag=null;power=0;$('cancel').focus();};
  $('cancel').onclick=()=>{$('modal').hidden=true;$('home').focus();};
  $('modal').onclick=e=>{if(e.target===$('modal'))$('cancel').click();};
  $('confirm').onclick=async()=>{if(online){$('modal').hidden=true;if(modalAction==='surrender'){online.send({type:'surrender'});return;}await online.leave();online=null;onlineStatus='';}match=null;$('modal').hidden=true;$('game-screen').hidden=true;$('title-screen').hidden=false;};
  $('undo').onclick=()=>{match.undo();drag=null;hoverPoint=null;power=0;sync();};
  $('replay').onclick=()=>{if(online){online.toggleReplay();match=online.replay||online.live;}else match.toggleReplay();drag=null;rightImpactDrag=null;power=0;sync();};
  $('reflection-guide').onclick=()=>{
    reflectionGuide=!reflectionGuide;
    $('reflection-guide').querySelector('img').src='assets/icon/'+(reflectionGuide?'reflection-guide':'reflection-guide-off')+'.svg';
    $('reflection-guide').setAttribute('aria-pressed',reflectionGuide);
    $('reflection-guide').setAttribute('aria-label',reflectionGuide?'Hide reflection guides':'Show reflection guides');
  };
  $('again').onclick=()=>{if(online){if(online.peerLeft){modalAction='leave';$('confirm').click();return;}online.nextWaiting=true;onlineStatus=lang==='ja'?'相手の選択を待っています':'Waiting for the other player';online.send({type:'next'});sync();}else start(match.state.mode,match.state.mode==='practice'?0:1-match.breaker,true);};
  $('table').onpointerdown=e=>{
    if(e.button!==0)return;
    if(!match||match.isCPU()||inputBlocked()||match.replay||['break-alert','striking','moving','ended'].includes(match.phase))return;
    const p=point(e),c=match.state.balls[0];
    const canPlace=match.canPlace();
    drag={kind:canPlace&&Math.hypot(p.x-c.x,p.y-c.y)<25?'place':'aim',id:e.pointerId};
    $('table').setPointerCapture(e.pointerId);tableMove(e);
  };
  function tableMove(e){
    if(!drag||drag.id!==e.pointerId||!match||match.replay||['break-alert','striking','moving'].includes(match.phase))return;
    const p=point(e),c=match.state.balls[0];
    if(drag.kind==='place')match.place(p.x,p.y);
    else if(drag.kind==='aim'){match.angle=Math.atan2(p.y-c.y,p.x-c.x);if(match.phase==='placing')match.phase='aiming';}
  }
  $('table').onpointermove=e=>{
    hoverPoint=e.pointerType==='touch'?null:point(e);
    tableMove(e);
  };
  $('table').onpointerleave=()=>{hoverPoint=null;};
  $('table').onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    if(!['break-alert','striking','moving'].includes(match.phase)){match.phase='aiming';match.message='turn';}
    drag=null;
  };
  $('table').onpointercancel=()=>{drag=null;};
  $('power').onpointerdown=e=>{
    if(e.button!==0)return;
    if(!match||match.isCPU()||inputBlocked()||match.replay||['break-alert','striking','moving','ended'].includes(match.phase))return;
    drag={kind:'power',id:e.pointerId,start:point(e).y};power=match.state.breakTimeLimit!==undefined&&match.state.break?1:0;$('power').setPointerCapture(e.pointerId);
  };
  $('power').onpointermove=e=>{if(drag?.kind==='power'&&drag.id===e.pointerId)power=match.state.break&&match.state.breakTimeLimit!==undefined?1:Math.max(0,Math.min(1,(point(e).y-drag.start)/270));};
  $('power').onpointerup=e=>{
    if(drag?.kind!=='power'||drag.id!==e.pointerId)return;
    const strength=power;drag=null;power=0;
    if(strength>.005){if(online)online.shoot(strength);else match.shoot(strength);sync();}
  };
  $('power').onpointercancel=()=>{drag=null;power=0;};
  function impactMove(e){
    if(drag?.kind!=='impact'||drag.id!==e.pointerId)return;
    const p=point(e),x=(p.x-1035)/15,y=(p.y-111)/15,length=Math.hypot(x,y);
    match.impact={x:length>1?x/length:x,y:length>1?y/length:y};
  }
  $('impact').onpointerdown=e=>{
    if(e.button!==0)return;
    if(!match||match.isCPU()||inputBlocked()||match.replay||['break-alert','striking','moving','ended'].includes(match.phase))return;
    drag={kind:'impact',id:e.pointerId};$('impact').setPointerCapture(e.pointerId);impactMove(e);
  };
  $('impact').onpointermove=impactMove;
  $('impact').onpointerup=e=>{if(drag?.kind==='impact'&&drag.id===e.pointerId)drag=null;};
  $('impact').onpointercancel=()=>{if(drag?.kind==='impact')drag=null;};
  document.addEventListener('contextmenu',e=>{
    if(match&&!$('game-screen').hidden)e.preventDefault();
  });
  document.addEventListener('pointerdown',e=>{
    if(e.button!==2||!match||match.isCPU()||inputBlocked()||match.replay||$('game-screen').hidden||!$('modal').hidden||
      ['break-alert','striking','moving','ended'].includes(match.phase))return;
    const start=point(e);
    rightImpactDrag={id:e.pointerId,start,impact:{...match.impact}};
    e.preventDefault();
  },true);
  window.addEventListener('pointermove',e=>{
    if(!rightImpactDrag||rightImpactDrag.id!==e.pointerId||!match||!$('modal').hidden||
      ['break-alert','striking','moving','ended'].includes(match.phase))return;
    const p=point(e),x=rightImpactDrag.impact.x+(p.x-rightImpactDrag.start.x)/70;
    const y=rightImpactDrag.impact.y+(p.y-rightImpactDrag.start.y)/70;
    const length=Math.hypot(x,y);
    match.impact={x:length>1?x/length:x,y:length>1?y/length:y};
    e.preventDefault();
  },true);
  for(const type of ['pointerup','pointercancel'])window.addEventListener(type,e=>{
    if(rightImpactDrag?.id===e.pointerId)rightImpactDrag=null;
  },true);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){if(!$('modal').hidden)$('cancel').click();drag=null;rightImpactDrag=null;power=0;}
    if(e.target.tagName==='INPUT'||!match||match.isCPU()||inputBlocked()||!$('modal').hidden)return;
    if(match.replay||match.phase==='break-alert'||match.phase==='moving'||match.phase==='ended')return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();match.angle+=(e.key==='ArrowLeft'?-1:1)*.015;}
    if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();power=Math.max(0,Math.min(1,power+(e.key==='ArrowDown'?.05:-.05)));}
    if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();if(online)online.shoot(power||.35);else match.shoot(power||.35);power=0;sync();}
  });
  let lastUpdate=Date.now(),lastUI=0;
  function advanceSimulation(){
    const now=Date.now();
    const elapsed=Math.max(0,(now-lastUpdate)/1000);
    lastUpdate=now;
    if(online?.live){online.localPower=power;online.tick(elapsed);match=online.replay||online.live;audio.flush(match.soundEvents);}else if(match){match.update(elapsed,now);audio.flush(match.soundEvents);}
  }
  // Rendering may stop in a hidden tab. A shared clock prevents double stepping.
  setInterval(advanceSimulation,100);
  document.addEventListener('visibilitychange',advanceSimulation);
  for(const event of ['pointerdown','pointerup','keydown','click']){
    document.addEventListener(event,e=>{
      if(e.target.closest?.('#undo'))return;
      advanceSimulation();
    },true);
  }
  function frame(now){
    advanceSimulation();
    if(match){
      if(['break-alert','striking','moving'].includes(match.phase)){power=0;drag=null;rightImpactDrag=null;}
      if(online)online.drawPreview(draw);else draw();if(now-lastUI>100){sync();lastUI=now;}
    }
    requestAnimationFrame(frame);
  }
  window.addEventListener('resize',resize);resize();diagram();sync();
  for(const b of document.querySelectorAll('[data-mode]'))b.disabled=true;
  assets().then(()=>{
    ballRenderer=new PoolBallRenderer($('ball-layer'),textures,colors,error=>{rendererError=error;sync();});
    ballRenderer.resize(renderDensity);
    for(const b of document.querySelectorAll('[data-mode]'))b.disabled=false;
    requestAnimationFrame(frame);
  }).catch(error=>{$('title-message').textContent='Unable to initialize graphics. Check WebGL support and open via the local HTTP server.';console.error(error);});
})();
