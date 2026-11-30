const { expect } = require("chai");
const { ethers } = require("hardhat");
const { MerkleTree } = require("merkletreejs");
const keccak256 = require("keccak256");

describe("RoyaltiChain - Pengujian Arsitektur Konsorsium PoA & Keamanan", function () {
  let contract, admin, v1, v2, v3, v4, creator1, creator2, commercial, attacker;

  beforeEach(async function () {
    [admin, v1, v2, v3, v4, creator1, creator2, commercial, attacker] = await ethers.getSigners();

    const RoyaltiChain = await ethers.getContractFactory("RoyaltiChain");
    contract = await RoyaltiChain.deploy(
      [v1.address, v2.address, v3.address, v4.address],
      ["LMKN", "LMK Pencipta", "DJKI", "Platform Musik"]
    );
    await contract.waitForDeployment();

    await contract.grantRole(await contract.CREATOR_ROLE(), creator1.address);
    await contract.grantRole(await contract.COMMERCIAL_ROLE(), commercial.address);
  });

  it("1. Registrasi Lagu & Konsensus Pengesahan Validator (>50% Quorum PoA)", async function () {
    const contractHash = ethers.keccak256(ethers.toUtf8Bytes("Kontrak_Kerjasama_Lagu_001.pdf"));

    const txReg = await contract.connect(creator1).registerSong(
      "Senja di Serpong",
      "ID-A01-26-00001",
      contractHash,
      [creator1.address, creator2.address],
      [7000, 3000] // 70% Pencipta, 30% Penerbit
    );
    const receiptReg = await txReg.wait();
    console.log("   [GAS] registerSong:", receiptReg.gasUsed.toString());

    // 2 dari 4 validator (50%) -> Belum sah (harus > 50%)
    await contract.connect(v1).approveSong(1);
    await contract.connect(v2).approveSong(1);
    expect((await contract.songs(1)).isApproved).to.equal(false);

    // Validator ke-3 (75% > 50%) -> Sah!
    const txApp = await contract.connect(v3).approveSong(1);
    const receiptApp = await txApp.wait();
    console.log("   [GAS] approveSong:", receiptApp.gasUsed.toString());
    expect((await contract.songs(1)).isApproved).to.equal(true);
  });

  it("2. Pembayaran Lisensi Komersial & Distribusi Otomatis Sesuai Split", async function () {
    const contractHash = ethers.keccak256(ethers.toUtf8Bytes("Kontrak_002.pdf"));
    await contract.connect(creator1).registerSong(
      "Nada Nusantara",
      "ID-A01-26-00002",
      contractHash,
      [creator1.address, creator2.address],
      [6000, 4000]
    );
    await contract.connect(v1).approveSong(1);
    await contract.connect(v2).approveSong(1);
    await contract.connect(v3).approveSong(1);

    const payment = ethers.parseEther("1.0");
    const txPay = await contract.connect(commercial).payCommercialLicense(1, { value: payment });
    const receiptPay = await txPay.wait();
    console.log("   [GAS] payCommercialLicense:", receiptPay.gasUsed.toString());

    expect(await contract.claimableRoyalty(creator1.address)).to.equal(ethers.parseEther("0.6"));
    expect(await contract.claimableRoyalty(creator2.address)).to.equal(ethers.parseEther("0.4"));

    const txWithdraw = await contract.connect(creator1).withdrawRoyalty();
    const receiptWithdraw = await txWithdraw.wait();
    console.log("   [GAS] withdrawRoyalty:", receiptWithdraw.gasUsed.toString());
    expect(await contract.claimableRoyalty(creator1.address)).to.equal(0n);
  });

  it("3. Mitigasi Stream Bot dengan Merkle Root & Verifikasi Klaim", async function () {
    const batchId = 1;
    const songId = 1;
    const validAmount = ethers.parseEther("0.5");

    // Leaf valid hasil cek silang off-chain
    const leafValid = ethers.solidityPackedKeccak256(
      ["uint256", "uint256", "address", "uint256"],
      [batchId, songId, creator1.address, validAmount]
    );
    const leafOther = ethers.solidityPackedKeccak256(
      ["uint256", "uint256", "address", "uint256"],
      [batchId, 2, creator2.address, ethers.parseEther("0.5")]
    );

    const tree = new MerkleTree([leafValid, leafOther], keccak256, { sortPairs: true });
    const root = tree.getHexRoot();
    const proof = tree.getHexProof(leafValid);

    const txBatch = await contract.connect(v1).proposeUsageBatch(root, { value: ethers.parseEther("1.0") });
    console.log("   [GAS] proposeUsageBatch:", (await txBatch.wait()).gasUsed.toString());

    await contract.connect(v2).approveUsageBatch(batchId);
    await contract.connect(v3).approveUsageBatch(batchId);

    // Simulasi serangan manipulasi jumlah stream (stream bot) oleh attacker
    await expect(
      contract.connect(attacker).claimFromBatch(batchId, songId, ethers.parseEther("0.9"), proof)
    ).to.be.revertedWith("Merkle Proof tidak valid / indikasi stream bot");

    // Klaim valid oleh creator1 berhasil
    const txClaim = await contract.connect(creator1).claimFromBatch(batchId, songId, validAmount, proof);
    console.log("   [GAS] claimFromBatch:", (await txClaim.wait()).gasUsed.toString());
    expect(await contract.claimableRoyalty(creator1.address)).to.equal(validAmount);
  });

  it("4. Mitigasi Validator Jahat / Kolusi: Pencabutan Otoritas via Konsensus >50%", async function () {
    // v4 bertindak jahat; v1, v2, v3 melakukan voting pencabutan (3 dari 4 = 75% > 50%)
    await contract.connect(v1).voteRevokeValidator(v4.address);
    await contract.connect(v2).voteRevokeValidator(v4.address);
    await contract.connect(v3).voteRevokeValidator(v4.address);

    const VALIDATOR_ROLE = await contract.VALIDATOR_ROLE();
    expect(await contract.hasRole(VALIDATOR_ROLE, v4.address)).to.equal(false);

    // v4 yang sudah dicabut mencoba mengesahkan lagu -> Ditolak!
    await expect(contract.connect(v4).approveSong(1)).to.be.reverted;
  });
});