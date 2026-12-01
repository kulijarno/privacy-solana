(function(){
const $=id=>document.getElementById(id);const sp=$('sendPanel');if(!sp||!$('psRecipient')||!$('btnPrivateSend'))return;
const css=`
#spLine{margin:12px 0;padding:10px 12px;border-left:3px solid #eb5757;background:#140a0a;font-size:14px;line-height:1.5}
#spLine.med{border-color:#f2c94c;background:#14120a}#spLine.high{border-color:#6fcf97;background:#0a140d}#spLine.wait{border-color:#555;background:#0c0c0c}
#spLine b{letter-spacing:.04em}#spFee{font-size:12px;color:#9a9a9a;margin-top:4px}
#spMain input{width:100%;box-sizing:border-box}#spMain .sp-amt{display:flex;gap:8px;align-items:center;margin-top:10px}#spMain .sp-amt input{max-width:160px}
#spMain button{width:100%;margin-top:12px;font-size:16px}
#spDetailsLink{display:inline-block;margin-top:14px;font-size:12px;color:#9a9a9a;text-decoration:underline;cursor:pointer}
#spDetails{display:none;margin-top:10px;border-top:1px solid #222;padding-top:10px}
`;
const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
const h2=sp.querySelector('h2');h2.textContent='Send';
const main=document.createElement('div');main.id='spMain';
const rec=$('psRecipient'),amt=$('psAmount'),btn=$('btnPrivateSend');
rec.placeholder='Recipient address';
const lab1=document.createElement('div');lab1.className='gpx-lbl';lab1.textContent='To';lab1.style.margin='6px 0';
const amtRow=document.createElement('div');amtRow.className='sp-amt';const sol=document.createElement('span');sol.textContent='SOL';
const lab2=document.createElement('div');lab2.className='gpx-lbl';lab2.textContent='Amount';lab2.style.cssText='margin:12px 0 6px';
const line=document.createElement('div');line.id='spLine';line.className='wait';line.innerHTML='<div style="display:flex;gap:10px;align-items:center"><span style="display:flex;flex-direction:column;gap:4px"><i class="sp-l" style="width:12px;height:12px;border-radius:50%;background:#2a2a2a;display:block"></i><i class="sp-l" style="width:12px;height:12px;border-radius:50%;background:#2a2a2a;display:block"></i><i class="sp-l" style="width:12px;height:12px;border-radius:50%;background:#2a2a2a;display:block"></i></span><b id="spTxt" style="font-size:16px">checking...</b></div><div id="spFee"></div>';
const link=document.createElement('a');link.id='spDetailsLink';link.textContent='Details';link.setAttribute('role','button');link.tabIndex=0;
const det=document.createElement('div');det.id='spDetails';
// collect the keepers first, then move everything else into Details
const keep=new Set([h2,$('psResult'),$('gpStatus')].filter(Boolean));
const kids=[...sp.children];
amtRow.append(amt,sol);main.append(lab1,rec,lab2,amtRow,btn);btn.textContent='Send';
const status=[$('gpStatus'),$('psResult')].filter(Boolean);
for(const k of kids){if(keep.has(k)||main.contains(k)||k===main)continue;if(k===link||k===det)continue;det.appendChild(k)}
// rec/amt/btn were inside moved containers: main.append already re-parented them
sp.append(main,line);status.forEach(e=>sp.appendChild(e));sp.append(link,det);
const toggle=()=>{const o=det.style.display==='block';det.style.display=o?'none':'block';link.textContent=o?'Details':'Hide details'};
link.onclick=toggle;link.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle()}};
// ---- one plain privacy line from the live count ----
function paintLine(){const d=window.__poolCur,stale=!d||Date.now()-(window.__poolAt||0)>8000;const lights=line.querySelectorAll('.sp-l');
 let lvl=-1,txt='checking...',cls='wait';
 if(d&&!stale){const B=d.guess.B;if(B<3){lvl=0;cls='';txt='Privasi lemah: peluang tebak di atas 30%'}else if(B<9){lvl=1;cls='med';txt='Privasi sedang: peluang tebak sekitar 10-30%'}else{lvl=2;cls='high';txt='Privasi kuat: peluang tebak maks 10%, berdasarkan '+B+' pengguna independen'}}
 else if(d){txt='Privasi: memperbarui...'}
 line.className=cls;lights.forEach((l,k)=>{const on=lvl===k;l.style.background=on?['#eb5757','#f2c94c','#6fcf97'][lvl]:'#2a2a2a';l.style.boxShadow=on?'0 0 8px '+['#eb5757','#f2c94c','#6fcf97'][lvl]:'none'});
 $('spTxt').textContent=txt;line.title='Merah = sedikit pengguna independen, privasi lemah. Kuning = sedang. Hijau = peluang tebak maks 10% (9 pengguna independen atau lebih dalam 1 jam terakhir), kuning = 10-30%, merah = di atas 30%. Ini perkiraan terukur dari pengguna yang aktif di pool satu jam terakhir, bukan jaminan. Devnet, belum diaudit. Angka ada di Details.';
 const m=(($('psPreview')||{}).innerText||'').match(/Fees? (?:about )?([0-9.]+) SOL/i),tm=(($('psPreview')||{}).innerText||'').match(/(?:about|within|over|up to) (\d+(?:\.\d+)?) ?(min|h|hours?|days?)/i);
 $('spFee').textContent=(m?'Fee about '+m[1]+' SOL. ':'')+(tm?'Takes about '+tm[1]+' '+tm[2]+'.':'')}
