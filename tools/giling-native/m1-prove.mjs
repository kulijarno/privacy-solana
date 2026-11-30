import * as L from './giling2-lib.mjs';
const tree=new L.Tree();const A=L.keygen();const n0=L.note(100000000,A.pk);
const r=L.prove({tree,ins:[],outs:[n0,L.note(0,A.pk)],pubIn:100000000n+L.FEE,pubOut:0n,rh:1n});console.log('proof bytes',r.proof.length,'ms',r.ms);
