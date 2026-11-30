// Memo encryption for owner-keyed notes: recipient receive key = x25519 public key + pool pk. Sender encrypts (amt, blind, idxOffset) so only the recipient can find the note.
import crypto from 'crypto';
import {MEMO_LEN} from './giling2-lib.mjs';
export const recvKeygen=()=>{const {publicKey,privateKey}=crypto.generateKeyPairSync('x25519');return{pub:publicKey.export({type:'spki',format:'der'}).subarray(-32),priv:privateKey}};
const pubObj=(raw)=>crypto.createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b656e032100','hex'),Buffer.from(raw)]),format:'der',type:'spki'});
const key=(shared,epk)=>crypto.createHash('sha256').update(Buffer.concat([Buffer.from('giling2-memo'),shared,epk])).digest();
// layout: epk(32) | nonce(12) | ct(amt u64 + blind 32 + slot u8 = 41) | tag(16) = 101 bytes, zero padded to MEMO_LEN
export function sealMemo(recvPub,amt,blind,slot){const e=crypto.generateKeyPairSync('x25519');const epk=e.publicKey.export({type:'spki',format:'der'}).subarray(-32);
 const shared=crypto.diffieHellman({privateKey:e.privateKey,publicKey:pubObj(recvPub)});const k=key(shared,epk);const nonce=crypto.randomBytes(12);
 const pt=Buffer.alloc(41);pt.writeBigUInt64LE(BigInt(amt));let b=BigInt(blind);for(let i=0;i<32;i++){pt[8+i]=Number(b&255n);b>>=8n}pt[40]=slot;
 const c=crypto.createCipheriv('aes-256-gcm',k,nonce);const ct=Buffer.concat([c.update(pt),c.final()]);const tag=c.getAuthTag();
 const m=Buffer.alloc(MEMO_LEN);Buffer.concat([Buffer.from(epk),nonce,ct,tag]).copy(m);return m}
export function openMemo(recvPriv,memo){try{const epk=memo.subarray(0,32),nonce=memo.subarray(32,44),ct=memo.subarray(44,85),tag=memo.subarray(85,101);
 const shared=crypto.diffieHellman({privateKey:recvPriv,publicKey:pubObj(epk)});const d=crypto.createDecipheriv('aes-256-gcm',key(shared,epk),nonce);d.setAuthTag(tag);
 const pt=Buffer.concat([d.update(ct),d.final()]);let blind=0n;for(let i=31;i>=0;i--)blind=(blind<<8n)|BigInt(pt[8+i]);return{amt:pt.readBigUInt64LE(0),blind,slot:pt[40]}}catch(e){return null}}
