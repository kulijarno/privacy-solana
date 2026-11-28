// Recipient-side decrypt of a burn+mint (10.00). Throwaway wallet funded directly (NOT stealth, test only); keys persisted in sandbox ct-keys/ (0600).
const fs=require('fs');const ct=require('./ct-stack.js');const W='/downloads/privacy-solana-work';const RPC='https://api.devnet.solana.com';
const {generateKeyPairSync}=require('crypto');
(async()=>{
 const {kit,t22,conf,zk,sys}=ct.libs();
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const secret=[...privateKey.export({format:'der',type:'pkcs8'}).slice(-32),...publicKey.export({format:'der',type:'spki'}).slice(-32)];
 fs.writeFileSync(W+'/ct-keys/R4.json',JSON.stringify(secret),{mode:0o600});
 const owner=await kit.createKeyPairSignerFromBytes(new Uint8Array(secret));
 // fund 0.05 SOL from treasury via web3.js-free kit transfer
 const rpc=kit.createSolanaRpc(RPC),sub=kit.createSolanaRpcSubscriptions(RPC.replace('https','wss'));
 const tre=await kit.createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(fs.readFileSync(W+'/devnet-wallet.json'))));
 const {value:bh}=await rpc.getLatestBlockhash().send();
 const msg=kit.pipe(kit.createTransactionMessage({version:0}),m=>kit.setTransactionMessageFeePayerSigner(tre,m),m=>kit.setTransactionMessageLifetimeUsingBlockhash(bh,m),m=>kit.appendTransactionMessageInstruction(sys.getTransferSolInstruction({source:tre,destination:owner.address,amount:kit.lamports(50_000_000n)}),m));
 const signed=await kit.signTransactionMessageWithSigners(msg);await kit.sendAndConfirmTransactionFactory({rpc,rpcSubscriptions:sub})(signed,{commitment:'confirmed'});
 const c=await ct.configureAccount({rpcUrl:RPC,payerPath:W+'/ct-keys/R4.json',keysDir:W+'/ct-keys',ownerSecret:secret});
 fs.writeFileSync(W+'/ct-keys/R4-ct.json',JSON.stringify(c,null,1),{mode:0o600});
 const res=await ct.burnMint({rpcUrl:RPC,payerPath:W+'/devnet-wallet.json',keysDir:W+'/ct-keys',toOwner:c.owner,amountRaw:1000n});
 const tok=await t22.fetchToken(rpc,c.ata);
 const b=conf.decryptConfidentialTransferBalance({tokenAccount:tok.data,elgamalSecretKey:zk.ElGamalSecretKey.fromBytes(new Uint8Array(Buffer.from(c.elgamalSecret,'hex'))),aesKey:zk.AeKey.fromBytes(new Uint8Array(Buffer.from(c.aes,'hex')))});
 console.log('owner',c.owner,'mint sigs',res.sigs.length,'recipient decrypts raw',(b.pendingBalance+b.availableBalance).toString(),'(expect 1000 = 10.00)');
 console.log('first burn',res.sigs[0].signature,'first mint',res.sigs.find(s=>/mint/.test(s.label)).signature);
})().catch(e=>{console.error('FAIL',e&&e.message,e&&e.cause&&e.cause.message);process.exit(1)});
