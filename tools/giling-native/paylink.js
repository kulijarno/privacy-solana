(function(){
const $=id=>document.getElementById(id);
const p=new URLSearchParams(location.search);
if(p.get('code'))try{sessionStorage.setItem('gp_demo_code',p.get('code'))}catch(e){}
const pay=(p.get('pay')||'').trim();let amt=parseFloat(p.get('amt'));
if(!pay)return;
const okCode=/^gp1\.[0-9a-f]{1,64}\.[0-9a-f]{64}$/.test(pay)||/^[a-z0-9]{8}$/.test(pay);
function go(){const rec=$('psRecipient'),am=$('psAmount'),ts=$('tabSend'),sp=$('sendPanel');if(!rec||!am||!sp||!$('spMain'))return false;
 if(!okCode){const b=document.createElement('div');b.style.cssText='margin:8px 0;padding:8px 10px;border-left:3px solid #eb5757;font-size:13px';b.textContent='This payment link is not valid. Nothing was filled in.';$('spMain').prepend(b);return true}
 if(ts)ts.click();
 rec.value=pay;rec.dispatchEvent(new Event('input',{bubbles:true}));
 if(amt>0&&amt<=1000){am.value=String(amt);am.dispatchEvent(new Event('input',{bubbles:true}))}else{amt=0;am.value='';am.dispatchEvent(new Event('input',{bubbles:true}))}
 const b=document.createElement('div');b.id='plBanner';b.style.cssText='margin:8px 0;padding:8px 10px;border-left:3px solid #6fcf97;background:#0a140d;font-size:13px;line-height:1.5';
 b.textContent='Payment request'+(amt?': '+amt+' SOL':'')+' to a Private address. Check it, then press Send. Nothing is sent until you do.';
 $('spMain').prepend(b);return true}
let n=0;const t=setInterval(()=>{if(go()||++n>60)clearInterval(t)},250);
})();
