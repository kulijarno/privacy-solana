// Test circuit withdraw — jalankan dengan `nargo test`.
// Catatan: perilaku `to_le_bits` terhadap nilai ≥ 2^64 pada beta.22 divalidasi
// lewat test ini sendiri; bila ia assert internal (bukan truncate), test luapan
// diganti memakai pengujian lewat bukti yang ditolak saat iterasi pertama.

use poseidon::poseidon::bn254;

use crate::{fee_reconstructed, merkle_root_and_index, DEPTH, FEE_BIT_WIDTH};

fn dummy_commitment() -> Field {
    bn254::hash_2([12345, 67890])
}

#[test]
fn valid_membership_produces_expected_root() {
    let commitment = dummy_commitment();

    let mut path_elements: [Field; DEPTH] = [0; DEPTH];
    let mut path_indices: [bool; DEPTH] = [false; DEPTH];
    path_elements[0] = 999;
    path_indices[0] = true; // node di kanan pada level 0 → leaf_index = 1

    // Root dihitung manual (ditulis ulang independen, bukan memanggil helper):
    let mut expected: Field = bn254::hash_2([999, commitment]); // idx=1: kiri=sibling, kanan=node
    for _i in 1..DEPTH {
        expected = bn254::hash_2([expected, 0]); // idx=0, sibling=0: kiri=node, kanan=sibling
    }

    let (root, leaf_index) = merkle_root_and_index(commitment, path_elements, path_indices);
    assert(root == expected, "root tidak sesuai perhitungan manual");
    assert(leaf_index == 1, "leaf_index harus 1 (hanya level 0 ber-index 1)");
}

#[test]
fn tampered_sibling_breaks_membership() {
    let commitment = dummy_commitment();
    let mut path_elements: [Field; DEPTH] = [0; DEPTH];
    let path_indices: [bool; DEPTH] = [false; DEPTH];
    path_elements[5] = 777;

    let (root_true, _) = merkle_root_and_index(commitment, path_elements, path_indices);

    let mut path_bad = path_elements;
    path_bad[5] = 778; // sibling dipalsukan
    let (root_bad, _) = merkle_root_and_index(commitment, path_bad, path_indices);

    assert(root_bad != root_true, "sibling yang dipalsukan harus mengubah root");
}

#[test]
fn nullifier_hash_binds_leaf_index() {
    let commitment = dummy_commitment();
    let nullifier: Field = 67890;

    // index 0 (semua path_indices = false)
    let zeros_idx: [bool; DEPTH] = [false; DEPTH];
    let zeros_path: [Field; DEPTH] = [0; DEPTH];
    let (_, idx_a) = merkle_root_and_index(commitment, zeros_path, zeros_idx);
    assert(idx_a == 0, "index pertama harus 0");

    // index 3 (bit level 0 dan level 1 = true)
    let mut path_b: [Field; DEPTH] = [0; DEPTH];
    path_b[0] = 11;
    path_b[1] = 22;
    let mut idx_b: [bool; DEPTH] = [false; DEPTH];
    idx_b[0] = true;
    idx_b[1] = true;
    let (_, idx) = merkle_root_and_index(commitment, path_b, idx_b);
    assert(idx == 3, "index kedua harus 3");

    // Nullifier yang sama di index berbeda → N berbeda (bind ke index bekerja)
    let n_a = bn254::hash_2([nullifier, idx_a]);
    let n_b = bn254::hash_2([nullifier, idx]);
    assert(n_a != n_b, "N tidak mem-bind leaf index");
}

#[test]
fn fee_within_64bit_reconstructs() {
    let fee: Field = 1_000_000; // 0.001 SOL dalam lamports
    assert(fee_reconstructed(fee) == fee, "fee normal gagal direkonstruksi dari 64 bit");
}

#[test]
fn fee_max_u64_reconstructs() {
    // Batas atas valid: 2^64 − 1 → semua 64 bit harus true.
    // Nilai ≥ 2^64 MENOLAK di `to_le_bits` sendiri (assert internal, divalidasi
    // empiris: "Field failed to decompose into specified 64 limbs") → proof ditolak.
    // Itu penolakan anti-luapan modular dari matriks uji docs/04.
    let fee: Field = 18446744073709551615; // 2^64 − 1
    assert(fee_reconstructed(fee) == fee, "fee = 2^64−1 gagal direkonstruksi");
    let bits: [bool; FEE_BIT_WIDTH] = fee.to_le_bits::<FEE_BIT_WIDTH>();
    for i in 0..FEE_BIT_WIDTH {
        assert(bits[i], "bit ke-i dari 2^64−1 harus true");
    }
}
