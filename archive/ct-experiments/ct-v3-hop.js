// v3 CT hop: stealth recipient (funded by REAL withdraw from the 0.01 SOL pool) self-configures, treasury sends confidential amount.
const fs=require('fs');const ct=require('./ct-stack.js');const W='/downloads/privacy-solana-work';const RPC='https://api.devnet.solana.com';
(async()=>{
  const names=process.argv.slice(2);const out=[];
  for(const n of names){
    const sk=JSON.parse(fs.readFileSync(W+'/v3/'+n+'.json'));
    const c=await ct.configureAccount({rpcUrl:RPC,payerPath:W+'/v3/'+n+'.json',keysDir:W+'/ct-keys',ownerSecret:sk});
    fs.writeFileSync(W+'/ct-keys/v3-'+n+'-ct.json',JSON.stringify(c,null,1),{mode:0o600});
    await new Promise(r=>setTimeout(r,6000+Math.random()*6000));
    const amt=BigInt(Math.floor(500+Math.random()*9000));
    const r=await ct.send({rpcUrl:RPC,payerPath:W+'/devnet-wallet.json',keysDir:W+'/ct-keys',toOwner:c.owner,amountRaw:amt});
    const {kit}=ct.libs();const {t22,conf,zk}=ct.libs();
    const tok=await t22.fetchToken(kit.createSolanaRpc(RPC),c.ata);
    const b=conf.decryptConfidentialTransferBalance({tokenAccount:tok.data,elgamalSecretKey:zk.ElGamalSecretKey.fromBytes(new Uint8Array(Buffer.from(c.elgamalSecret,'hex'))),aesKey:zk.AeKey.fromBytes(new Uint8Array(Buffer.from(c.aes,'hex')))});
    out.push({name:n,owner:c.owner,ata:c.ata,sent:amt.toString(),recipientSees:(b.pendingBalance+b.availableBalance).toString(),sig:r.sigs[r.sigs.length-1].signature});
    console.log(JSON.stringify(out[out.length-1]));
  }
  fs.writeFileSync(W+'/ct-v3-result.json',JSON.stringify(out,null,2));
})().catch(e=>{console.error('FAIL',e&&e.message,e&&e.cause&&e.cause.message);process.exit(1)});
