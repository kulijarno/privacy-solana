// resumable driver; run repeatedly (each call ~100s). state in v6/state.json, truth log v6/events.jsonl
const fs=require('fs');const {execFileSync}=require('child_process');const W='/downloads/privacy-solana-work/';process.chdir(W);
const cfg=JSON.parse(fs.readFileSync('v6/config.json'));
let st=fs.existsSync('v6/state.json')?JSON.parse(fs.readFileSync('v6/state.json')):{step:0,deposited:0,notes:{},done:{}};
const save=()=>fs.writeFileSync('v6/state.json',JSON.stringify(st));
const log=o=>fs.appendFileSync('v6/events.jsonl',JSON.stringify({t:Date.now(),...o})+'\n');
const {Keypair}=require('@solana/web3.js');const pub=f=>Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync(f)))).publicKey.toBase58();
const t0=Date.now();const rnd=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
function dep(){const i=st.deposited+1;const o=execFileSync('node',['small-pool.mjs','deposit',`v6/D${i}.json`,`v6/note${i}.json`],{encoding:'utf8',env:process.env}).trim().split(/\s+/);
 st.deposited=i;st.notes[i]={dstep:st.step,release:st.step+rnd(cfg.delay_steps_min,cfg.delay_steps_max)};log({ev:'deposit',i,sig:o[o.length-1]});save()}
function wd(i){const r=rnd(0,cfg.relayers-1);let out;try{out=execFileSync('node',['small-pool.mjs','withdraw',`v6/note${i}.json`,pub(`v6/S${i}.json`),`v3/REL${r+1}.json`,'1000000'],{encoding:'utf8',env:{...process.env,WD_PROFILE:cfg.profile,WD_RELAYER_IDX:String(r)}}).trim().split(/\s+/)}catch(e){log({ev:'wdfail',i,err:String(e.message).slice(0,200)});st.done[i]='fail';save();return}
 st.done[i]='ok';log({ev:'withdraw',i,rel:'REL'+(r+1),sig:out[out.length-1]});save()}
while(Date.now()-t0<60000){
 if(st.deposited<cfg.warmup_deposits){dep();continue}
 if(st.step<cfg.total_deposits-cfg.warmup_deposits+1&&st.step<=st.deposited){ /* one step = deposit then due withdraws */ }
 const due=Object.keys(st.notes).filter(i=>!st.done[i]&&st.notes[i].release<=st.step).sort((a,b)=>st.notes[a].release-st.notes[b].release);
 if(st.pendingDeposit===undefined)st.pendingDeposit=true;
 if(st.step>=cfg.total_deposits-cfg.warmup_deposits+10){console.log('DONE');break}
 if(st.pendingDeposit&&st.deposited<cfg.total_deposits){dep();st.pendingDeposit=false;save();continue}
 if(due.length){wd(due[0]);continue}
 st.step++;st.pendingDeposit=true;save()
}
console.log(JSON.stringify({step:st.step,dep:st.deposited,wd:Object.values(st.done).filter(x=>x=='ok').length,fail:Object.values(st.done).filter(x=>x=='fail').length}));
