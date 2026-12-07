// scale test: ~4,849 synthetic rows + 11,188 synthetic chunks; measures size, build time, startup parse, lookup time
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const dir='/downloads/recover';
let seed=7; const rnd=()=> (seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
const words=[]; const L='ابتثجحخدذرزسشصضطظعغفقكلمنهوي';
for(let i=0;i<6000;i++){let w='';const len=3+Math.floor(rnd()*6);for(let j=0;j<len;j++)w+=L[Math.floor(rnd()*L.length)];words.push(w);}
const pick=n=>Array.from({length:n},()=>words[Math.floor(rnd()*words.length)]).join(' ');
const sids=['ar','hist','fl1','chem','prog','math','phys','acc','bus','psy','fl2'];
const LAB=['أ','ب','ج','د'];
const rows=[],chunks=[];
for(let n=0;n<4849;n++){const sid=sids[n%sids.length];
 const d={sid,sa:sid,lg:'ar',pg:1+n%200,ps:rnd()<0.2?pick(60):'',q:pick(18)+'؟',o:LAB.map(l=>({l,t:pick(5)})),u:pick(3),l:pick(3),src:rnd()<0.5?'app':'bank'};
 rows.push({n,id:sid+'-'+n,data:JSON.stringify(d),k:LAB[n%4],ev:rnd()<0.3?pick(30):'',qt:rnd()<0.5?pick(40):''});}
for(let i=0;i<11188;i++){chunks.push({book:'B'+(i%30),subject:sids[i%sids.length],language:'ar',part:1,page:1+i%300,text:pick(180)});}
fs.writeFileSync(dir+'/scale-dump.jsonl',rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
fs.writeFileSync(dir+'/scale-chunks.jsonl',chunks.map(r=>JSON.stringify(r)).join('\n')+'\n');
let t=Date.now();
execFileSync('node',[dir+'/build.mjs','--dump',dir+'/scale-dump.jsonl','--chunks',dir+'/scale-chunks.jsonl','--exclude-book','none','--out',dir+'/dist/worker.scale.js'],{stdio:'inherit'});
console.log('build ms',Date.now()-t);
const src=fs.readFileSync(dir+'/dist/worker.scale.js','utf8');
fs.writeFileSync(dir+'/dist/worker.scale.probe.mjs',src+'\nexport { findQuestion, loadQ };\n');
t=process.hrtime.bigint();
const W=await import(dir+'/dist/worker.scale.probe.mjs?x='+Date.now());
console.log('startup (module parse+eval) ms',Number(process.hrtime.bigint()-t)/1e6);
const q=rows[100]; const qd=JSON.parse(q.data);
t=process.hrtime.bigint();
const f=await W.findQuestion({},qd.q); 
console.log('findQuestion ms',Number(process.hrtime.bigint()-t)/1e6,'found n=',f&&f.n,'expected 100');
t=process.hrtime.bigint(); for(let i=0;i<1000;i++) W.loadQ({},i); console.log('1000 loadQ ms',Number(process.hrtime.bigint()-t)/1e6);
