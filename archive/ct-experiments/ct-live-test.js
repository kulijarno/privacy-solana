// Live devnet test: treasury -> 3 recipient wallets (confidential), then ANALYST tracing from public data only.
const fs=require('fs'),path=require('path');
const ct=require('./ct-stack.js');
const RPC='https://api.devnet.solana.com';
const PAYER='/downloads/privacy-solana-work/devnet-wallet.json';
const KEYS='/downloads/privacy-solana-work/ct-keys'; fs.mkdirSync(KEYS,{recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const {kit}=ct.libs();
  const t0=Date.now();
  const S=await ct.setupTreasury({rpcUrl:RPC,payerPath:PAYER,keysDir:KEYS,fundAmountRaw:100000});
  console.log('treasury/mint:',JSON.stringify({already:S.already,mint:S.mint}));
  const mint=S.mint;
  const plan=[{name:'R1',amt:12345n},{name:'R2',amt:777n},{name:'R3',amt:5000n}];
  const rec=[];
  for(const p of plan){
    const kp=await kit.generateKeyPairSigner({extractable:true}).catch(()=>null);
    // need raw secret: build via node crypto ed25519 instead
    const {generateKeyPairSync}=require('crypto');
    const {privateKey,publicKey}=generateKeyPairSync('ed25519');
    const priv=privateKey.export({format:'der',type:'pkcs8'}).slice(-32);
    const pub=publicKey.export({format:'der',type:'spki'}).slice(-32);
    const secret=[...priv,...pub];
    const c=await ct.configureAccount({rpcUrl:RPC,payerPath:PAYER,keysDir:KEYS,ownerSecret:secret});
    rec.push({...p,...c});
    console.log('configured',p.name,c.owner);
  }
  const out=[];
  for(const r of rec){
    await sleep(8000+Math.floor(Math.random()*6000)); // jitter delay
    const t=Date.now();
    const res=await ct.send({rpcUrl:RPC,payerPath:PAYER,keysDir:KEYS,toOwner:r.owner,amountRaw:r.amt});
    out.push({name:r.name,owner:r.owner,ata:r.ata,amt:r.amt.toString(),sigs:res.sigs.map(s=>s.signature),sentAt:new Date(t).toISOString(),sec:((Date.now()-t)/1000)|0});
    console.log('sent',r.name,r.amt.toString(),res.sigs.length,'tx');
  }
  // recipient-side decryption (receipt)
  for(const r of rec){
    const toApply=await ct.libs();
    const {t22,conf,zk}=ct.libs();
    const rpc=kit.createSolanaRpc(RPC);
    const tok=await t22.fetchToken(rpc,r.ata);
    const elg=zk.ElGamalSecretKey.fromBytes(new Uint8Array(Buffer.from(r.elgamalSecret,'hex')));
    const aes=zk.AeKey.fromBytes(new Uint8Array(Buffer.from(r.aes,'hex')));
    const b=conf.decryptConfidentialTransferBalance({tokenAccount:tok.data,elgamalSecretKey:elg,aesKey:aes});
    const o=out.find(x=>x.name===r.name); o.recipientSees=(b.pendingBalance+b.availableBalance).toString();
    console.log('receipt',r.name,'expected',r.amt.toString(),'decrypted(pending+avail)',o.recipientSees);
  }
  fs.writeFileSync('/downloads/privacy-solana-work/ct-live-result.json',JSON.stringify({mint,out},(k,v)=>typeof v==='bigint'?v.toString():v,2));
  console.log('DONE total',((Date.now()-t0)/1000)|0,'s');
})().catch(e=>{console.error('FAIL',e&&e.message,e&&e.context&&JSON.stringify(e.context).slice(0,300));process.exit(1)});
