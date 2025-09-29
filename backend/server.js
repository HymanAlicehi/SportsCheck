require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { ethers } = require("ethers");
const fs = require("fs");
const path = require("path");

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3001;

// 加载 ABI 与地址
const abiPath = path.join(__dirname, "abi", "SportsCheckABI.json");
const NETWORK = process.env.NETWORK || "localhost";
const deploymentsPath = path.join(__dirname, "deployments", `${NETWORK}.json`);

let provider, wallet, contract;

async function init() {
  const rpcUrl = process.env.RPC_URL || "http://127.0.0.1:8545";
  provider = new ethers.JsonRpcProvider(rpcUrl);
  const pk = process.env.PRIVATE_KEY;
  wallet = pk ? new ethers.Wallet(pk, provider) : (await provider.getSigner?.(0)) || null;

  const abi = JSON.parse(fs.readFileSync(abiPath, "utf-8"));
  const address = process.env.CONTRACT_ADDRESS || JSON.parse(fs.readFileSync(deploymentsPath, "utf-8")).SportsCheck;
  contract = new ethers.Contract(address, abi, wallet || provider);

  console.log("Backend connected to contract:", address);

  // 监听事件（可选）
  contract.on("ActivityRecorded", (user, activityHash, ts, dayIndex, streak) => {
    console.log("ActivityRecorded", user, activityHash, Number(ts), Number(dayIndex), Number(streak));
  });
  contract.on("AchievementMinted", (user, atype, tokenId) => {
    console.log("AchievementMinted", user, Number(atype), Number(tokenId));
  });
}

// 代用户写入（仅在后端持有 owner 私钥情况下使用）
app.post("/api/record", async (req, res) => {
  try {
    const { user, hash } = req.body;
    if (!hash) return res.status(400).json({ error: "hash required" });
    if (!wallet) return res.status(400).json({ error: "wallet not configured" });
    const tx = user
      ? await contract.recordActivityFor(user, hash)
      : await contract.recordActivity(hash);
    await tx.wait();
    res.json({ ok: true, tx: tx.hash });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// 管理员铸造任意成就
app.post("/api/mint", async (req, res) => {
  try {
    const { user, metadataURI } = req.body;
    if (!user || !metadataURI) return res.status(400).json({ error: "user & metadataURI required" });
    if (!wallet) return res.status(400).json({ error: "wallet not configured" });
    const tx = await contract.mintAchievement(user, metadataURI);
    const receipt = await tx.wait();
    res.json({ ok: true, tx: tx.hash, blockNumber: receipt.blockNumber });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/streak/:addr", async (req, res) => {
  try {
    const streak = await contract.getUserStreak(req.params.addr);
    res.json({ streak: Number(streak) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/activities/:addr", async (req, res) => {
  try {
    const addr = req.params.addr;
    const count = await contract.getActivityCount(addr);
    const total = Number(count);
    const records = [];
    for (let i = 0; i < total; i++) {
      const [hash, ts] = await contract.getActivityByIndex(addr, i);
      records.push({ hash, timestamp: Number(ts) });
    }
    res.json({ total, records });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/address", (req, res) => {
  try {
    const address = JSON.parse(fs.readFileSync(deploymentsPath, "utf-8")).SportsCheck;
    res.json({ address });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/abi", (req, res) => {
  try {
    const abi = JSON.parse(fs.readFileSync(abiPath, "utf-8"));
    res.json(abi);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 额外提供 FHE 相关：返回密文 streak 句柄（供调试）
app.get("/api/streak-handle/:addr", async (req, res) => {
  try {
    const handle = await contract.getUserStreakHandle(req.params.addr);
    res.json({ handle });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/tokens/:addr", async (req, res) => {
  try {
    const addr = req.params.addr;
    const ids = await contract.tokensOfOwner(addr);
    const tokenIds = ids.map((b) => Number(b));
    const items = [];
    for (let i = 0; i < tokenIds.length; i++) {
      const id = tokenIds[i];
      const uri = await contract.tokenURI(id);
      items.push({ tokenId: id, tokenURI: uri });
    }
    res.json({ items });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

init().then(() => {
  app.listen(PORT, () => console.log(`Backend listening on :${PORT}`));
});


