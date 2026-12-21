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
export function renderTeamBall([,primary,dark,animal]){
 if(!FACE[animal])throw new Error('Unknown original mascot');
 const seam='M532 93C346 147 202 272 166 413c-48 175 23 344 166 449 42 31 86 56 135 69';
 return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs>
 <radialGradient id="round" cx=".34" cy=".20" r=".83"><stop stop-color="white" stop-opacity=".66"/><stop offset=".29" stop-color="${primary}"/><stop offset=".76" stop-color="${dark}"/><stop offset="1" stop-color="#110e18"/></radialGradient>
 <linearGradient id="gold" x2=".86" y2="1"><stop stop-color="#ffedaf"/><stop offset=".27" stop-color="#dca75d"/><stop offset=".53" stop-color="#fff3c0"/><stop offset=".79" stop-color="#a66a30"/><stop offset="1" stop-color="#eabe70"/></linearGradient>
 <radialGradient id="glint" cx=".37" cy=".19" r=".62"><stop stop-color="#fff4e6" stop-opacity=".31"/><stop offset=".67" stop-color="#fff4e6" stop-opacity="0"/></radialGradient>
 <pattern id="grain" width="17" height="19" patternUnits="userSpaceOnUse"><circle cx="2" cy="4" r="1.1" fill="#fff" opacity=".19"/><circle cx="11" cy="10" r="1.1" opacity=".19"/><circle cx="8" cy="17" r=".9" fill="#ddd" opacity=".12"/></pattern>
 <clipPath id="ball"><circle cx="512" cy="512" r="438"/></clipPath>
</defs>
<g clip-path="url(#ball)">
 <circle cx="512" cy="512" r="438" fill="url(#round)"/>
 <circle cx="512" cy="512" r="438" fill="url(#grain)"/>
 <circle cx="512" cy="512" r="438" fill="url(#glint)"/>
 <path d="${seam}" fill="none" stroke="#150b08" stroke-opacity=".65" stroke-width="48" transform="translate(7 6)"/>
 <path d="${seam}" fill="none" stroke="#765126" stroke-width="34"/>
 <path d="${seam}" fill="none" stroke="#d6a158" stroke-width="23"/>
 <path d="${seam}" fill="none" stroke="#ffdd93" stroke-width="13" stroke-linecap="round" stroke-dasharray="9 16" transform="translate(-4 -2)"/>
 <path d="${seam}" fill="none" stroke="#805124" stroke-width="10" stroke-dasharray="10 15" stroke-dashoffset="11" transform="translate(4 4)"/>
</g>
<circle cx="512" cy="512" r="437" fill="none" stroke="#140d16" stroke-opacity=".55" stroke-width="2"/>
<g transform="translate(330 345) scale(1.28)">
 <path d="${FACE[animal]}" fill="#2b1a1a" opacity=".88" transform="translate(0 8)"/>
 <path d="${FACE[animal]}" fill="url(#gold)" stroke="#f6dc94" stroke-width="3" stroke-linejoin="round"/>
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
