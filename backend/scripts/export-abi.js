const fs = require("fs");
const path = require("path");

function copyABI() {
  const artifactsDir = path.join(__dirname, "..", "artifacts", "contracts", "SportsCheck.sol");
  const src = path.join(artifactsDir, "SportsCheck.json");
  if (!fs.existsSync(src)) {
    console.error("Artifacts not found. Run `npm run compile` first.");
    process.exit(1);
  }
  const json = JSON.parse(fs.readFileSync(src, "utf-8"));
  const outDir = path.join(__dirname, "..", "abi");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "SportsCheckABI.json"), JSON.stringify(json.abi, null, 2));
  // also export to frontend src/abi for vite app consumption
  const frontOutDir = path.join(__dirname, "..", "..", "frontend", "src", "abi");
  fs.mkdirSync(frontOutDir, { recursive: true });
  fs.writeFileSync(path.join(frontOutDir, "SportsCheckABI.json"), JSON.stringify(json.abi, null, 2));
  console.log("ABI exported to abi/SportsCheckABI.json");
}

copyABI();


