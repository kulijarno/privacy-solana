// v2 live: stealth one-time recipient funded by a REAL pool withdraw (anonymous source, relayer2 fee payer),
// recipient self-configures its own CT account (self-paid), treasury sends confidential amount. DEVNET only.
const fs=require('fs');const ct=require('./ct-stack.js');
const RPC='https://api.devnet.solana.com';const W='/downloads/privacy-solana-work';
const TRE=W+'/devnet-wallet.json',KEYS=W+'/ct-keys',S1=W+'/v2-keys/S1.json';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const secret=JSON.parse(fs.readFileSync(S1,'utf8'));
  const c=await ct.configureAccount({rpcUrl:RPC,payerPath:S1,keysDir:KEYS,ownerSecret:secret});
  console.log('configured (self-paid)',c.owner,c.ata);
  await sleep(10000);
  const t=Date.now();
  const res=await ct.send({rpcUrl:RPC,payerPath:TRE,keysDir:KEYS,toOwner:c.owner,amountRaw:4200n});
  console.log('sent 42.00',res.sigs.map(s=>s.signature));
  const {kit}=ct.libs();const {t22,conf,zk}=ct.libs();
  const tok=await t22.fetchToken(kit.createSolanaRpc(RPC),c.ata);
  const b=conf.decryptConfidentialTransferBalance({tokenAccount:tok.data,elgamalSecretKey:zk.ElGamalSecretKey.fromBytes(new Uint8Array(Buffer.from(c.elgamalSecret,'hex'))),aesKey:zk.AeKey.fromBytes(new Uint8Array(Buffer.from(c.aes,'hex')))});
  const out={owner:c.owner,ata:c.ata,sigs:res.sigs.map(s=>s.signature),sentAt:new Date(t).toISOString(),recipientSees:(b.pendingBalance+b.availableBalance).toString()};
  console.log('receipt raw units',out.recipientSees);
  fs.writeFileSync(W+'/ct-v2-result.json',JSON.stringify(out,null,2));
})().catch(e=>{console.error('FAIL',e&&e.message, e&&e.cause&&e.cause.message, JSON.stringify(e.context||{}).slice(0,300), e.transactionPlanResult&&JSON.stringify(e.transactionPlanResult,(k,v)=>typeof v==='bigint'?String(v):v).slice(0,800));process.exit(1)});
