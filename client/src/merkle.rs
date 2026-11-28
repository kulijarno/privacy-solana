//! Frontier Merkle tree mirror (client-side) — algoritma identik dengan `Pool::insert`
//! di program (algoritma Semaphore/tornado-core: `filled_subtrees` + zero-chain).
//!
//! Poseidon melalui trait `Poseidon2` sehingga implementasi bisa ditukar:
//! - `NoirVectorHasher` : tabel vektor yang dihasilkan circuit M1 (nargo) —
//!   sumber kebenaran kompatibilitas.
//! - (M3) implementasi memakai library/vektor yang cocok dengan syscall.
//!
//! ⚠ Byte-order: syscall `solana-poseidon` menafsirkan input bytes sebagai elemen
//! field BN254 dengan endianness tertentu; circuit Noir memakai nilai field langsung.
//! `BYTE_ORDER_SWAP` dibalik satu baris jika zeros-chain compare (deposit pertama vs
//! `pool.zeros` on-chain) tidak cocok.

pub const TREE_HEIGHT: usize = 16; // = TREE_HEIGHT program & DEPTH circuit (harus identik!)

/// Balik byte-order jika kompatibilitas gagal (lihat modul docs di atas).
pub const BYTE_ORDER_SWAP: bool = false;

fn norm(bytes: [u8; 32]) -> [u8; 32] {
    if BYTE_ORDER_SWAP {
        let mut b = bytes;
        b.reverse();
        b
    } else {
        bytes
    }
}

pub trait Poseidon2 {
    fn hash2(&self, a: &[u8; 32], b: &[u8; 32]) -> anyhow::Result<[u8; 32]>;
}

/// Hasher untuk test logika (bukan kriptografi nyata — hanya konsistensi internal).
/// Dipakai uji algoritma tree/witness sebelum vektor Poseidon Noir tersedia.
pub struct DummyHasher;

impl Poseidon2 for DummyHasher {
    fn hash2(&self, a: &[u8; 32], b: &[u8; 32]) -> anyhow::Result<[u8; 32]> {
        let mut out = [0u8; 32];
        for i in 0..32 {
            out[i] = a[i] ^ b[i].rotate_left(3).wrapping_add(i as u8);
        }
        Ok(norm(out))
    }
}

/// Witness path — valid selamanya karena tree append-only.
/// `path_indices[k] = 1` berarti node pada level k adalah anak KANAN
/// (sama dengan semantik circuit: idx=1 → left=sibling, right=node).
#[derive(Clone, Debug, Default)]
pub struct Witness {
    pub path_elements: Vec<[u8; 32]>,
    pub path_indices: Vec<u8>,
}

pub struct FrontierTree {
    pub filled_subtrees: Vec<[u8; 32]>,
    pub zeros: Vec<[u8; 32]>,
    pub next_index: u64,
}

impl FrontierTree {
    /// `zero_leaf` = [0u8;32] (elemen field 0) — konsisten dengan Pool::initialize.
    pub fn new(hasher: &impl Poseidon2) -> anyhow::Result<Self> {
        let mut zeros = vec![[0u8; 32]; TREE_HEIGHT];
        let mut z = [0u8; 32];
        for k in 0..TREE_HEIGHT {
            zeros[k] = z;
            z = hasher.hash2(&z, &z)?;
        }
        Ok(Self {
            filled_subtrees: vec![[0u8; 32]; TREE_HEIGHT],
            zeros,
            next_index: 0,
        })
    }

    /// Insert leaf; kembalikan (root_baru, witness untuk leaf ini).
    pub fn insert_with_witness(
        &mut self,
        leaf: [u8; 32],
        hasher: &impl Poseidon2,
    ) -> anyhow::Result<([u8; 32], Witness)> {
        anyhow::ensure!(
            self.next_index < (1u64 << TREE_HEIGHT),
            "tree penuh — era baru diperlukan"
        );

        let mut node = leaf;
        let mut cur = self.next_index;
        let mut witness = Witness {
            path_elements: vec![[0u8; 32]; TREE_HEIGHT],
            path_indices: vec![0u8; TREE_HEIGHT],
        };

        for k in 0..TREE_HEIGHT {
            let z = self.zeros[k];
            if cur % 2 == 0 {
                // anak kiri: sibling = zero (kanan)
                self.filled_subtrees[k] = node;
                witness.path_elements[k] = z;
                witness.path_indices[k] = 0;
                node = hasher.hash2(&node, &z)?;
            } else {
                // anak kanan: sibling = filled subtree (kiri)
                let left = self.filled_subtrees[k];
                witness.path_elements[k] = left;
                witness.path_indices[k] = 1;
                node = hasher.hash2(&left, &node)?;
            }
            cur >>= 1;
        }

        self.next_index += 1;
        Ok((node, witness))
    }

    /// Insert tanpa witness (replay dari event deposit lain).
    pub fn insert(&mut self, leaf: [u8; 32], hasher: &impl Poseidon2) -> anyhow::Result<[u8; 32]> {
        self.insert_with_witness(leaf, hasher).map(|(r, _)| r)
    }

