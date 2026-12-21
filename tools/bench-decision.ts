// Run: npx tsx --tsconfig tools/tsconfig.test.json tools/bench-decision.ts  (needs /home/claude/opimg + bench crops)
import sharp from '../server/node_modules/sharp/lib/index.js';
import { readdirSync, readFileSync } from 'node:fs';
import { cardHash, distance, hamming } from '../src/vision/cardHash';
import { pictureVerdict } from '../src/vision/byPicture';
async function hf(p:string,w?:number){const im=sharp(p).removeAlpha();const {data,info}=await (w?im.resize(160,224,{fit:'fill'}):im).raw().toBuffer({resolveWithObject:true});return cardHash(data,info.width,info.height,info.channels);}
(async()=>{
 const refs=readdirSync('/home/claude/opimg').sort(); const H:any[]=[];
 for(let i=0;i<refs.length;i+=32) H.push(...await Promise.all(refs.slice(i,i+32).map(f=>hf(`/home/claude/opimg/${f}`,1))));
 const modes = process.argv.slice(2).length ? process.argv.slice(2) : ['normal','hard'];
 for(const t of modes){
  const truth=JSON.parse(readFileSync(`/home/claude/bench/truth_${t}.json`,'utf8'));
  let n=0,exact=0,inGroup=0,unused=0,wrong=0,sameImg=0;
  for(const [cam,ref] of Object.entries<string>(truth)){
   n++; const q=await hf(`/home/claude/bench/cam/${cam}`); const d=H.map(h=>distance(q,h)); const o=d.map((x,i)=>i).sort((a,b)=>d[a]-d[b]).slice(0,12);
   const hits=o.map(i=>({g:'onepiece',i,d:d[i]})); const v=pictureVerdict(hits); const want=refs.indexOf(ref);
   if(!v.use){unused++;continue;}
   const g=v.group.map(h=>h.i);
   if(g[0]===want) exact++;
   else if(g.includes(want)) inGroup++;
   else if(hamming(H[want].bits,H[g[0]].bits)<=12) sameImg++;
   else wrong++;
  }
  console.log(`${t}: picture used ${(100*(n-unused)/n).toFixed(1)}% | exact first ${(100*exact/n).toFixed(1)}% | in look-alike group (text decides / asks) ${(100*inGroup/n).toFixed(1)}% | identical picture ${(100*sameImg/n).toFixed(1)}% | WRONG card picked ${(100*wrong/n).toFixed(1)}% | fell back to text ${(100*unused/n).toFixed(1)}%`);
 }
})();
