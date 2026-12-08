RoyaltiChain — Sistem Distribusi Royalti Musik Transparan Berbasis Blockchain Konsorsium (PoA)

Identitas Pengembang:

Nama: Boy Deviano | David Eri Nugroho

NIM: 2310101028 | 2110101010

Program Studi: S1 Informatika — Pradita University

Mata Kuliah: Blockchain Technology (Tugas Sumatif — Implementasi Arsitektur AF3)

1. Ringkasan Arsitektur Sistem (AF3)

RoyaltiChain menyelesaikan permasalahan klasik industri musik: data pemutaran lagu yang terpecah antar-pihak, pembagian royalti yang tertutup, serta proses audit dan pencairan dana yang lambat. Sistem ini menggunakan arsitektur Blockchain Konsorsium dengan mekanisme konsensus Proof-of-Authority (PoA) di mana entitas berbadan hukum bertindak sebagai validator terotorisasi dengan ambang batas kuorum mayoritas sederhana ($>50\%$) tanpa proses mining yang boros energi.

Spesifikasi Jaringan & Teknologi

Smart Contract: Solidity ^0.8.20 dengan standar keamanan OpenZeppelin (AccessControl, ReentrancyGuard, MerkleProof).

Jaringan Uji Lokal: Hardhat EVM Node (http://127.0.0.1:8545, Chain ID 31337).

Antarmuka Web3: React.js, Tailwind CSS, Ethers.js v6, dan MetaMask.

Pemetaan Aktor & Role-Based Access Control (RBAC)

Aktor Dunia Nyata (AF3)

Peran Jaringan

Role Smart Contract

Hak Akses & Fungsi Utama

LMKN, LMK Pencipta, LMK Hak Terkait, DJKI, Platform Musik, Asosiasi Label

Validator Konsorsium

VALIDATOR_ROLE

Mengesahkan registrasi karya ($>50\%$ kuorum), mengunggah Merkle Root laporan streaming, memverifikasi batch, dan mencabut otoritas validator yang terkompromi.

Pencipta, Penerbit, Musisi, Label Indie

Node Pengguna

CREATOR_ROLE

Mendaftarkan metadata lagu (ISRC), persentase royalty split, hash kontrak off-chain, mengklaim royalti streaming, dan menarik saldo royalti.

Kafe, Hotel, Radio, Platform Digital

Node Komersial

COMMERCIAL_ROLE

Membayarkan royalti lisensi pemutaran karya yang otomatis terdistribusi sesuai rasio split.

Auditor Independen & Bank Penyalur

Node Pengawas

AUDITOR_ROLE / Publik

Memverifikasi Merkle Proof, riwayat distribusi dana, dan status settlement secara transparan.

2. Mitigasi Keamanan yang Diimplementasikan

Mitigasi Kolusi / Validator Diretas (51% Attack): Keputusan pengesahan lagu, finalisasi laporan batch, maupun pencabutan hak akses validator membutuhkan konsensus mayoritas ($>50\%$ validator aktif) melalui fungsi voteRevokeValidator().

Mitigasi Stream Bot (Data Penggunaan Palsu): Log jutaan pemutaran diverifikasi silang secara off-chain; hanya merkleRoot berukuran $32\text{-byte}$ yang dicatat on-chain. Klaim royalti wajib menyertakan bukti kriptografis MerkleProof dengan kompleksitas verifikasi $O(\log_2 N)$.

Mitigasi Kebocoran Data Kontrak: Dokumen perjanjian legal disimpan off-chain; ledger hanya menyimpan hash keccak256 beserta timestamp sebagai bukti kepemilikan immutable.

Mitigasi DoS & Reentrancy: Pembatasan frekuensi pengajuan batch (BATCH_COOLDOWN = 60 seconds) untuk mencegah transaction spamming serta pola penarikan Pull-Payment yang dilindungi ReentrancyGuard (Checks-Effects-Interactions).

3. Alur Kerja Aplikasi (Flow Per Aktor)

Sistem RoyaltiChain memisahkan alur transaksi menjadi 2 jalur pemasukan (Lisensi Komersial & Streaming) yang dikelola oleh 4 entitas utama:

1. Sisi Pencipta Lagu (Creator) — Pendaftar Karya & Penerima Akhir

Registrasi Karya (Panel 1): Menginput judul lagu, kode ISRC, dokumen kontrak (otomatis di-hash secara off-chain), serta alamat Co-Creator (opsional). Status awal di blockchain adalah Menunggu Quorum (0/4).

Klaim Royalti Streaming (Panel 3): Setelah batch streaming disahkan oleh kuorum validator (FINAL), Creator memasukkan Batch ID, Song ID, nominal hak royalti, dan kode Merkle Proof untuk membuktikan kepemilikan hak secara kriptografis.

Pencairan Dana (Withdraw): Menarik seluruh akumulasi saldo (gabungan dari jalur komersial dan streaming) ke dompet MetaMask pribadi menggunakan pola keamanan Pull-Payment.

2. Sisi Penerbit / Rekan Pencipta (Co-Creator) — Penerima Bagi Hasil Otomatis

Auto-Split 70% : 30%: Jika alamat dompetnya dicantumkan saat registrasi lagu, setiap pembayaran lisensi komersial otomatis dipecah oleh smart contract menjadi 70% untuk Creator utama dan 30% untuk Co-Creator tanpa perlu perantara manual. (Jika dikosongkan, 100% masuk ke Creator utama).

3. Sisi Pengguna Komersial (Commercial Licensee) — Pembayar Lisensi Publik

Pembayaran Lisensi (Panel 2): Pelaku usaha (kafe, hotel, radio) memasukkan Song ID dan nominal biaya lisensi (misal 0.5 ETH). Dana langsung masuk ke kontrak dan otomatis terbagi ke saldo Creator (dan Co-Creator).

4. Sisi Konsorsium Validator PoA (LMKN, DJKI, Platform Streaming) — Pengawas & Pengesah Kuorum

Pengesahan Lagu: Memverifikasi pendaftaran lagu baru hingga tercapai kuorum mayoritas sederhana ($>50\%$), yaitu minimal 3 dari 4 validator aktif.

Distribusi Batch Streaming (Panel 4):

Validator 1 menyetor dana pool royalti streaming (misal 0.25 ETH) beserta Merkle Root 32-byte ke dalam kontrak, lalu menghasilkan kode Merkle Proof untuk diklaim pencipta. Dana masih terkunci pada tahap ini.

Validator 2 & Validator 3 melakukan verifikasi silang (approveUsageBatch) hingga kuorum 3/4 tercapai dan status batch berubah menjadi FINAL (kunci dana terbuka).

4. Panduan Instalasi & Menjalankan Proyek

Prasyarat

Node.js v18+ & npm

MetaMask Browser Extension

Langkah 1: Instalasi Dependencies

git clone https://github.com/<username-github>/royaltichain-dapp.git
cd royaltichain-dapp
npm install
cd frontend && npm install && cd ..


Langkah 2: Menjalankan 3 Terminal di VS Code

Buka folder proyek di VS Code, lalu buka 3 tab terminal (Ctrl + ~ lalu klik ikon +):

Terminal 1 — Jalankan Node Blockchain Lokal (Hardhat):

npx hardhat node


(Biarkan terminal ini terus berjalan. Salin Private Key dari Account #0, Account #1, Account #2, dan Account #3).

Terminal 2 — Kompilasi, Testing & Deploy Smart Contract:

npx hardhat compile
npx hardhat test
npx hardhat run scripts/deploy.js --network localhost


(Pastikan muncul alamat kontrak hasil deploy, misalnya 0x5FbDB2315678afecb367f032d93F642f64180aa3).

Terminal 3 — Jalankan Antarmuka Web (React):

cd frontend
npm run dev


(Buka URL localhost yang muncul di browser, biasanya http://localhost:5173).

Langkah 3: Konfigurasi MetaMask

Pilih jaringan Localhost 8545 (RPC URL: http://127.0.0.1:8545, Chain ID: 31337).

Jika sebelumnya pernah menjalankan Hardhat lalu di-restart, wajib reset riwayat akun: Settings $\rightarrow$ Advanced $\rightarrow$ Clear activity tab data.

Impor akun dari Terminal 1 ke MetaMask dan beri nama label:

Account #0 $\rightarrow$ Label: Creator

Account #1 $\rightarrow$ Label: Validator 1

Account #2 $\rightarrow$ Label: Validator 2

Account #3 $\rightarrow$ Label: Commercial

5. Skenario Pengujian & Live Demo

A. Alur Normal (Happy Path)

Registrasi Lagu (Creator): Hubungkan akun Creator $\rightarrow$ isi Judul Lagu, Kode ISRC, dan Dokumen Kontrak di Panel 1 $\rightarrow$ klik Daftarkan ke Ledger.

Validasi Kuorum Lagu (Validator 1–3): Pindah akun MetaMask ke Validator 1, Validator 2, lalu Validator 3 (atau akun deployer) untuk menyetujui lagu hingga mencapai kuorum 3/4 (SAH).

Bayar Lisensi Komersial (Commercial): Pindah ke akun Commercial $\rightarrow$ di Panel 2, masukkan ID Lagu: 1 dan 0.5 ETH $\rightarrow$ klik Bayar Lisensi & Split Otomatis.

Pengajuan & Verifikasi Streaming (Validator 1–3):

Pindah ke Validator 1 $\rightarrow$ di Panel 4, masukkan alamat wallet Creator, Song ID: 1, dan 0.25 ETH $\rightarrow$ klik Ajukan Merkle Root Batch.

Salin (Copy) array JSON di kotak Merkle Proof Hasil Generate.

Pindah ke Validator 2 lalu Validator 3 untuk memverifikasi batch tersebut hingga statusnya berubah menjadi FINAL (3/4).

Klaim Streaming & Penarikan Dana (Creator):

Kembali ke akun Creator $\rightarrow$ di Panel 3, masukkan Batch ID, Song ID: 1, nominal 0.25 ETH, dan tempelkan kode Merkle Proof $\rightarrow$ klik klaim.

Perhatikan Saldo Royalti di kanan atas bertambah menjadi 0.75 ETH (0.5 + 0.25) $\rightarrow$ klik tombol Tarik Royalti (Withdraw) untuk mencairkan dana ke MetaMask.

B. Pengujian Keamanan (Negative Security Testing)

Uji RBAC (Akses Tidak Sah): Tetap di akun Creator, coba tekan tombol aksi di Panel 4 (Validator) $\rightarrow$ transaksi ditolak EVM (AccessControlUnauthorizedAccount).

Uji Rate Limit (Anti-Spam): Pindah ke akun Validator 1, kirim pengajuan batch dua kali berturut-turut tanpa jeda $\rightarrow$ muncul pesan penolakan Rate limit aktif: tunggu cooldown.

Uji Stream Bot (Merkle Proof Palsu): Di akun Creator, masukkan Batch ID yang salah pada Panel 3 $\rightarrow$ muncul pesan penolakan Merkle Proof tidak valid / indikasi stream bot.