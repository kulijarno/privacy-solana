import {Connection} from '@solana/web3.js';import fs from 'fs';import * as L from './giling-lib.mjs';
const conn=new Connection('https://api.devnet.solana.com',{commitment:'confirmed'});
const {tree}=await L.syncTree(conn);const S=JSON.parse(fs.readFileSync('giling-web-state.json'));
const out=[];for(const [sid,v] of Object.entries(S.sess))for(const n of v.notes){if(n.amt==='0'||n.amt==0)continue;const c=L.commit({amt:BigInt(n.amt),secret:BigInt(n.secret),nul:BigInt(n.nul)});const f=tree.leaves.findIndex(l=>l===c);if(f!==n.idx)out.push([sid,n.id,n.idx,f]);if(process.env.FIX&&f>=0)n.idx=f}
console.log('mismatch',JSON.stringify(out));
if(process.env.FIX){const j=S.jobs.find(x=>x.sid==='walletsim01');for(const st of j.steps){delete st.tries;delete st.err;delete st.pend}j.status='queued';fs.writeFileSync('giling-web-state.json',JSON.stringify(S));console.log('fixed')}
