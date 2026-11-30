import { useState, useEffect } from "react";
import { ethers } from "ethers";
import { MerkleTree } from "merkletreejs";
import { Buffer } from "buffer";
import contractData from "./contractData.json";

window.Buffer = Buffer;

export default function App() {
  const [account, setAccount] = useState("");
  const [contract, setContract] = useState(null);
  const [roles, setRoles] = useState([]);
  const [statusMsg, setStatusMsg] = useState("Hubungkan wallet MetaMask untuk memulai.");

  // Data On-Chain
  const [songs, setSongs] = useState([]);
  const [batches, setBatches] = useState([]);
  const [claimable, setClaimable] = useState("0");
  const [validatorCount, setValidatorCount] = useState(0);

  // Form State: Creator Register Song
  const [title, setTitle] = useState("");
  const [isrc, setIsrc] = useState("");
  const [contractDoc, setContractDoc] = useState("");
  const [coCreator, setCoCreator] = useState("");
  const [splitMain, setSplitMain] = useState("7000");

  // Form State: Commercial Payment
  const [paySongId, setPaySongId] = useState("1");
  const [payEth, setPayEth] = useState("0.5");

  // Form State: Validator Merkle Batch & Revoke
  const [streamCreatorAddr, setStreamCreatorAddr] = useState("");
  const [streamSongId, setStreamSongId] = useState("1");
  const [streamRewardEth, setStreamRewardEth] = useState("0.25");
  const [generatedProof, setGeneratedProof] = useState("");
  const [revokeTarget, setRevokeTarget] = useState("");

  // Form State: Creator Claim Batch
  const [claimBatchId, setClaimBatchId] = useState("1");
  const [claimSongId, setClaimSongId] = useState("1");
  const [claimAmountEth, setClaimAmountEth] = useState("0.25");
  const [proofInput, setProofInput] = useState("");

  const connectWallet = async () => {
    try {
      if (!window.ethereum) {
        alert("MetaMask tidak terdeteksi! Silakan install ekstensi MetaMask.");
        return;
      }
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const addr = await signer.getAddress();

      const royaltiContract = new ethers.Contract(
        contractData.address,
        contractData.abi,
        signer
      );

      setAccount(addr);
      setContract(royaltiContract);
      setStatusMsg(`Terhubung ke jaringan dengan akun: ${addr}`);
      await loadBlockchainData(royaltiContract, addr);
    } catch (err) {
      setStatusMsg(`Gagal terhubung: ${err.message}`);
    }
  };

  const loadBlockchainData = async (c, userAddr) => {
    try {
      const detectedRoles = [];
      if (await c.hasRole(await c.DEFAULT_ADMIN_ROLE(), userAddr)) detectedRoles.push("ADMIN");
      if (await c.hasRole(await c.VALIDATOR_ROLE(), userAddr)) detectedRoles.push("VALIDATOR (Konsorsium PoA)");
      if (await c.hasRole(await c.CREATOR_ROLE(), userAddr)) detectedRoles.push("CREATOR (Pencipta/Musisi)");
      if (await c.hasRole(await c.COMMERCIAL_ROLE(), userAddr)) detectedRoles.push("COMMERCIAL (Kafe/Radio/Platform)");
      if (detectedRoles.length === 0) detectedRoles.push("AUDITOR / PUBLIK (Read-Only)");
      setRoles(detectedRoles);

      const vCount = await c.validatorCount();
      setValidatorCount(Number(vCount));

      const balWei = await c.claimableRoyalty(userAddr);
      setClaimable(ethers.formatEther(balWei));

      // Load daftar lagu
      const sCount = Number(await c.songCount());
      const loadedSongs = [];
      for (let i = 1; i <= sCount; i++) {
        const s = await c.songs(i);
        loadedSongs.push({
          id: Number(s.id),
          title: s.title,
          isrc: s.isrc,
          contractHash: s.contractHash,
          registrant: s.registrant,
          approvalCount: Number(s.approvalCount),
          isApproved: s.isApproved,
          totalPoolEth: ethers.formatEther(s.totalPoolWei),
        });
      }
      setSongs(loadedSongs);

      // Load daftar batch streaming
      const bCount = Number(await c.batchCount());
      const loadedBatches = [];
      for (let i = 1; i <= bCount; i++) {
        const b = await c.usageBatches(i);
        loadedBatches.push({
          batchId: Number(b.batchId),
          merkleRoot: b.merkleRoot,
          totalAmountEth: ethers.formatEther(b.totalAmountWei),
          approvalCount: Number(b.approvalCount),
          isFinalized: b.isFinalized,
        });
      }
      setBatches(loadedBatches);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    if (window.ethereum) {
      window.ethereum.on("accountsChanged", () => {
        connectWallet();
      });
    }
  }, []);

  // 1. CREATOR: Daftarkan Lagu
  const handleRegisterSong = async (e) => {
    e.preventDefault();
    try {
      setStatusMsg("Mengirim transaksi registrasi lagu ke ledger...");
      const docHash = ethers.keccak256(ethers.toUtf8Bytes(contractDoc));
      const mainBps = Number(splitMain);
      const recipients = coCreator ? [account, coCreator] : [account];
      const splits = coCreator ? [mainBps, 10000 - mainBps] : [10000];

      const tx = await contract.registerSong(title, isrc, docHash, recipients, splits);
      await tx.wait();
      setStatusMsg(`Lagu "${title}" berhasil didaftarkan! Menunggu konsensus validator (>50%).`);
      await loadBlockchainData(contract, account);
    } catch (err) {
      setStatusMsg(`Error: ${err.reason || err.message}`);
    }
  };

  // 2. VALIDATOR: Pengesahan Lagu (Konsensus PoA)
  const handleApproveSong = async (songId) => {
    try {
      setStatusMsg(`Validator memberikan suara pengesahan untuk Lagu #${songId}...`);
      const tx = await contract.approveSong(songId);
      await tx.wait();
      setStatusMsg(`Suara pengesahan untuk Lagu #${songId} tercatat di ledger!`);
      await loadBlockchainData(contract, account);
    } catch (err) {
      setStatusMsg(`Error: ${err.reason || err.message}`);
    }
  };

  // 3. COMMERCIAL: Bayar Lisensi Pemutaran
  const handlePayLicense = async (e) => {
    e.preventDefault();
    try {
      setStatusMsg(`Memproses pembayaran lisensi ${payEth} ETH untuk Lagu #${paySongId}...`);
      const tx = await contract.payCommercialLicense(paySongId, {
        value: ethers.parseEther(payEth),
      });
      await tx.wait();
      setStatusMsg(`Pembayaran lisensi berhasil & otomatis terbagi ke saldo pencipta!`);
      await loadBlockchainData(contract, account);
    } catch (err) {
      setStatusMsg(`Error: ${err.reason || err.message}`);
    }
  };

  // 4. VALIDATOR: Buat Merkle Tree & Ajukan Batch Streaming
  const handleProposeBatch = async (e) => {
    e.preventDefault();
    try {
      setStatusMsg("Membangun Merkle Tree laporan streaming & mengunggah Merkle Root...");
      const nextBatchId = batches.length + 1;
      const amountWei = ethers.parseEther(streamRewardEth);

      const leafTarget = ethers.solidityPackedKeccak256(
        ["uint256", "uint256", "address", "uint256"],
        [nextBatchId, Number(streamSongId), streamCreatorAddr, amountWei]
      );
      // Leaf dummy pembanding agar membentuk struktur tree valid
      const leafDummy = ethers.solidityPackedKeccak256(
        ["uint256", "uint256", "address", "uint256"],
        [nextBatchId, 999, "0x000000000000000000000000000000000000dEaD", 1n]
      );

      const tree = new MerkleTree([leafTarget, leafDummy], ethers.keccak256, { sortPairs: true });
      const root = tree.getHexRoot();
      const proof = tree.getHexProof(leafTarget);

      setGeneratedProof(JSON.stringify(proof));

      const tx = await contract.proposeUsageBatch(root, { value: amountWei });
      await tx.wait();
      setStatusMsg(`Batch #${nextBatchId} diajukan! Simpan Merkle Proof di bawah untuk klaim pencipta.`);
      await loadBlockchainData(contract, account);
    } catch (err) {
      setStatusMsg(`Error: ${err.reason || err.message}`);
    }
  };

  const handleApproveBatch = async (batchId) => {
    try {
      setStatusMsg(`Validator memverifikasi silang Batch #${batchId}...`);
      const tx = await contract.approveUsageBatch(batchId);
      await tx.wait();
      setStatusMsg(`Verifikasi Batch #${batchId} berhasil dicatat!`);
      await loadBlockchainData(contract, account);
    } catch (err) {
      setStatusMsg(`Error: ${err.reason || err.message}`);
    }
  };

  // 5. CREATOR: Klaim Royalti dari Merkle Proof
  const handleClaimBatch = async (e) => {
    e.preventDefault();
    try {
      setStatusMsg("Memverifikasi kriptografi Merkle Proof on-chain...");
      const parsedProof = JSON.parse(proofInput);
      const amountWei = ethers.parseEther(claimAmountEth);
      const tx = await contract.claimFromBatch(
        Number(claimBatchId),
        Number(claimSongId),
        amountWei,
        parsedProof
      );
      await tx.wait();
      setStatusMsg("Merkle Proof valid! Royalti streaming ditambahkan ke saldo penarikan Anda.");
      await loadBlockchainData(contract, account);
    } catch (err) {
      setStatusMsg(`Klaim Ditolak: ${err.reason || err.message}`);
    }
  };

  // 6. CREATOR: Withdraw Saldo Royalti
  const handleWithdraw = async () => {
    try {
      setStatusMsg("Menarik saldo royalti ke wallet...");
      const tx = await contract.withdrawRoyalty();
      await tx.wait();
      setStatusMsg("Penarikan royalti berhasil masuk ke wallet!");
      await loadBlockchainData(contract, account);
    } catch (err) {
      setStatusMsg(`Error: ${err.reason || err.message}`);
    }
  };

  // 7. VALIDATOR: Vote Pencabutan Validator Jahat
  const handleVoteRevoke = async (e) => {
    e.preventDefault();
    try {
      setStatusMsg(`Memberikan suara pencabutan otoritas untuk ${revokeTarget}...`);
      const tx = await contract.voteRevokeValidator(revokeTarget);
      await tx.wait();
      setStatusMsg("Suara pencabutan otoritas tercatat!");
      await loadBlockchainData(contract, account);
    } catch (err) {
      setStatusMsg(`Error: ${err.reason || err.message}`);
    }
  };

  return (
    <div className="container">
      {/* HEADER */}
      <div className="header">
        <div>
          <h1 style={{ fontSize: "22px", marginBottom: "4px" }}>
            RoyaltiChain <span style={{ color: "#f97316" }}>PoA Consortium</span>
          </h1>
          <p style={{ fontSize: "13px", color: "#94a3b8" }}>
            Distribusi Royalti Musik Transparan | Validator Aktif: <strong>{validatorCount}</strong> (Quorum &gt; 50%)
          </p>
          <div style={{ marginTop: "8px" }}>
            {roles.map((r, idx) => (
              <span key={idx} className="badge">{r}</span>
            ))}
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          {!account ? (
            <button onClick={connectWallet}>Hubungkan MetaMask</button>
          ) : (
            <div>
              <div style={{ fontSize: "13px", color: "#94a3b8", marginBottom: "6px" }}>
                Wallet: <strong>{account.slice(0, 6)}...{account.slice(-4)}</strong>
              </div>
              <div style={{ fontSize: "15px", marginBottom: "8px" }}>
                Saldo Royalti: <strong style={{ color: "#10b981" }}>{claimable} ETH</strong>
              </div>
              {Number(claimable) > 0 && (
                <button className="btn-success" onClick={handleWithdraw}>
                  Tarik Royalti (Withdraw)
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* STATUS LOG */}
      <div className="status-bar">&gt; {statusMsg}</div>

      {/* PANEL INTERAKSI BERDASARKAN AKTOR AF3 */}
      <div className="grid">
        {/* PANEL 1: PENCIPTA / MUSISI */}
        <div className="card">
          <h2>1. Registrasi Karya (Pencipta &amp; Label)</h2>
          <form onSubmit={handleRegisterSong}>
            <div className="form-group">
              <label>Judul Lagu</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Contoh: Senja di Serpong" required />
            </div>
            <div className="form-group">
              <label>Kode ISRC</label>
              <input value={isrc} onChange={(e) => setIsrc(e.target.value)} placeholder="ID-A01-26-00001" required />
            </div>
            <div className="form-group">
              <label>Isi / Nomor Dokumen Kontrak (Akan di-Hash Off-Chain)</label>
              <input value={contractDoc} onChange={(e) => setContractDoc(e.target.value)} placeholder="Kontrak_Nomor_001_2026.pdf" required />
            </div>
            <div className="form-group">
              <label>Alamat Co-Creator / Penerbit (Opsional)</label>
              <input value={coCreator} onChange={(e) => setCoCreator(e.target.value)} placeholder="0x... (Kosongkan jika 100% sendiri)" />
            </div>
            {coCreator && (
              <div className="form-group">
                <label>Porsi Anda dalam Basis Points (7000 = 70%)</label>
                <input type="number" value={splitMain} onChange={(e) => setSplitMain(e.target.value)} />
              </div>
            )}
            <button type="submit">Daftarkan ke Ledger</button>
          </form>
        </div>

        {/* PANEL 2: PENGGUNA KOMERSIAL */}
        <div className="card">
          <h2>2. Pembayaran Lisensi (Kafe, Hotel, Radio)</h2>
          <form onSubmit={handlePayLicense}>
            <div className="form-group">
              <label>ID Lagu yang Diputar</label>
              <input type="number" value={paySongId} onChange={(e) => setPaySongId(e.target.value)} required />
            </div>
            <div className="form-group">
              <label>Nominal Royalti Lisensi (ETH)</label>
              <input type="text" value={payEth} onChange={(e) => setPayEth(e.target.value)} required />
            </div>
            <button type="submit">Bayar Lisensi &amp; Split Otomatis</button>
          </form>

          <h2 style={{ marginTop: "24px" }}>3. Klaim Royalti Streaming (Merkle Proof)</h2>
          <form onSubmit={handleClaimBatch}>
            <div className="form-group">
              <label>Batch ID &amp; Song ID</label>
              <div style={{ display: "flex", gap: "8px" }}>
                <input type="number" value={claimBatchId} onChange={(e) => setClaimBatchId(e.target.value)} placeholder="Batch ID" />
                <input type="number" value={claimSongId} onChange={(e) => setClaimSongId(e.target.value)} placeholder="Song ID" />
              </div>
            </div>
            <div className="form-group">
              <label>Jumlah Hak Royalti (ETH)</label>
              <input type="text" value={claimAmountEth} onChange={(e) => setClaimAmountEth(e.target.value)} />
            </div>
            <div className="form-group">
              <label>Merkle Proof Array (JSON)</label>
              <input value={proofInput} onChange={(e) => setProofInput(e.target.value)} placeholder='["0x..."]' required />
            </div>
            <button type="submit" className="btn-success">Verifikasi Proof &amp; Klaim</button>
          </form>
        </div>

        {/* PANEL 3: VALIDATOR KONSORSIUM PoA */}
        <div className="card">
          <h2>4. Panel Validator PoA (LMKN, DJKI, Platform)</h2>
          <form onSubmit={handleProposeBatch}>
            <div className="form-group">
              <label>Wallet Pencipta Penerima Streaming</label>
              <input value={streamCreatorAddr} onChange={(e) => setStreamCreatorAddr(e.target.value)} placeholder="0x..." required />
            </div>
            <div className="form-group">
              <label>Song ID &amp; Total Distribusi (ETH)</label>
              <div style={{ display: "flex", gap: "8px" }}>
                <input type="number" value={streamSongId} onChange={(e) => setStreamSongId(e.target.value)} placeholder="Song ID" />
                <input type="text" value={streamRewardEth} onChange={(e) => setStreamRewardEth(e.target.value)} placeholder="ETH" />
              </div>
            </div>
            <button type="submit">Ajukan Merkle Root Batch</button>
          </form>

          {generatedProof && (
            <div style={{ marginTop: "10px", fontSize: "12px", background: "#0f172a", padding: "8px", borderRadius: "6px", wordBreak: "break-all" }}>
              <strong>Merkle Proof Hasil Generate:</strong><br />
              {generatedProof}
            </div>
          )}

          <form onSubmit={handleVoteRevoke} style={{ marginTop: "20px", paddingTop: "14px", borderTop: "1px solid #334155" }}>
            <div className="form-group">
              <label style={{ color: "#fca5a5" }}>Mitigasi Kolusi: Cabut Otoritas Validator Jahat</label>
              <input value={revokeTarget} onChange={(e) => setRevokeTarget(e.target.value)} placeholder="Alamat Wallet Validator Jahat (0x...)" required />
            </div>
            <button type="submit" className="btn-danger">Vote Cabut Validator (&gt;50%)</button>
          </form>
        </div>
      </div>

      {/* TABEL LEDGER BERSAMA (TRANSPARANSI AUDIT PUBLIK) */}
      <div className="card" style={{ marginBottom: "20px" }}>
        <h2>Ledger Registri Karya Musik (Satu Sumber Kebenaran)</h2>
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Judul &amp; ISRC</th>
              <th>Hash Kontrak Off-Chain</th>
              <th>Approval PoA</th>
              <th>Total Pool</th>
              <th>Status</th>
              <th>Aksi Validator</th>
            </tr>
          </thead>
          <tbody>
            {songs.length === 0 ? (
              <tr><td colSpan="7" style={{ textAlign: "center", color: "#94a3b8" }}>Belum ada karya tercatat di ledger.</td></tr>
            ) : (
              songs.map((s) => (
                <tr key={s.id}>
                  <td>#{s.id}</td>
                  <td><strong>{s.title}</strong><br /><span style={{ fontSize: "12px", color: "#94a3b8" }}>{s.isrc}</span></td>
                  <td style={{ fontFamily: "monospace", fontSize: "12px" }}>{s.contractHash.slice(0, 14)}...</td>
                  <td>{s.approvalCount} / {validatorCount}</td>
                  <td>{s.totalPoolEth} ETH</td>
                  <td>
                    {s.isApproved ? (
                      <span className="badge badge-success">SAH (On-Chain)</span>
                    ) : (
                      <span className="badge badge-pending">Menunggu Quorum</span>
                    )}
                  </td>
                  <td>
                    {!s.isApproved && (
                      <button className="btn-secondary" onClick={() => handleApproveSong(s.id)}>Approve</button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* TABEL BATCH STREAMING MERKLE */}
      <div className="card">
        <h2>Ledger Batch Laporan Streaming (Anti-Stream Bot)</h2>
        <table>
          <thead>
            <tr>
              <th>Batch ID</th>
              <th>Merkle Root</th>
              <th>Dana Batch</th>
              <th>Verifikasi Silang</th>
              <th>Status</th>
              <th>Aksi Validator</th>
            </tr>
          </thead>
          <tbody>
            {batches.length === 0 ? (
              <tr><td colSpan="6" style={{ textAlign: "center", color: "#94a3b8" }}>Belum ada batch laporan streaming.</td></tr>
            ) : (
              batches.map((b) => (
                <tr key={b.batchId}>
                  <td>#{b.batchId}</td>
                  <td style={{ fontFamily: "monospace", fontSize: "12px" }}>{b.merkleRoot.slice(0, 18)}...</td>
                  <td>{b.totalAmountEth} ETH</td>
                  <td>{b.approvalCount} / {validatorCount}</td>
                  <td>
                    {b.isFinalized ? (
                      <span className="badge badge-success">FINAL</span>
                    ) : (
                      <span className="badge badge-pending">Cek Silang</span>
                    )}
                  </td>
                  <td>
                    {!b.isFinalized && (
                      <button className="btn-secondary" onClick={() => handleApproveBatch(b.batchId)}>Verifikasi Batch</button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}