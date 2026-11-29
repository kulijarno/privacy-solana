// GILING transact circuit (devnet EXPERIMENT, not audited). One circuit for deposit, shielded transfer, and withdraw.
// Note commitment = Poseidon(amount, secret, nullifier). Pool holds only commitments.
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
    in_amt: [Field; 2], in_secret: [Field; 2], in_nul: [Field; 2],
    in_pe: [[Field; DEPTH]; 2], in_pi: [[bool; DEPTH]; 2],
    out_amt: [Field; 2], out_secret: [Field; 2], out_nul: [Field; 2],
) {
    let nfs = [nf0, nf1];
    let mut sum_in: Field = public_in;
    for k in 0..2 {
        range64(in_amt[k]);
        let c = bn254::hash_3([in_amt[k], in_secret[k], in_nul[k]]);
        let (rt, idx) = root_and_index(c, in_pe[k], in_pi[k]);
        // zero-amount inputs are dummies: skip membership (amount 0 notes need no tree proof)
        if in_amt[k] != 0 { assert(rt == root, "bad merkle root"); }
        assert(nfs[k] == bn254::hash_2([in_nul[k], idx]), "bad nullifier");
        sum_in += in_amt[k];
    }
    let ocs = [out_c0, out_c1];
    let mut sum_out: Field = public_out + fee;
    for k in 0..2 {
        range64(out_amt[k]);
        assert(ocs[k] == bn254::hash_3([out_amt[k], out_secret[k], out_nul[k]]), "bad output commitment");
        sum_out += out_amt[k];
    }
    range64(public_in); range64(public_out); range64(fee);
    // recipient_hash is only bound into the proof (checked on-chain against the recipient account)
    assert(recipient_hash == recipient_hash);
    assert(sum_in == sum_out, "unbalanced");
}


#[test]
fn gen_deposit() {
    // deposit of 5: two dummy inputs, one real output (amount 5), one dummy output (0)
    let mut zs: [Field; DEPTH] = [0; DEPTH];
    for i in 1..DEPTH { zs[i] = bn254::hash_2([zs[i - 1], zs[i - 1]]); }
    let nf0 = bn254::hash_2([101, 0]);
    let nf1 = bn254::hash_2([102, 0]);
    let oc0 = bn254::hash_3([5, 21, 22]);
    let oc1 = bn254::hash_3([0, 31, 32]);
    println(f"nf0={nf0}"); println(f"nf1={nf1}"); println(f"oc0={oc0}"); println(f"oc1={oc1}");
}
