# RoyaltiChain — Sistem Distribusi Royalti Musik Transparan Berbasis Blockchain Konsorsium (PoA)

**Identitas Pengembang:**
* **Nama:** Boy Deviano
* **NIM:** 2310101028
* **Program Studi:** S1 Informatika — Pradita University
* **Mata Kuliah:** Blockchain Technology (Tugas Sumatif — Implementasi Arsitektur AF3)

---

## 1. Ringkasan Arsitektur Sistem (AF3)
**RoyaltiChain** menyelesaikan permasalahan klasik industri musik: data pemutaran lagu yang terpecah antar-pihak, pembagian royalti yang tertutup, serta audit yang lambat. Sistem ini menggunakan arsitektur **Blockchain Konsorsium dengan mekanisme konsensus Proof of Authority (PoA)** di mana entitas berbadan hukum bertindak sebagai validator blok secara bergiliran (*round-robin*) tanpa proses *mining* yang boros energi.

### Pemetaan Aktor & Role-Based Access Control (RBAC)
| Aktor Dunia Nyata (AF3) | Peran Jaringan | Role Smart Contract | Hak Akses & Fungsi Utama |
| :--- | :--- | :--- | :--- |
| LMKN, LMK Pencipta, LMK Hak Terkait, DJKI, Platform Musik, Asosiasi Label | Validator Konsorsium | `VALIDATOR_ROLE` | Mengesahkan registrasi karya (>50% quorum), mengunggah Merkle Root laporan *streaming*, dan mencabut otoritas validator yang terkompromi. |
| Pencipta, Penerbit, Musisi, Label Indie | Node Pengguna | `CREATOR_ROLE` | Mendaftarkan metadata lagu, persentase *royalty split*, hash kontrak off-chain, dan menarik saldo royalti. |
| Kafe, Hotel, Radio, Platform Digital | Node Komersial | `COMMERCIAL_ROLE` | Membayarkan royalti lisensi pemutaran karya yang otomatis terdistribusi sesuai rasio split. |
| Auditor Independen & Bank Penyalur | Node Pengawas | `AUDITOR_ROLE` / Publik | Memverifikasi Merkle Proof, riwayat distribusi dana, dan status *settlement*. |

---

## 2. Mitigasi Keamanan yang Diimplementasikan
1. **Mitigasi Kolusi / Validator Diretas (51% Attack):** Keputusan pengesahan lagu, finalisasi laporan *batch*, maupun pencabutan hak akses validator membutuhkan konsensus mayoritas (`> 50%` validator aktif).
2. **Mitigasi Stream Bot (Data Penggunaan Palsu):** Log jutaan pemutaran diverifikasi silang secara *off-chain*; hanya `merkleRoot` yang dicatat *on-chain*. Klaim royalti wajib menyertakan kriptografi `MerkleProof`.
3. **Mitigasi Kebocoran Data Kontrak:** Dokumen perjanjian legal disimpan *off-chain*; ledger hanya menyimpan hash `keccak256` beserta *timestamp* sebagai bukti kepemilikan *immutable*.
4. **Mitigasi DoS & Reentrancy:** Pembatasan frekuensi pengajuan *batch* (`BATCH_COOLDOWN`) dan pola penarikan *Pull-Payment* yang dilindungi `ReentrancyGuard`.

---

## 3. Panduan Instalasi & Menjalankan Proyek

### Prasyarat
* Node.js v18+ & npm
* MetaMask Browser Extension

### Langkah 1: Instalasi & Pengujian Smart Contract
```bash
git clone [https://github.com/](https://github.com/)<username-github-lo>/royaltichain-dapp.git
cd royaltichain-dapp
npm install
npx hardhat compile
npx hardhat test