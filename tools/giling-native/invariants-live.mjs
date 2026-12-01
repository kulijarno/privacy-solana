// Monitor: reads the devnet pool history and checks the invariants. Exit 1 on any violation.
// Usage: node invariants-live.mjs [--watch MINUTES]   (devnet only, read-only, no keys)
import {Connection} from '@solana/web3.js';
import fs from 'fs';
import * as L from './giling2-lib.mjs';
import {checkInvariants} from './invariants-core.mjs';
const CF=process.env.INV_CACHE||'/tmp/inv-cache.json';let cache={};try{cache=JSON.parse(fs.readFileSync(CF))}catch(e){}
const sl=ms=>new Promise(r=>setTimeout(r,ms));
const conn=new Connection(process.env.RPC||'https://api.devnet.solana.com','confirmed');
const retry=async(f)=>{for(let a=0;a<40;a++){try{return await f()}catch(e){await sl(Math.min(1500*(a+1),12000))}}throw new Error('rpc failed')};
const POOLB58=L.POOL.toBase58();
async function once(){
  const sigs=[];let before;
  for(;;){const p=await retry(()=>conn.getSignaturesForAddress(L.POOL,{before,limit:1000}));if(!p.length)break;sigs.push(...p);before=p[p.length-1].signature;if(p.length<1000)break}
  const okSigs=sigs.filter(s=>!s.err);let fetched=0;
  for(const s of okSigs){if(s.signature in cache)continue;
    const t=await retry(async()=>{const x=await conn.getTransaction(s.signature,{maxSupportedTransactionVersion:0});if(!x)throw new Error('null');return x});
    const m=t.transaction.message,keys=m.staticAccountKeys;const ixx=m.compiledInstructions.find(i=>keys[i.programIdIndex].equals(L.PID));
    let rec=null;
    if(ixx&&Buffer.from(ixx.data).length>216){const d=Buffer.from(ixx.data);const u=(a,b)=>L.unle(d.subarray(a,b)).toString();
      const pi=keys.findIndex(k=>k.toBase58()===POOLB58);const ri=ixx.accountKeyIndexes[3];
      let idx=null;for(const l of t.meta.logMessages||[]){if(!l.startsWith('Program data: '))continue;const b=Buffer.from(l.slice(14),'base64');if(b.length>=144&&b.subarray(0,8).equals(Buffer.from(require_disc())))idx=Number(b.readBigUInt64LE(136))}
      const relayerIdx=ixx.accountKeyIndexes[4];
      rec={sig:s.signature,idx,root:u(8,40),nf0:u(40,72),nf1:u(72,104),oc0:u(104,136),oc1:u(136,168),pubIn:d.readBigUInt64LE(168).toString(),pubOut:d.readBigUInt64LE(176).toString(),
        poolPre:t.meta.preBalances[pi],poolPost:t.meta.postBalances[pi],recipientDelta:(ri!==pi&&ri!==relayerIdx)?t.meta.postBalances[ri]-t.meta.preBalances[ri]:null,slot:t.slot}}
    cache[s.signature]=rec;if(++fetched%25===0)fs.writeFileSync(CF,JSON.stringify(cache));await sl(250)}
  fs.writeFileSync(CF,JSON.stringify(cache));
  const recs=okSigs.map(s=>cache[s.signature]).filter(r=>r&&r.idx!==null).map(r=>({...r,root:BigInt(r.root),nf0:BigInt(r.nf0),nf1:BigInt(r.nf1),oc0:BigInt(r.oc0),oc1:BigInt(r.oc1),pubIn:BigInt(r.pubIn),pubOut:BigInt(r.pubOut),poolPre:BigInt(r.poolPre),poolPost:BigInt(r.poolPost),recipientDelta:r.recipientDelta===null?null:BigInt(r.recipientDelta)}));
  const PLEN=(await retry(()=>conn.getAccountInfo(L.POOL))).data.length;
  const rent=BigInt(await retry(()=>conn.getMinimumBalanceForRentExemption(PLEN)));
  const poolNow=BigInt(await retry(()=>conn.getBalance(L.POOL)));
  const res=checkInvariants(recs,{rent,poolNow,fee:L.FEE,rootAccept:4,H:L.H,zeros:L.zeros,depth:L.DEPTH});
  console.log(new Date().toISOString(),'txs checked',res.txs,'deposits',res.sumIn,'exits',res.sumOut,'fees',res.sumFee,'pool now',poolNow,'ledger',res.expect,'violations',res.violations.length);
  for(const x of res.violations.slice(0,30))console.log(' VIOLATION',x.inv,x.sig,x.msg);
  return res.violations.length;
}
import {createHash} from 'crypto';
function require_disc(){return createHash('sha256').update('event:TransactEvent').digest().subarray(0,8)}
const w=process.argv.indexOf('--watch');
if(w>0){for(;;){try{await once()}catch(e){console.log('error',e.message)}await sl(+process.argv[w+1]*60000)}}
else process.exit(await once()?1:0);
