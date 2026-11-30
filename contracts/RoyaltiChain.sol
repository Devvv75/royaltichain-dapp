// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/**
 * @title RoyaltiChain
 * @author Boy Deviano (NIM: 2310101028) - Pradita University
 * @notice Sistem Distribusi Royalti Musik Transparan Berbasis Konsorsium Proof of Authority (PoA)
 */
contract RoyaltiChain is AccessControl, ReentrancyGuard {
    // =========================================================================
    // PEMETAAN AKTOR AF3 KE ROLE-BASED ACCESS CONTROL (RBAC)
    // =========================================================================
    // Validator Konsorsium: LMKN, LMK Pencipta, LMK Hak Terkait, DJKI, Platform Musik, Asosiasi Label
    bytes32 public constant VALIDATOR_ROLE = keccak256("VALIDATOR_ROLE");
    // Node Pengguna: Pencipta & Penerbit, Musisi & Label Indie
    bytes32 public constant CREATOR_ROLE = keccak256("CREATOR_ROLE");
    // Node Komersial: Kafe, Hotel, Radio, Platform Pembayar Lisensi
    bytes32 public constant COMMERCIAL_ROLE = keccak256("COMMERCIAL_ROLE");
    // Node Pengawas & Penyalur: Auditor Independen & Bank Penyalur
    bytes32 public constant AUDITOR_ROLE = keccak256("AUDITOR_ROLE");

    uint256 public validatorCount;
    uint256 public songCount;
    uint256 public batchCount;
    uint256 public lastBatchTimestamp;
    uint256 public constant BATCH_COOLDOWN = 60 seconds; // Mitigasi DoS / spam laporan

    struct SplitShare {
        address recipient;
        uint256 basisPoints; // Total wajib 10000 (100.00%)
    }

    struct Song {
        uint256 id;
        string title;
        string isrc;              // International Standard Recording Code
        bytes32 contractHash;     // Hash dokumen kontrak off-chain (Mitigasi kebocoran data)
        address registrant;
        uint256 registeredAt;
        uint256 approvalCount;
        bool isApproved;
        uint256 totalPoolWei;
    }

    struct UsageBatch {
        uint256 batchId;
        bytes32 merkleRoot;       // Merkle Root laporan streaming (Mitigasi stream bot)
        uint256 totalAmountWei;
        address submittedBy;
        uint256 timestamp;
        uint256 approvalCount;
        bool isFinalized;
    }

    mapping(uint256 => Song) public songs;
    mapping(uint256 => SplitShare[]) private songSplits;
    mapping(uint256 => mapping(address => bool)) public songValidatorApproved;

    mapping(uint256 => UsageBatch) public usageBatches;
    mapping(uint256 => mapping(address => bool)) public batchValidatorApproved;
    mapping(uint256 => mapping(address => bool)) public hasClaimedBatch;

    // Proposal pencabutan validator jahat (Mitigasi kolusi / kompromi validator)
    mapping(address => uint256) public revokeVotes;
    mapping(address => mapping(address => bool)) public hasVotedRevoke;

    // Saldo royalti yang siap ditarik masing-masing pemegang hak
    mapping(address => uint256) public claimableRoyalty;

    // =========================================================================
    // EVENTS (AUDIT TRAIL TRANSPARAN)
    // =========================================================================
    event ValidatorAdded(address indexed validator, string institution);
    event ValidatorRevoked(address indexed validator, uint256 votes);
    event SongRegistered(uint256 indexed songId, string title, string isrc, bytes32 contractHash);
    event SongApproved(uint256 indexed songId, address indexed validator, bool finalized);
    event UsageBatchProposed(uint256 indexed batchId, bytes32 merkleRoot, uint256 totalAmountWei, address indexed proposer);
    event UsageBatchFinalized(uint256 indexed batchId, bytes32 merkleRoot);
    event DirectLicensePaid(uint256 indexed songId, address indexed payer, uint256 amountWei);
    event RoyaltyClaimed(address indexed recipient, uint256 amountWei);

    constructor(address[] memory initialValidators, string[] memory institutions) {
        require(initialValidators.length >= 3, "Konsorsium PoA minimal 3 validator");
        require(initialValidators.length == institutions.length, "Panjang array tidak cocok");

        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);

        for (uint256 i = 0; i < initialValidators.length; i++) {
            _grantRole(VALIDATOR_ROLE, initialValidators[i]);
            validatorCount++;
            emit ValidatorAdded(initialValidators[i], institutions[i]);
        }
    }

    // =========================================================================
    // 1. TATA KELOLA VALIDATOR & MITIGASI KOLUSI (>50% QUORUM PoA)
    // =========================================================================
    function addValidator(address newValidator, string calldata institution) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(!hasRole(VALIDATOR_ROLE, newValidator), "Sudah menjadi validator");
        _grantRole(VALIDATOR_ROLE, newValidator);
        validatorCount++;
        emit ValidatorAdded(newValidator, institution);
    }

    /**
     * @notice Mencabut otoritas validator yang terdeteksi jahat/diretas melalui konsensus >50%
     */
    function voteRevokeValidator(address targetValidator) external onlyRole(VALIDATOR_ROLE) {
        require(hasRole(VALIDATOR_ROLE, targetValidator), "Target bukan validator aktif");
        require(targetValidator != msg.sender, "Tidak bisa mem-vote diri sendiri");
        require(!hasVotedRevoke[targetValidator][msg.sender], "Sudah memberikan suara");

        hasVotedRevoke[targetValidator][msg.sender] = true;
        revokeVotes[targetValidator]++;

        // Syarat keamanan PoA: > 50% validator aktif menyetujui
        if (revokeVotes[targetValidator] * 2 > validatorCount) {
            _revokeRole(VALIDATOR_ROLE, targetValidator);
            validatorCount--;
            emit ValidatorRevoked(targetValidator, revokeVotes[targetValidator]);
        }
    }

    // =========================================================================
    // 2. REGISTRASI KARYA & BUKTI KEPEMILIKAN IMMUTABLE
    // =========================================================================
    function registerSong(
        string calldata title,
        string calldata isrc,
        bytes32 contractHash,
        address[] calldata recipients,
        uint256[] calldata basisPoints
    ) external onlyRole(CREATOR_ROLE) returns (uint256) {
        require(bytes(title).length > 0 && bytes(isrc).length > 0, "Metadata lagu wajib diisi");
        require(contractHash != bytes32(0), "Hash kontrak off-chain wajib ada");
        require(recipients.length > 0 && recipients.length == basisPoints.length, "Data split tidak valid");

        uint256 totalBps = 0;
        for (uint256 i = 0; i < recipients.length; i++) {
            require(recipients[i] != address(0), "Alamat penerima tidak valid");
            require(basisPoints[i] > 0, "Persentase harus > 0");
            totalBps += basisPoints[i];
        }
        require(totalBps == 10000, "Total pembagian royalti harus 100% (10000 bps)");

        songCount++;
        songs[songCount] = Song({
            id: songCount,
            title: title,
            isrc: isrc,
            contractHash: contractHash,
            registrant: msg.sender,
            registeredAt: block.timestamp,
            approvalCount: 0,
            isApproved: false,
            totalPoolWei: 0
        });

        for (uint256 i = 0; i < recipients.length; i++) {
            songSplits[songCount].push(SplitShare(recipients[i], basisPoints[i]));
        }

        emit SongRegistered(songCount, title, isrc, contractHash);
        return songCount;
    }

    /**
     * @notice Pengesahan lagu oleh Validator konsorsium (membutuhkan >50% suara validator)
     */
    function approveSong(uint256 songId) external onlyRole(VALIDATOR_ROLE) {
        Song storage song = songs[songId];
        require(song.id != 0, "Lagu tidak ditemukan");
        require(!song.isApproved, "Lagu sudah disahkan");
        require(!songValidatorApproved[songId][msg.sender], "Validator sudah menyetujui");

        songValidatorApproved[songId][msg.sender] = true;
        song.approvalCount++;

        if (song.approvalCount * 2 > validatorCount) {
            song.isApproved = true;
        }

        emit SongApproved(songId, msg.sender, song.isApproved);
    }

    // =========================================================================
    // 3. PEMBAYARAN LISENSI KOMERSIAL (KAFE, HOTEL, RADIO) & SPLIT OTOMATIS
    // =========================================================================
    function payCommercialLicense(uint256 songId) external payable onlyRole(COMMERCIAL_ROLE) {
        Song storage song = songs[songId];
        require(song.isApproved, "Lagu belum disahkan konsorsium");
        require(msg.value > 0, "Nominal royalti harus > 0");

        song.totalPoolWei += msg.value;

        SplitShare[] memory splits = songSplits[songId];
        for (uint256 i = 0; i < splits.length; i++) {
            uint256 shareAmount = (msg.value * splits[i].basisPoints) / 10000;
            claimableRoyalty[splits[i].recipient] += shareAmount;
        }

        emit DirectLicensePaid(songId, msg.sender, msg.value);
    }

    // =========================================================================
    // 4. LAPORAN STREAMING MERKLE ROOT (ANTI-STREAM BOT & EFISIENSI GAS)
    // =========================================================================
    function proposeUsageBatch(bytes32 merkleRoot) external payable onlyRole(VALIDATOR_ROLE) {
        require(block.timestamp >= lastBatchTimestamp + BATCH_COOLDOWN, "Rate limit aktif: tunggu cooldown");
        require(merkleRoot != bytes32(0), "Merkle root tidak boleh kosong");
        require(msg.value > 0, "Dana distribusi batch harus disertakan");

        lastBatchTimestamp = block.timestamp;
        batchCount++;

        usageBatches[batchCount] = UsageBatch({
            batchId: batchCount,
            merkleRoot: merkleRoot,
            totalAmountWei: msg.value,
            submittedBy: msg.sender,
            timestamp: block.timestamp,
            approvalCount: 1,
            isFinalized: false
        });

        batchValidatorApproved[batchCount][msg.sender] = true;
        emit UsageBatchProposed(batchCount, merkleRoot, msg.value, msg.sender);
    }

    /**
     * @notice Cek silang laporan antar validator; batch sah jika >50% validator menyetujui
     */
    function approveUsageBatch(uint256 batchId) external onlyRole(VALIDATOR_ROLE) {
        UsageBatch storage batch = usageBatches[batchId];
        require(batch.batchId != 0, "Batch tidak ditemukan");
        require(!batch.isFinalized, "Batch sudah final");
        require(!batchValidatorApproved[batchId][msg.sender], "Sudah menyetujui batch ini");

        batchValidatorApproved[batchId][msg.sender] = true;
        batch.approvalCount++;

        if (batch.approvalCount * 2 > validatorCount) {
            batch.isFinalized = true;
            emit UsageBatchFinalized(batchId, batch.merkleRoot);
        }
    }

    /**
     * @notice Pencipta memverifikasi & mengklaim royalti streaming menggunakan Merkle Proof
     */
    function claimFromBatch(
        uint256 batchId,
        uint256 songId,
        uint256 amountWei,
        bytes32[] calldata merkleProof
    ) external nonReentrant {
        UsageBatch storage batch = usageBatches[batchId];
        require(batch.isFinalized, "Batch belum difinalisasi konsorsium");
        require(!hasClaimedBatch[batchId][msg.sender], "Sudah diklaim untuk batch ini");

        // Verifikasi bukti kriptografis bahwa data stream valid & lolos cek silang
        bytes32 leaf = keccak256(abi.encodePacked(batchId, songId, msg.sender, amountWei));
        require(MerkleProof.verify(merkleProof, batch.merkleRoot, leaf), "Merkle Proof tidak valid / indikasi stream bot");

        hasClaimedBatch[batchId][msg.sender] = true;
        claimableRoyalty[msg.sender] += amountWei;
    }

    // =========================================================================
    // 5. PENARIKAN ROYALTI (PULL-PAYMENT PATTERN - AMAN DARI REENTRANCY)
    // =========================================================================
    function withdrawRoyalty() external nonReentrant {
        uint256 amount = claimableRoyalty[msg.sender];
        require(amount > 0, "Tidak ada saldo royalti untuk ditarik");

        claimableRoyalty[msg.sender] = 0;
        (bool success, ) = payable(msg.sender).call{value: amount}("");
        require(success, "Transfer dana gagal");

        emit RoyaltyClaimed(msg.sender, amount);
    }

    // =========================================================================
    // VIEW FUNCTIONS UNTUK AUDITOR INDEPENDEN & FRONTEND
    // =========================================================================
    function getSongSplits(uint256 songId) external view returns (SplitShare[] memory) {
        return songSplits[songId];
    }
}