const cfx=$('cf');if(cfx&&cfx.parentElement){const lb=cfx.parentElement;line.after(lb);[...lb.childNodes].forEach(n=>{if(n.nodeType===3)n.textContent=' I understand privacy is weak right now and still want to send.'});lb.style.margin='8px 0'}
setInterval(paintLine,1000);setTimeout(paintLine,300);
// ---- auto-add funds from the connected wallet, then send ----
let busy=false;
window.addEventListener('click',async function(e){if(busy||!(e.target===btn||btn.contains(e.target)))return;const pv=(($('psPreview')||{}).innerText||'');let m=pv.match(/You pay about ([0-9.]+) SOL/i);const m2=pv.match(/From your pool balance: ([0-9.]+) SOL plus a ([0-9.]+) SOL fee/i);if(!m&&m2)m=[0,(+m2[1]+ +m2[2]).toFixed(4)];const bm=(($('gpBal')||{}).textContent||'').match(/([0-9.]+) SOL/);
 if(!m||!bm)return;const need=+m[1],bal=+bm[1];if(bal+1e-6>=need)return;
 e.stopImmediatePropagation();e.preventDefault();busy=true;
 try{const add=Math.max(0.01,Math.ceil((need+0.004)*1000)/1000);$('gpAddAmt').value=add;$('gpAdd').click();
  const t0=Date.now();while(Date.now()-t0<150000){await new Promise(r=>setTimeout(r,1500));const b2=+((($('gpBal')||{}).textContent||'').match(/([0-9.]+) SOL/)||[0,0])[1];if(b2+1e-6>=need)break}
  const b3=+((($('gpBal')||{}).textContent||'').match(/([0-9.]+) SOL/)||[0,0])[1];busy=false;if(b3+1e-6>=need)btn.click()}finally{busy=false}},true);

// ---- in-pool path: recipient type drives one plain line under the light ----
const tip=document.createElement('div');tip.id='spTip';tip.style.cssText='font-size:12px;color:#bdbdbd;line-height:1.5;margin:-4px 0 10px';line.after(tip);
const isPriv=v=>/^gp1\.[0-9a-f]{1,64}\.[0-9a-f]{64}$/.test(v)||/^[a-z0-9]{8}$/.test(v);
function paintTip(){const v=rec.value.trim();const a=+amt.value||0;
 if(isPriv(v)){tip.textContent='Dibayar di dalam pool: tidak ada keluaran publik, jumlah dan penerima tidak terlihat di chain. Pengirim dan setoran awal tetap publik.';return}
 const pv=(($('psPreview')||{}).innerText||'');const red=/Guess probability (?:is )?(\d+(?:\.\d+)?)%/.exec(pv);
 if(v&&red&&+red[1]>10)tip.textContent='Untuk jumlah besar: minta penerima membuat Private address (tab Receive). Pembayaran ke alamat itu tetap di dalam pool, tanpa keluaran publik.';else tip.textContent=''}
setInterval(paintTip,1000);
window.__simple={paintLine};
})();
