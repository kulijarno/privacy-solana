import {Connection,Keypair,PublicKey,Transaction,TransactionInstruction,SystemProgram,ComputeBudgetProgram} from '@solana/web3.js';
import {buildPoseidon} from 'circomlibjs';
import {createHash} from 'crypto';import {keccak_256} from '@noble/hashes/sha3';
import fs from 'fs';import {execFileSync} from 'child_process';
export const PID=new PublicKey('6dkhSc98ubQ3L4qeFsbY3jYrxZk82ZBsYHj4ZRezQi17');
export const FEE=3000000n, DEPTH=16, MEMO_LEN=160;
const P=await buildPoseidon();const F=P.F;
export const H=(...a)=>BigInt(F.toString(P(a.map(x=>BigInt(x)))));
export const P_FR=21888242871839275222246405745257275088548364400416034343698204186575808495617n;
export const [POOL]=PublicKey.findProgramAddressSync([Buffer.from('pool')],PID);
export const le=(x)=>{const b=Buffer.alloc(32);let v=BigInt(x);for(let i=0;i<32;i++){b[i]=Number(v&255n);v>>=8n}return b};
export const unle=(b)=>{let v=0n;for(let i=31;i>=0;i--)v=(v<<8n)|BigInt(b[i]);return v};
export const rhash=(pk)=>{const h=Buffer.from(keccak_256(pk.toBytes()));return unle(h)%P_FR};
export const rnd=()=>{const b=crypto.getRandomValues(new Uint8Array(31));return unle(Buffer.concat([Buffer.from(b),Buffer.alloc(1)]))};
export const zeros=[0n];for(let i=1;i<DEPTH;i++)zeros.push(H(zeros[i-1],zeros[i-1]));
export class Tree{constructor(){this.leaves=[]}
 add(c){this.leaves.push(c);return this.leaves.length-1}
 layers(){let L=[this.leaves.slice()];for(let l=0;l<DEPTH;l++){const cur=L[l],nx=[];for(let i=0;i<Math.max(1,Math.ceil(cur.length/2));i++){nx.push(H(i*2<cur.length?cur[i*2]:zeros[l],i*2+1<cur.length?cur[i*2+1]:zeros[l]))}L.push(nx)}return L}
 root(){return this.layers()[DEPTH][0]}
 path(idx){const L=this.layers();const pe=[],pi=[];let i=idx;for(let l=0;l<DEPTH;l++){const sib=i^1;pe.push(sib<L[l].length?L[l][sib]:zeros[l]);pi.push(i&1);i>>=1}return{pe,pi}}}
export const keygen=()=>{const sk=rnd();return{sk,pk:H(sk,0)}};
// v2 note: {amt, pk, blind}; spending also needs sk (held by the owner only)
export const note=(amt,pk)=>({amt:BigInt(amt),pk:BigInt(pk),blind:rnd()});
export const commit=(n)=>H(n.amt,n.pk,n.blind);
export function prove({tree,ins,outs,pubIn,pubOut,rh}){
 // ins: [{note,idx}|null] x2 ; outs: [note,note]
 const dummy=()=>({note:{amt:0n,pk:0n,blind:rnd()},sk:rnd(),idx:0,dummy:true});
 const I=[0,1].map(k=>ins[k]||dummy());
 const nfs=I.map(x=>H(x.sk,x.note.blind,x.idx));
 const ocs=outs.map(commit);
 const paths=I.map(x=>x.dummy?{pe:Array(DEPTH).fill(0n),pi:Array(DEPTH).fill(0)}:tree.path(x.idx));
 const root=I.some(x=>!x.dummy)?tree.root():tree.root();
 const arr=(a)=>'['+a.map(x=>`"${x}"`).join(', ')+']';
 const arrb=(a)=>'['+a.map(x=>x?'true':'false').join(', ')+']';
 const toml=[`root="${root}"`,`nf0="${nfs[0]}"`,`nf1="${nfs[1]}"`,`out_c0="${ocs[0]}"`,`out_c1="${ocs[1]}"`,`public_in="${pubIn}"`,`public_out="${pubOut}"`,`fee="${FEE}"`,`recipient_hash="${rh}"`,
  `in_amt=${arr(I.map(x=>x.note.amt))}`,`in_sk=${arr(I.map(x=>x.sk))}`,`in_blind=${arr(I.map(x=>x.note.blind))}`,
  `in_pe=[${paths.map(p=>arr(p.pe)).join(', ')}]`,`in_pi=[${paths.map(p=>arrb(p.pi)).join(', ')}]`,
  `out_amt=${arr(outs.map(o=>o.amt))}`,`out_pk=${arr(outs.map(o=>o.pk))}`,`out_blind=${arr(outs.map(o=>o.blind))}`].join('\n');
 const wd=fs.mkdtempSync('/tmp/gil-');fs.cpSync('/tmp/ps/circuits/giling2',wd,{recursive:true,filter:s=>!s.endsWith('.toml')||s.endsWith('Nargo.toml')});
 fs.writeFileSync(wd+'/Prover.toml',toml);
 const T=process.env.HOME+'/tools';const t0=Date.now();
 execFileSync(T+'/nargo',['execute'],{cwd:wd,stdio:'pipe'});
 if(process.env.EXEC_ONLY){fs.rmSync(wd,{recursive:true});return{root,nfs,ocs,ms:Date.now()-t0}}
 execFileSync(T+'/sunspot-bin',['prove','target/giling2.json','target/giling2.gz','target/giling2.ccs','target/giling2.pk'],{cwd:wd,stdio:'pipe'});
 const proof=fs.readFileSync(wd+'/target/giling2.proof');fs.rmSync(wd,{recursive:true});
 return{root,nfs,ocs,proof,ms:Date.now()-t0};}
