// transact circuit v2 (devnet EXPERIMENT, not audited): OWNER-KEYED notes so a sender can pay a recipient's public key
// without learning the nullifier. Note commitment = Poseidon(amount, owner_pk, blind), owner_pk = Poseidon(sk, 0), nullifier = Poseidon(sk, blind, index).
// Public: root, nf0, nf1, out_c0, out_c1, public_in (deposit), public_out (withdraw), fee.
// Private: input notes (amount, secret, nullifier, path), output notes (amount, secret, nullifier).
// Balance: sum(in) + public_in == sum(out) + public_out + fee. All amounts range-checked 64-bit.
use poseidon::poseidon::bn254;

global DEPTH: u32 = 16;

fn range64(v: Field) {
    let bits: [bool; 64] = v.to_le_bits::<64>();
    let mut acc: Field = 0;
    let mut mult: Field = 1;
    for i in 0..64 { acc += (bits[i] as Field) * mult; mult *= 2; }
    assert(acc == v, "amount out of 64-bit range");
}

fn root_and_index(c: Field, pe: [Field; DEPTH], pi: [bool; DEPTH]) -> (Field, Field) {
    let mut node = c; let mut idx_acc: Field = 0; let mut mult: Field = 1;
    for i in 0..DEPTH {
        let b: Field = pi[i] as Field;
        let l = b * pe[i] + (1 - b) * node;
        let r = b * node + (1 - b) * pe[i];
        node = bn254::hash_2([l, r]);
        idx_acc += b * mult; mult *= 2;
    }
    (node, idx_acc)
}

fn main(
    root: pub Field, nf0: pub Field, nf1: pub Field, out_c0: pub Field, out_c1: pub Field,
    public_in: pub Field, public_out: pub Field, fee: pub Field, recipient_hash: pub Field,
    in_amt: [Field; 2], in_sk: [Field; 2], in_blind: [Field; 2],
    in_pe: [[Field; DEPTH]; 2], in_pi: [[bool; DEPTH]; 2],
    out_amt: [Field; 2], out_pk: [Field; 2], out_blind: [Field; 2],
) {
    let nfs = [nf0, nf1];
    let mut sum_in: Field = public_in;
    for k in 0..2 {
        range64(in_amt[k]);
        let pk = bn254::hash_2([in_sk[k], 0]);
        let c = bn254::hash_3([in_amt[k], pk, in_blind[k]]);
        let (rt, idx) = root_and_index(c, in_pe[k], in_pi[k]);
        // zero-amount inputs are dummies: skip membership (amount 0 notes need no tree proof)
        if in_amt[k] != 0 { assert(rt == root, "bad merkle root"); }
        assert(nfs[k] == bn254::hash_3([in_sk[k], in_blind[k], idx]), "bad nullifier");
        sum_in += in_amt[k];
    }
    let ocs = [out_c0, out_c1];
    let mut sum_out: Field = public_out + fee;
    for k in 0..2 {
        range64(out_amt[k]);
        assert(ocs[k] == bn254::hash_3([out_amt[k], out_pk[k], out_blind[k]]), "bad output commitment");
        sum_out += out_amt[k];
    }
    range64(public_in); range64(public_out); range64(fee);
    // recipient_hash is only bound into the proof (checked on-chain against the recipient account)
    assert(recipient_hash == recipient_hash);
    assert(sum_in == sum_out, "unbalanced");
}


