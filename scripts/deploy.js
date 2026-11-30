const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [deployer, v1, v2, v3, v4, creator, commercial] = await hre.ethers.getSigners();

  console.log("Deploying RoyaltiChain dengan akun admin:", deployer.address);

  const validators = [v1.address, v2.address, v3.address, v4.address];
  const institutions = ["LMKN", "LMK Pencipta", "DJKI", "Platform Musik"];

  const RoyaltiChain = await hre.ethers.getContractFactory("RoyaltiChain");
  const contract = await RoyaltiChain.deploy(validators, institutions);
  await contract.waitForDeployment();

  const contractAddress = await contract.getAddress();
  console.log("RoyaltiChain berhasil di-deploy ke:", contractAddress);

  const CREATOR_ROLE = await contract.CREATOR_ROLE();
  const COMMERCIAL_ROLE = await contract.COMMERCIAL_ROLE();

  await (await contract.grantRole(CREATOR_ROLE, creator.address)).wait();
  await (await contract.grantRole(COMMERCIAL_ROLE, commercial.address)).wait();

  console.log("--------------------------------------------------");
  console.log("AKUN DEMO UNTUK IMPORT KE METAMASK:");
  console.log("Admin      :", deployer.address);
  console.log("Validator 1:", v1.address, "(LMKN)");
  console.log("Validator 2:", v2.address, "(LMK Pencipta)");
  console.log("Validator 3:", v3.address, "(DJKI)");
  console.log("Validator 4:", v4.address, "(Platform Musik)");
  console.log("Creator    :", creator.address, "(Pencipta / Musisi)");
  console.log("Commercial :", commercial.address, "(Kafe / Hotel / Radio)");
  console.log("--------------------------------------------------");

  const artifact = await hre.artifacts.readArtifact("RoyaltiChain");
  const frontendDir = path.join(__dirname, "..", "frontend", "src");
  if (!fs.existsSync(frontendDir)) {
    fs.mkdirSync(frontendDir, { recursive: true });
  }

  fs.writeFileSync(
    path.join(frontendDir, "contractData.json"),
    JSON.stringify({ address: contractAddress, abi: artifact.abi }, null, 2)
  );
  console.log("ABI & Address tersimpan ke frontend/src/contractData.json");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});