export function ix({root,nfs,ocs,pubIn,pubOut,rh,proof,memo,recipient,relayer}){
 const disc=createHash('sha256').update('global:transact').digest().subarray(0,8);
 const u64=(v)=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(v));return b};
 const vec=(b)=>Buffer.concat([(()=>{const l=Buffer.alloc(4);l.writeUInt32LE(b.length);return l})(),b]);
 const data=Buffer.concat([disc,le(root),le(nfs[0]),le(nfs[1]),le(ocs[0]),le(ocs[1]),u64(pubIn),u64(pubOut),le(rh),vec(proof),vec(memo)]);
 const nfp=(n)=>PublicKey.findProgramAddressSync([Buffer.from('nf'),le(n)],PID)[0];
 return new TransactionInstruction({programId:PID,data,keys:[{pubkey:POOL,isSigner:false,isWritable:true},{pubkey:nfp(nfs[0]),isSigner:false,isWritable:true},{pubkey:nfp(nfs[1]),isSigner:false,isWritable:true},{pubkey:recipient,isSigner:false,isWritable:true},{pubkey:relayer,isSigner:true,isWritable:true},{pubkey:SystemProgram.programId,isSigner:false,isWritable:false}]});}
export async function syncTree(conn){
 const CF='/tmp/giling-evcache.json';let cache={};try{cache=JSON.parse(fs.readFileSync(CF))}catch(e){}
 const sl=ms=>new Promise(r=>setTimeout(r,ms));
 const sigs=[];let before;
 for(;;){let page;for(let a=0;a<30;a++){try{page=await conn.getSignaturesForAddress(POOL,{before,limit:1000});break}catch(e){await sl(2000)}}
  if(!page.length)break;sigs.push(...page);before=page[page.length-1].signature;if(page.length<1000)break}
 const evs=[];
 for(const s of sigs){if(s.err)continue;
  if(!cache[s.signature]){let t;for(let a=0;a<40;a++){try{t=await conn.getTransaction(s.signature,{maxSupportedTransactionVersion:0});if(t)break}catch(e){}await sl(1500)}
   if(!t)throw new Error('getTransaction failed '+s.signature);
   let ev=null;for(const l of t.meta.logMessages||[]){if(!l.startsWith('Program data: '))continue;const b=Buffer.from(l.slice(14),'base64');
    const d=createHash('sha256').update('event:TransactEvent').digest().subarray(0,8);if(!b.subarray(0,8).equals(d))continue;
    ev={oc0:unle(b.subarray(72,104)).toString(),oc1:unle(b.subarray(104,136)).toString(),idx:Number(b.readBigUInt64LE(136))}}
   cache[s.signature]=ev;fs.writeFileSync(CF,JSON.stringify(cache));await sl(200)}
  if(cache[s.signature])evs.push({sig:s.signature,...cache[s.signature]})}
 evs.sort((a,b)=>a.idx-b.idx);const tree=new Tree();for(const e of evs){tree.leaves[e.idx]=BigInt(e.oc0);tree.leaves[e.idx+1]=BigInt(e.oc1)}
 return{tree,evs}}
