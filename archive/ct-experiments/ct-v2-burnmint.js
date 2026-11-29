const fs=require('fs');const ct=require('./ct-stack.js');const W='/downloads/privacy-solana-work';const RPC='https://api.devnet.solana.com';
(async()=>{
  const R=JSON.parse(fs.readFileSync(W+'/ct-v2-result.json','utf8'));
  const c=JSON.parse(fs.readFileSync(W+'/ct-v2-result.json','utf8'));
  const res=await ct.burnMint({rpcUrl:RPC,payerPath:W+'/devnet-wallet.json',keysDir:W+'/ct-keys',toOwner:R.owner,amountRaw:1000n});
  console.log(JSON.stringify(res.sigs));
  fs.writeFileSync(W+'/ct-v2-burnmint-result.json',JSON.stringify(res,null,2));
})().catch(e=>{console.error('FAIL',e&&e.message,e&&e.cause&&e.cause.message);process.exit(1)});
