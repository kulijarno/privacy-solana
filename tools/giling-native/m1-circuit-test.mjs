process.env.EXEC_ONLY='1';
import * as L from './giling2-lib.mjs';
const tree=new L.Tree();const A=L.keygen(),B=L.keygen();
const n0=L.note(100000000,A.pk);
let r=L.prove({tree,ins:[],outs:[n0,L.note(0,A.pk)],pubIn:100000000n+L.FEE,pubOut:0n,rh:1n});console.log('deposit ok',r.ms);
tree.add(L.commit(n0));tree.add(L.commit(L.note(0,A.pk)));
// A pays B 60M, change to A
const toB=L.note(60000000,B.pk),chg=L.note(100000000-60000000-Number(L.FEE),A.pk);
r=L.prove({tree,ins:[{note:n0,sk:A.sk,idx:0}],outs:[toB,chg],pubIn:0n,pubOut:0n,rh:1n});console.log('A->B transfer ok');
tree.add(L.commit(toB));tree.add(L.commit(chg));
// B spends out of pool
r=L.prove({tree,ins:[{note:toB,sk:B.sk,idx:2}],outs:[L.note(0,B.pk),L.note(0,B.pk)],pubIn:0n,pubOut:60000000n-L.FEE,rh:1n});console.log('B withdraw ok');
// sender A cannot spend B's note (wrong sk) -> must fail
try{L.prove({tree,ins:[{note:toB,sk:A.sk,idx:2}],outs:[L.note(0,A.pk),L.note(0,A.pk)],pubIn:0n,pubOut:60000000n-L.FEE,rh:1n});console.log('FAIL: sender spent recipient note')}catch(e){console.log('sender spend rejected (good)')}
// nullifier unlinkable to sender's knowledge: sender knows (amt,pk_B,blind) but not sk_B
const nfB=L.H(B.sk,toB.blind,2);const guess=L.H(A.sk,toB.blind,2);console.log('nf depends on sk:',nfB!==guess);
