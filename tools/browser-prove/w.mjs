import fs from 'fs'; import {Noir} from '@noir-lang/noir_js'; import * as acvm from '@noir-lang/acvm_js';
const toml=fs.readFileSync('/tmp/Prover.toml','utf8'); const inp={};
for(const l of toml.split('\n')){const m=l.match(/^(\w+) = (.*)$/);if(!m)continue;let v=m[2].trim();
 if(v.startsWith('['))inp[m[1]]=JSON.parse(v).map(x=>/^\d+$/.test(String(x))&&m[1]==='path_indices'?Number(x):x);else inp[m[1]]=JSON.parse(v)}
const circ=JSON.parse(fs.readFileSync('/downloads/privacy-solana-work/repo/circuits/withdraw/target/withdraw.json'));
const noir=new Noir(circ); const t=Date.now(); const r=await noir.execute(inp); console.log('execute ms',Date.now()-t,Object.keys(r), r.witness.length);
console.log(Object.keys(acvm).filter(k=>/compress|Witness/.test(k)));
fs.writeFileSync('/tmp/nj/w.raw',r.witness);
