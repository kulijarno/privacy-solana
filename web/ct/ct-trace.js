// ANALYST VIEW: only public chain data (RPC getTransaction/getAccountInfo). No keys, no result file secrets except tx sigs.
const fs=require('fs');
const R=JSON.parse(fs.readFileSync('/downloads/privacy-solana-work/ct-live-result.json','utf8'));
const RPC='https://api.devnet.solana.com';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function rpc(method,params){for(let i=0;i<6;i++){const r=await fetch(RPC,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});if(r.status===429){await sleep(2000*(i+1));continue}const j=await r.json();return j.result}}
(async()=>{
  const rows=[];
  for(const s of R.out){
    // the analyst only knows the sig list of the mint's transactions; pick the transfer tx = one touching dest ATA
    let main=null;
    for(const sig of s.sigs){
      await sleep(700);
      const tx=await rpc('getTransaction',[sig,{encoding:'jsonParsed',maxSupportedTransactionVersion:0}]);
      if(!tx) continue;
      const keys=tx.transaction.message.accountKeys.map(k=>k.pubkey);
      if(keys.includes(s.ata)&&tx.transaction.message.instructions.some(i=>i.programId&&i.programId.startsWith('Tokenz'))) main={tx,keys,sig};
    }
    const keys=main.keys;
    const info=await rpc('getAccountInfo',[s.ata,{encoding:'jsonParsed'}]);
    const owner=info.value.data.parsed.info.owner;
    const payer=keys[0];
    rows.push({recipientLabel:s.name,feePayer:payer,destAta:s.ata,destOwner:owner,blockTime:new Date(main.tx.blockTime*1000).toISOString(),amountVisible:JSON.stringify(main.tx).includes('"uiAmount":'+(Number(s.amt)/100))||false,sig:main.sig});
  }
  const treasuryFeePayer=rows[0].feePayer;
  const linked=rows.filter(r=>r.feePayer===treasuryFeePayer&&r.destOwner).length;
  console.log(JSON.stringify(rows,null,1));
  console.log('ANALYST: sender(fee payer/treasury) visible in',linked+'/'+rows.length,'sends; receiver owner address visible in',rows.filter(r=>r.destOwner).length+'/'+rows.length,'; amount visible in',rows.filter(r=>r.amountVisible).length+'/'+rows.length);
  fs.writeFileSync('/downloads/privacy-solana-work/ct-trace-result.json',JSON.stringify(rows,null,2));
})();
