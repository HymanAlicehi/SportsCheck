const { ethers } = require("hardhat");
const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying with:", deployer.address);

  const SportsCheck = await ethers.getContractFactory("SportsCheck");
  const contract = await SportsCheck.deploy(deployer.address);
  await contract.waitForDeployment();
  const address = await contract.getAddress();
  console.log("Network:", hre.network.name);
  console.log("SportsCheck deployed:", address);

  // 设置默认成就URI（可选）
  const tx = await contract.setAchievementURI(1, "data:application/json;utf8,{\"name\":\"7-Day Streak\",\"description\":\"连续7天运动打卡\"}");
  await tx.wait();

  // 写部署地址（按网络名区分文件）
  const outDir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(outDir, { recursive: true });
  const filename = `${hre.network.name}.json`;
  fs.writeFileSync(path.join(outDir, filename), JSON.stringify({ SportsCheck: address }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});


