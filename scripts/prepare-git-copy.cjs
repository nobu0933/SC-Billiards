// Collect the source and runtime assets without local tooling or design inputs.
// Each run creates a new directory; existing copies are never deleted.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),files=new Set();
function add(relative){
  if(!fs.statSync(path.join(root,relative)).isFile())throw Error('Missing file: '+relative);
  files.add(relative);
}
function tree(directory,extension){
  for(const entry of fs.readdirSync(path.join(root,directory),{withFileTypes:true})){
    const relative=path.join(directory,entry.name);
    if(entry.isDirectory())tree(relative,extension);
    else if(entry.name.endsWith(extension))add(relative);
  }
}
for(const file of ['.gitignore','index.html','README.md','GAME_SPECIFICATION.md','firebase.json','firebase/database.rules.json','scripts/preview.cjs','scripts/prepare-git-copy.cjs'])add(file);
tree('src','.js');tree('styles','.css');tree('tests','.cjs');tree('assets/icon','.svg');
for(let id=0;id<=15;id++)add(`assets/items/ball_${String(id).padStart(2,'0')}.svg`);
for(let id=1;id<=15;id++)add(`assets/items/hole_${String(id).padStart(2,'0')}.svg`);
for(const name of ['cue','pocket','cooper-glow-c','magnetic-glow-c'])add(`assets/items/${name}.svg`);
for(const name of ['cue','collision','pocket','rail'])add(`assets/audio/${name}.wav`);
for(const name of ['put','point','matching','time-alert','foul','change'])add(`assets/audio/${name}.mp3`);
for(const name of ['after-hours','velvet-break'])add(`assets/audio/bgm/${name}.mp3`);
for(const name of ['A-formation','C-formation','C-breakup-wall','C-breakup-cue'])add(`assets/audio/previews/cooper/${name}.wav`);
fs.mkdirSync(path.join(root,'.tmp'),{recursive:true});
const output=fs.mkdtempSync(path.join(root,'.tmp','git-copy-'));
let bytes=0;
for(const relative of files){
  const destination=path.join(output,relative);
  fs.mkdirSync(path.dirname(destination),{recursive:true});
  fs.copyFileSync(path.join(root,relative),destination);
  bytes+=fs.statSync(destination).size;
}
console.log(JSON.stringify({folder:output,files:files.size,megabytes:Math.round(bytes/1024/1024*100)/100},null,2));
