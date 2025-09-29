require("dotenv").config();
require("@nomicfoundation/hardhat-toolbox");
require("@fhevm/hardhat-plugin");

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: "cancun"
    }
  },
  networks: {
    hardhat: {
      chainId: 31337
    },
    localhost: {
      url: process.env.LOCAL_RPC_URL || "http://127.0.0.1:8545"
    },
    ...(process.env.SEPOLIA_RPC_URL || process.env.RPC_URL
      ? {
          sepolia: {
            url: process.env.SEPOLIA_RPC_URL || process.env.RPC_URL,
            chainId: 11155111,
            accounts: process.env.MNEMONIC
              ? { mnemonic: process.env.MNEMONIC }
              : (process.env.PRIVATE_KEY ? [process.env.PRIVATE_KEY] : [])
          }
        }
      : {}),
    ...(process.env.RPC_URL
      ? {
          custom: {
            url: process.env.RPC_URL,
            accounts: process.env.MNEMONIC
              ? { mnemonic: process.env.MNEMONIC }
              : (process.env.PRIVATE_KEY ? [process.env.PRIVATE_KEY] : [])
          }
        }
      : {})
  },
  etherscan: {
    apiKey: process.env.ETHERSCAN_API_KEY || ""
  }
};


