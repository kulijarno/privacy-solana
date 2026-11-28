// Circuit withdraw — shielded pool Solana (prototipe devnet).
//
// Public inputs (4): root, nullifier_hash, recipient_hash, fee.
//   - recipient_hash = keccak256(pubkey_penerima) dipotong ke field — DICEK DI PROGRAM
//     via syscall keccak256; circuit hanya bind field-nya ke bukti.
//   - fee di-range-check 64-bit di circuit (anti-luapan modular, lihat docs/04);
//     cap nominal fee dicek di program (public input ter-bind proof, jadi relayer
//     tak bisa mengubahnya pasca-tanda-tangan).
// Private: secret, nullifier, path_elements, path_indices.
//
// Invarian (docs/04):
//   C = Poseidon(secret, nullifier)                       — commitment note
//   N = Poseidon(nullifier, leaf_index)                   — nullifier hash, bind ke index
//   root = Merkle(path, C)                                — membership tanpa bocor posisi

use poseidon::poseidon::bn254;

mod tests;

global DEPTH: u32 = 16; // = TREE_HEIGHT program (harus identik!)
global FEE_BIT_WIDTH: u32 = 64;

// Kembalikan (root_hasil, leaf_index) dari path Merkle.
// Select aritmetika: idx ∈ {0,1} dari u1 (booleanity dijamin tipe).
fn merkle_root_and_index(
    commitment: Field,
    path_elements: [Field; DEPTH],
    path_indices: [bool; DEPTH],
) -> (Field, Field) {
    let mut node: Field = commitment;
    let mut leaf_index: Field = 0;
    let mut mult: Field = 1;

    for i in 0..DEPTH {
        let idx: Field = path_indices[i] as Field;
        let sibling: Field = path_elements[i];
        // idx=1: node di kanan; idx=0: node di kiri
        let left: Field = idx * sibling + (1 - idx) * node;
        let right: Field = idx * node + (1 - idx) * sibling;
        node = bn254::hash_2([left, right]);
        leaf_index += idx * mult;
        mult *= 2;
    }

    (node, leaf_index)
}

// Rekonstruksi fee dari dekomposisi biner 64-bit TANPA assert — mengembalikan
// nilai hasil rekonstruksi agar test bisa menguji kasus luapan (v = 2^64
// tidak dapat direkonstruksi dari 64 bit).
fn fee_reconstructed(fee: Field) -> Field {
    let bits: [bool; FEE_BIT_WIDTH] = fee.to_le_bits::<FEE_BIT_WIDTH>();
    let mut acc: Field = 0;
    let mut mult: Field = 1;
    for i in 0..FEE_BIT_WIDTH {
        acc += (bits[i] as Field) * mult;
        mult *= 2;
    }
    acc
}

fn main(
    root: pub Field,
    nullifier_hash: pub Field,
    recipient_hash: pub Field,
    fee: pub Field,
    secret: Field,
    nullifier: Field,
    path_elements: [Field; DEPTH],
    path_indices: [bool; DEPTH],
) {
    // 1. Range-check fee: rekonstruksi 64-bit harus sama persis
    //    (fee ≥ 2^64 → residu ≠ fee → proof ditolak).
    assert(fee_reconstructed(fee) == fee, "fee melebihi 64 bit");

    // 2. Hitung commitment note
    let commitment: Field = bn254::hash_2([secret, nullifier]);

    // 3. Membership Merkle + derive leaf_index dari path yang sama
    let (computed_root, leaf_index) = merkle_root_and_index(commitment, path_elements, path_indices);
    assert(computed_root == root, "bukti keanggotaan Merkle gagal");

    // 4. Nullifier hash bind ke (nullifier, leaf_index) — N identik bila catatan
    //    dicoba dipakai ulang pada indeks yang sama (PDA nullifier menolak).
    assert(
        nullifier_hash == bn254::hash_2([nullifier, leaf_index]),
        "nullifier hash tidak cocok",
    );

    // recipient_hash adalah public input — tidak ada constraint tambahan:
    // bukti ter-bind ke nilai ini, program yang mencocokkan dengan keccak256(pubkey).
    assert(recipient_hash != 0, "recipient_hash kosong");
}
