import {Keypair,Connection,PublicKey} from '@solana/web3.js';import fs from 'fs';
const B='http://127.0.0.1:3778',CK='demo=REDACTED-DEMO-CODE',conn=new Connection('https://api.devnet.solana.com','confirmed');const sl=ms=>new Promise(r=>setTimeout(r,ms));
const api=async(p,b)=>(await fetch(B+p,b?{method:'POST',headers:{'content-type':'application/json',cookie:CK},body:JSON.stringify(b)}:{headers:{cookie:CK}})).json();
const SF='/downloads/giling/v2plain-state.json';let st={};try{st=JSON.parse(fs.readFileSync(SF))}catch(e){}
if(!st.sid){st={sid:'tstb'+Date.now().toString(36).slice(-4)+'zz',dest:Keypair.generate().publicKey.toBase58()};
 const q=await api('/api/quote?sol=0.035&wait=0.25');st.quote=q;console.log('quote',q.line);
 const r=await api('/api/pay',{sid:st.sid,sol:0.035,recipient:st.dest,wait:0.25,confirm_p:q.P});console.log('pay',JSON.stringify(r).slice(0,150));st.r=r;fs.writeFileSync(SF,JSON.stringify(st))}
for(let i=0;i<200;i++){const s=(await api('/api/state?sid='+st.sid)).pay;console.log(new Date().toISOString().slice(11,19),s&&s.status,s&&s.done_parts+'/'+s&&s.parts);if(s&&(s.status==='done'||s.failed)){st.final=s;break}await sl(15000)}
st.dest_balance=await conn.getBalance(new PublicKey(st.dest));st.expected=st.quote.recipient_gets_sol*1e9;console.log('dest',st.dest_balance,'quote net',st.expected);fs.writeFileSync(SF,JSON.stringify(st));
