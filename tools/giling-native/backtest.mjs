// Backtests of known bug classes against the LIVE devnet program using simulateTransaction only (nothing is sent, no funds move).
import * as L from './giling2-lib.mjs';import fs from 'fs';
import {Connection,Keypair,Transaction,ComputeBudgetProgram,PublicKey} from '@solana/web3.js';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));async function R(f){for(let i=0;i<8;i++){try{return await f()}catch(e){if(!/429|Too many/.test(String(e.message)))throw e;await sleep(3000*(i+1))}}throw new Error('rpc 429')}
const conn=new Connection('https://api.devnet.solana.com','confirmed');
const kp=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('giling-root3.json'))));
const lv=await (await fetch('http://localhost:3778/api/leaves',{headers:{cookie:'demo=REDACTED-DEMO-CODE'}})).json();
const tree=new L.Tree();tree.leaves=lv.leaves.map(x=>BigInt(x));
const dummy=Keypair.generate().publicKey,rh=L.rhash(dummy);
const kg=L.keygen();const p=L.prove({tree,ins:[],outs:[L.note(7000000n,kg.pk),L.note(0,0)],pubIn:10000000n,pubOut:0n,rh});
const memo=Buffer.alloc(L.MEMO_LEN);
const base={root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:10000000n,pubOut:0n,rh,proof:p.proof,memo,recipient:dummy,relayer:kp.publicKey};
const CODES={6000:'PoseidonSyscall',6001:'TreeFull',6002:'StaleRoot',6003:'RecipientMismatch',6004:'TransferFailed',6005:'ProofMalformed',6006:'ProofVerificationFailed'};
const cu=ComputeBudgetProgram.setComputeUnitLimit({units:600000});
async function sim(o){const t=new Transaction().add(cu,L.ix(o));t.feePayer=kp.publicKey;t.recentBlockhash=(await R(()=>conn.getLatestBlockhash())).blockhash;t.sign(kp);
 const r=await R(()=>conn.simulateTransaction(t));const e=r.value.err;let why='accepted (simulation ok)';if(e){const c=e.InstructionError&&e.InstructionError[1]&&e.InstructionError[1].Custom;why=(CODES[c]||('error '+JSON.stringify(e)));const lg=(r.value.logs||[]).find(l=>/already in use|Error Message/.test(l));if(lg&&!CODES[c])why+=' | '+lg.replace(/^Program log: /,'').slice(0,90)}return{ok:!e,why}}
const stale=new L.Tree();stale.leaves=tree.leaves.slice(0,Math.max(1,tree.leaves.length-12));
// a spent nullifier pair from a real past tx
let spent;const sigs=await R(()=>conn.getSignaturesForAddress(L.POOL,{limit:15}));
for(const g of sigs){if(g.err)continue;const past=await R(()=>conn.getTransaction(g.signature,{maxSupportedTransactionVersion:0}));if(!past)continue;const pk=past.transaction.message.staticAccountKeys;const ixx=past.transaction.message.compiledInstructions.find(i=>pk[i.programIdIndex].equals(L.PID)&&i.data.length>200);if(!ixx)continue;const d=Buffer.from(ixx.data);spent=[L.unle(d.subarray(40,72)),L.unle(d.subarray(72,104))];console.log('spent nf from tx',g.signature);break}
const cases=[
 ['0 baseline: valid deposit proof','control',{}],
 ['1 Groth16 public-input binding: public_in +1','binding',{pubIn:10000001n}],
 ['2 binding: public_out = 1 (value out of nothing)','binding',{pubOut:1n}],
 ['3 binding: output commitment oc0 swapped','binding',{ocs:[p.ocs[0]+1n,p.ocs[1]]}],
 ['4 binding: nullifier nf0 swapped','binding',{nfs:[p.nfs[0]+1n,p.nfs[1]]}],
 ['5 binding: recipient hash altered (relayer redirects payout)','binding',{rh:rh+1n}],
 ['6 binding: other recipient account, same proof','binding',{recipient:Keypair.generate().publicKey}],
 ['7 unknown root (random)','stale root',{root:123456789n}],
 ['8 stale root: root from 12 leaves ago','stale root',{root:stale.root()}],
 ['9 nullifier double spend: reuse nullifiers of a past tx','double spend',{nfs:spent}],
 ['10 same nullifier twice in one tx (nf1 = nf0)','double spend',{nfs:[p.nfs[0],p.nfs[0]]}],
];
const out=[];for(const [name,cls,mut] of cases){let r;try{r=await sim({...base,...mut})}catch(e){r={ok:false,why:'sim error: '+String(e.message).slice(0,80)}}
 const expectOk=name.startsWith('0');const pass=expectOk?r.ok:!r.ok;out.push({name,cls,result:r.why,pass});console.log((pass?'PASS ':'FAIL ')+name+' -> '+r.why)}
fs.writeFileSync('/downloads/backtest-result.json',JSON.stringify({at:new Date().toISOString(),program:String(L.PID),out},null,1));
console.log(out.filter(x=>x.pass).length+'/'+out.length+' as expected');