    /// Witness leaf `target` terhadap STATE FINAL tree (daftar leaf lengkap).
    /// Witness yang diambil saat-insert menjadi STALE setelah sibling subtree
    /// terisi deposit berikutnya — path benar selalu dihitung dari leaf list.
    /// Root hasil = root final tree (identik algoritma Semaphore on-chain:
    /// slot kosong = zero-chain), dipastikan persis TREE_HEIGHT level.
    pub fn witness_from_leaves(
        &self,
        leaves: &[[u8; 32]],
        target: usize,
        hasher: &impl Poseidon2,
    ) -> anyhow::Result<([u8; 32], Witness)> {
        anyhow::ensure!(target < leaves.len(), "leaf index di luar daftar");
        let mut level: Vec<[u8; 32]> = leaves.to_vec();
        let mut idx = target;
        let mut witness = Witness {
            path_elements: vec![[0u8; 32]; TREE_HEIGHT],
            path_indices: vec![0u8; TREE_HEIGHT],
        };
        for k in 0..TREE_HEIGHT {
            let sib_idx = idx ^ 1;
            witness.path_elements[k] =
                if sib_idx < level.len() { level[sib_idx] } else { self.zeros[k] };
            witness.path_indices[k] = (idx & 1) as u8;
            let mut next: Vec<[u8; 32]> = Vec::with_capacity((level.len() + 1) / 2);
            for i in 0..(level.len() + 1) / 2 {
                let l = level[2 * i];
                let r = if 2 * i + 1 < level.len() { level[2 * i + 1] } else { self.zeros[k] };
                next.push(hasher.hash2(&l, &r)?);
            }
            level = next;
            idx /= 2;
        }
        let root = level[0];
        Ok((root, witness))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn witness_recomputes_root() {
        let h = DummyHasher;
        let mut tree = FrontierTree::new(&h).unwrap();

        // deposit 5 note; simpan witness note ke-2 (index 1)
        let mut saved: Option<([u8; 32], Witness)> = None;
        let mut roots = vec![];
        for i in 0..5u64 {
            let leaf = {
                let mut l = [0u8; 32];
                l[0..8].copy_from_slice(&i.to_le_bytes());
                l
            };
            let (root, w) = tree.insert_with_witness(leaf, &h).unwrap();
            roots.push(root);
            if i == 1 {
                saved = Some((leaf, w));
            }
        }

        // verifikasi witness note index-1 secara manual (logika circuit, ditulis ulang)
        let (leaf, w) = saved.unwrap();
        let mut node = leaf;
        for k in 0..TREE_HEIGHT {
            let sibling = w.path_elements[k];
            let left = if w.path_indices[k] == 1 { sibling } else { node };
            let right = if w.path_indices[k] == 1 { node } else { sibling };
            node = h.hash2(&left, &right).unwrap();
        }
        assert_eq!(node, roots[1], "witness harus merekonstruksi root saat insert");

        // witness note lain tidak boleh cocok ke root yang sama
        let mut node_wrong = roots[0];
        node_wrong[0] ^= 1;
        assert_ne!(node_wrong, roots[1]);
    }

    #[test]
    fn replay_is_deterministic() {
        let h = DummyHasher;
        let mut a = FrontierTree::new(&h).unwrap();
        let mut b = FrontierTree::new(&h).unwrap();
        for i in 0..10u64 {
            let mut leaf = [0u8; 32];
            leaf[0..8].copy_from_slice(&(i * 7).to_le_bytes());
            let ra = a.insert(leaf, &h).unwrap();
            let rb = b.insert(leaf, &h).unwrap();
            assert_eq!(ra, rb, "replay harus deterministik");
        }
    }

    #[test]
    fn zero_chain_is_deterministic() {
        let h = DummyHasher;
        let t1 = FrontierTree::new(&h).unwrap();
        let t2 = FrontierTree::new(&h).unwrap();
        assert_eq!(t1.zeros, t2.zeros);
        // zeros[k] = H(zeros[k-1], zeros[k-1]); zeros[0] = raw zero
        let expect1 = h.hash2(&[0u8; 32], &[0u8; 32]).unwrap();
        assert_eq!(t1.zeros[1], expect1);
    }

    #[test]
    fn witness_from_leaves_recomputes_final_root() {
        // REGRESI: witness saat-insert stale setelah sibling terisi — witness
        // dari leaf-list harus merekonstruksi root FINAL untuk SEMUA leaf.
        let h = DummyHasher;
        let mut tree = FrontierTree::new(&h).unwrap();
        let mut leaves = Vec::new();
        for i in 0..5u64 {
            let mut leaf = [0u8; 32];
            leaf[0..8].copy_from_slice(&(100 + i).to_le_bytes());
            tree.insert(leaf, &h).unwrap();
            leaves.push(leaf);
        }
        let fresh = FrontierTree::new(&h).unwrap();
        for t in 0..5usize {
            let (root, w) = fresh.witness_from_leaves(&leaves, t, &h).unwrap();
            // root final via replay
            let mut rt = FrontierTree::new(&h).unwrap();
            let mut expected_root = [0u8; 32];
            for l in &leaves {
                expected_root = rt.insert(*l, &h).unwrap();
            }
            assert_eq!(root, expected_root, "root final (leaf {t})");
            // rekonstruksi via logika circuit (independen)
            let mut node = leaves[t];
            for k in 0..TREE_HEIGHT {
                let sib = w.path_elements[k];
                let left = if w.path_indices[k] == 1 { sib } else { node };
                let right = if w.path_indices[k] == 1 { node } else { sib };
                node = h.hash2(&left, &right).unwrap();
            }
            assert_eq!(node, expected_root, "path merekonstruksi root final (leaf {t})");
        }
    }
}
