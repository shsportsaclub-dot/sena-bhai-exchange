import {existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const MAX_PER_DAY=5;
// Original Sena palettes and mascot artwork; these are not official club crests or kit colors.
export const QUEUE=Object.freeze([
 ['larkana-bulls','#c77c36','#563119','bull'],
 ['islamabad-leopards','#3c816c','#16362e','leopard'],
 ['azad-jammu-and-kashmir-jaguars','#6b8045','#303c20','jaguar'],
 ['lahore-eagles','#484d91','#211b56','eagle'],
 ['peshawar-panthers','#535870','#181b37','panther'],
 ['sialkot-bisons','#8f6442','#3d2519','bison'],
 ['rawalpindi-rams','#477898','#183444','ram'],
 ['fata-cheetahs','#c88540','#5c3122','cheetah'],
 ['quetta-bears','#675a91','#302249','bear'],
 ['hyderabad-hawks','#4a7b89','#184355','hawk'],
 ['dera-murad-jamali-ibexes','#6c8c62','#284832','ibex'],
 ['peshawar-markhors','#8e6950','#472f2a','markhor'],
]);
const FACE={
 bull:'M170 92Q75 111 44 35q-6 103 81 121l30 64 25 18 20-62 20 62 25-18 30-64q87-18 81-121-31 76-126 57l-30-12Z',
 leopard:'M89 94q-17-70 55-60l19 32 37-7 37 7 19-32q72-10 55 60l-29 47-22 74-60 25-60-25-22-74Z',
 jaguar:'M97 96q-35-62 37-65l28 31 38-3 38 3 28-31q72 3 37 65l-20 51-37 81-46 19-46-19-37-81Z',
 eagle:'M37 58q83-1 163 56 80-57 163-56l-45 62-92 28 25 23-51 74-51-74 25-23-92-28Z',
 panther:'M79 86l20-64 60 52 41-13 41 13 60-52 20 64-33 101-53 54-70 1-53-55Z',
 bison:'M104 82Q40 93 26 47q-8 74 63 92l32 68 42 36 37-18 39 18 42-36 30-68q71-18 63-92-14 46-78 35l-68-35h-55Z',
 ram:'M139 90Q93 6 39 64q-24 49 27 79 30 16 53-9-37 3-42-19-1-21 20-18l39 37 16 67 48 43 48-43 16-67 39-37q21-3 20 18-5 22-42 19 23 25 53 9 51-30 27-79-54-58-100 26l-61-32Z',
 cheetah:'M99 84Q72 18 133 27l32 42 35-9 35 9 32-42q61-9 34 57l-28 66-24 63-49 33-49-33-24-63Z',
 bear:'M103 96Q61 86 79 43q28-37 63-9l19 24 39-7 39 7 19-24q35-28 63 9 18 43-24 53l-2 69q-21 75-95 76-74-1-95-76Z',
 hawk:'M43 43q109 12 153 71 48-58 161-70l-53 70-79 43 34 19-61 69-45-78 22-18-84-32Z',
 ibex:'M150 105Q67 39 87 3q32 75 100 88l13-12 13 12Q281 78 313 3q20 36-63 102l-12 77-38 64-38-64Z',
 markhor:'M156 114Q75 86 117 60q31-18-20-56 79 26 47 66-6 16 40 25h32q46-9 40-25-32-40 47-66-51 38-20 56 42 26-39 54l-14 77-30 56-30-56Z'
};
const CAT=new Set(['leopard','jaguar','cheetah','panther']);
const BIRD=new Set(['eagle','hawk']);
const details=(animal)=>{
 if(BIRD.has(animal))return '<path d="M134 126l54 22-18 16zm132 0-54 22 18 16zM177 179l23 45 23-45-23 12z" fill="#331b17"/>';
 const eyes='<path d="m121 123 54 13-32 17zm158 0-54 13 32 17zM174 188l26-10 26 10-26 25z" fill="#392419"/>';
 const spots=CAT.has(animal)&&animal!=='panther'?'<path d="M138 83h9m18 13h12m65-13h11m-30 13h12m-86 68h8m88 0h8" stroke="#6d4026" stroke-width="8" stroke-linecap="round"/>':'';
 return eyes+spots;
};
function leatherGrain(){
 // Deterministic, irregular leather-cell ridges. No pixel texture is imported.
 let seed=817;
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const points=Array.from({length:15},(_,y)=>Array.from({length:15},(_,x)=>[x*8+(rnd()-.5)*5+(y%2)*3,y*8+(rnd()-.5)*5]));
 const p=(x,y)=>points[y][x].map(v=>v.toFixed(1)).join(' ');
 let path='';
 for(let y=0;y<14;y++)for(let x=0;x<14;x++){
   path+='M'+p(x,y)+'L'+p(x+1,y)+'L'+p(x,y+1);
   if(rnd()>.52)path+='L'+p(x+1,y+1);
 }
 return path;
}
function braidedStitches(){
 const curves=[[[537,51],[308,77],[137,221],[91,388]],[[91,388],[15,620],[157,895],[438,954]]];
 let bodies='',highlights='',sideRows='',carry=0,prior=null;
 for(const c of curves){
  for(let n=0;n<=240;n++){
   const t=n/240, u=1-t;
   const x=u*u*u*c[0][0]+3*u*u*t*c[1][0]+3*u*t*t*c[2][0]+t*t*t*c[3][0];
   const y=u*u*u*c[0][1]+3*u*u*t*c[1][1]+3*u*t*t*c[2][1]+t*t*t*c[3][1];
   if(prior)carry+=Math.hypot(x-prior[0],y-prior[1]);prior=[x,y];
   if(carry<15)continue;
   carry-=15;
   const dx=3*(u*u*(c[1][0]-c[0][0])+2*u*t*(c[2][0]-c[1][0])+t*t*(c[3][0]-c[2][0]));
   const dy=3*(u*u*(c[1][1]-c[0][1])+2*u*t*(c[2][1]-c[1][1])+t*t*(c[3][1]-c[2][1]));
   const angle=Math.atan2(dy,dx)*180/Math.PI;
   const pos='translate('+x.toFixed(1)+' '+y.toFixed(1)+') rotate('+angle.toFixed(1)+')';
   bodies+='<path d="M-8-5Q-7-11 5-6L9 0Q6 7-5 5L-9 0Z" transform="'+pos+'" />';
   highlights+='<path d="M-6-5Q-2-8 5-4" transform="'+pos+'" />';
   const size=Math.hypot(dx,dy), nx=-dy/size, ny=dx/size;
   for(const side of [-1,1]){
    const place='translate('+(x+nx*side*13).toFixed(1)+' '+(y+ny*side*13).toFixed(1)+') rotate('+(angle+side*12).toFixed(1)+')';
    sideRows+='<path d="M-8 0Q-2-5 7-2Q2 5-7 3Z" transform="'+place+'"/>';
   }
  }
 }
 return '<g fill="url(#sideThread)" stroke="#503626" stroke-width=".8">'+sideRows+'</g><g fill="url(#thread)" stroke="#5b3515" stroke-width="1.15">'+bodies+'</g><g fill="none" stroke="#ffefb2" stroke-opacity=".77" stroke-width="1.4" stroke-linecap="round">'+highlights+'</g>';
}
const LEATHER_GRAIN=leatherGrain();
const STITCHES=braidedStitches();
export function renderTeamBall([,primary,dark,animal]){
 if(!FACE[animal])throw new Error('Unknown original mascot');
 const seam='M537 51C308 77 137 221 91 388C15 620 157 895 438 954';
 return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" data-finish="leather-v2">
<defs>
 <radialGradient id="round" cx=".34" cy=".22" r=".85"><stop stop-color="#f6dccc"/><stop offset=".21" stop-color="${primary}"/><stop offset=".66" stop-color="${dark}"/><stop offset="1" stop-color="#100c14"/></radialGradient>
 <radialGradient id="softbox" cx=".51" cy=".31" r=".49"><stop stop-color="#fff5e9" stop-opacity=".38"/><stop offset=".44" stop-color="#ffe4cb" stop-opacity=".11"/><stop offset="1" stop-color="#fff6e0" stop-opacity="0"/></radialGradient>
 <linearGradient id="panel" x2="1" y2=".2"><stop stop-color="${dark}" stop-opacity=".52"/><stop offset=".55" stop-color="${primary}" stop-opacity=".34"/><stop offset="1" stop-color="${dark}" stop-opacity=".52"/></linearGradient>
 <linearGradient id="gold" x2=".7" y2="1"><stop stop-color="#fff7c2"/><stop offset=".27" stop-color="#b97a37"/><stop offset=".50" stop-color="#fff0a6"/><stop offset=".70" stop-color="#cc8e41"/><stop offset="1" stop-color="#6d361b"/></linearGradient>
 <linearGradient id="metalFace" x2=".8" y2="1"><stop stop-color="${primary}"/><stop offset=".35" stop-color="${dark}"/><stop offset=".68" stop-color="${primary}"/><stop offset="1" stop-color="#22151b"/></linearGradient>
 <linearGradient id="sideThread" x2=".3" y2="1"><stop stop-color="#ffda9d"/><stop offset=".35" stop-color="${primary}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
 <linearGradient id="thread" x1="0" y1="0" x2=".35" y2="1"><stop stop-color="#fff2ab"/><stop offset=".31" stop-color="#d6a04d"/><stop offset=".7" stop-color="#926028"/><stop offset="1" stop-color="#563416"/></linearGradient>
 <pattern id="leatherCells" width="112" height="112" patternUnits="userSpaceOnUse"><path d="${LEATHER_GRAIN}" fill="none" stroke="#231323" stroke-opacity=".30" stroke-width=".63"/><path d="${LEATHER_GRAIN}" transform="translate(.5 .75)" fill="none" stroke="#fff5e2" stroke-opacity=".27" stroke-width=".57"/></pattern>
 <pattern id="pores" width="11" height="13" patternUnits="userSpaceOnUse"><circle cx="2" cy="3" r=".52" fill="#160d17" opacity=".34"/><circle cx="8" cy="9" r=".44" fill="#ffead5" opacity=".27"/></pattern>
 <clipPath id="ball"><circle cx="512" cy="512" r="470"/></clipPath>
 <clipPath id="metalCut"><path d="${FACE[animal]}"/></clipPath>
</defs>
<g clip-path="url(#ball)">
 <circle cx="512" cy="512" r="470" fill="url(#round)"/>
 <path d="M610 25Q860 96 957 379q70 285-129 532 58-305-53-527Q724 245 572 43Z" fill="url(#panel)"/>
 <circle cx="512" cy="512" r="470" fill="url(#leatherCells)"/>
 <circle cx="512" cy="512" r="470" fill="url(#pores)"/>
 <ellipse cx="536" cy="300" rx="351" ry="310" transform="rotate(-12 536 300)" fill="url(#softbox)"/>
 <path d="${seam}" fill="none" stroke="#1b100c" stroke-opacity=".67" stroke-width="50" stroke-linecap="round" transform="translate(5 5)"/>
 <path d="${seam}" fill="none" stroke="${dark}" stroke-width="40" stroke-linecap="round"/>
 <path d="${seam}" fill="none" stroke="${primary}" stroke-width="9" stroke-linecap="round" stroke-dasharray="14 8" transform="translate(11 -3)"/>
 <path d="${seam}" fill="none" stroke="#f8d18e" stroke-width="2.3" transform="translate(15 -3)" opacity=".56"/>
 <path d="${seam}" fill="none" stroke="#70441c" stroke-width="20" stroke-linecap="round"/>
 ${STITCHES}
</g>
<circle cx="512" cy="512" r="469" fill="none" stroke="#2b1720" stroke-opacity=".59" stroke-width="2"/>
<g transform="translate(314 316) scale(1.48)">
 <path d="${FACE[animal]}" fill="#1a1016" opacity=".32" stroke="#1a1016" stroke-width="10" stroke-linejoin="round" transform="translate(6 10)"/>
 <path d="${FACE[animal]}" fill="#3f2516" stroke="#4f2e17" stroke-width="8" stroke-linejoin="round" transform="translate(0 5)"/>
 <path d="${FACE[animal]}" fill="url(#metalFace)" stroke="url(#gold)" stroke-width="7" stroke-linejoin="round"/>
 <g clip-path="url(#metalCut)"><rect x="24" y="2" width="360" height="245" fill="url(#leatherCells)" opacity=".53"/></g>
 <path d="${FACE[animal]}" fill="none" stroke="#fff2ab" stroke-opacity=".44" stroke-width="1.35" stroke-linejoin="round" transform="translate(-.6 -.85)"/>
 ${details(animal)}
</g>
</svg>\n`;
}

const FOLDER='team-dps/silver-2026-27';
const LIMIT_PATH='public/generated-team-dps.json';
function dayIST(d){return new Date(d.getTime()+19_800_000).toISOString().slice(0,10);}
function atomic(file,data){writeFileSync(file+'.tmp',data);renameSync(file+'.tmp',file);}
export function runBatch({root,at=new Date(),limit=MAX_PER_DAY}={}){
 const cap=Number.isInteger(limit)&&limit>=0?Math.min(MAX_PER_DAY,limit):MAX_PER_DAY;
 const day=dayIST(at), pub=join(root,'public'), stateFile=join(root,LIMIT_PATH);
 const state=existsSync(stateFile)?JSON.parse(readFileSync(stateFile,'utf8')):{generated:{}};
 const count=Object.values(state.generated).filter(d=>d===day).length;
 if(Object.values(state.generated).some(d=>d>day))throw new Error('Batch date precedes saved state');
 const added=[];
 mkdirSync(join(pub,FOLDER),{recursive:true});
 for(const item of QUEUE){
   if(count+added.length>=cap)break;
   const key=item[0], file=join(pub,FOLDER,key+'.svg');
   if(Object.hasOwn(state.generated,key))continue;
   const svg=renderTeamBall(item);
   if(existsSync(file)&&readFileSync(file,'utf8')!==svg)throw new Error('Refusing to overwrite '+key);
   if(!existsSync(file))writeFileSync(file,svg,{flag:'wx'});
   state.generated[key]=day;
   added.push(key);
 }
 if(added.length){
  atomic(stateFile,JSON.stringify(state,null,2)+'\n');
  atomic(join(pub,'generated-team-dps.mjs'),'export const GENERATED_TEAM_DPS=Object.freeze('+JSON.stringify(Object.keys(state.generated))+');\n');
 }
 return {day,added,remaining:QUEUE.filter(([key])=>!Object.hasOwn(state.generated,key)).length};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const root=fileURLToPath(new URL('../',import.meta.url));
 process.stdout.write(JSON.stringify(runBatch({root}))+'\n');
}
