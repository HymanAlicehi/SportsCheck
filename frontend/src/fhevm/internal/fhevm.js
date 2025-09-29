import { RelayerSDKLoader, isFhevmWindowType } from "./RelayerSDKLoader";
import { publicKeyStorageGet, publicKeyStorageSet } from "./PublicKeyStorage";
import { JsonRpcProvider, isAddress } from "ethers";

function throwFhevmError(code, message, cause) {
  const e = new Error(message);
  e.code = code;
  if (cause) e.cause = cause;
  throw e;
}

async function getChainId(providerOrUrl) {
  if (typeof providerOrUrl === "string") {
    const provider = new JsonRpcProvider(providerOrUrl);
    return Number((await provider.getNetwork()).chainId);
  }
  const chainId = await providerOrUrl.request({ method: "eth_chainId" });
  return Number.parseInt(chainId, 16);
}

async function getWeb3Client(rpcUrl) {
  const rpc = new JsonRpcProvider(rpcUrl);
  try {
    const version = await rpc.send("web3_clientVersion", []);
    return version;
  } finally {
    rpc.destroy();
  }
}

async function getFHEVMRelayerMetadata(rpcUrl) {
  const rpc = new JsonRpcProvider(rpcUrl);
  try {
    const version = await rpc.send("fhevm_relayer_metadata", []);
    return version;
  } finally {
    rpc.destroy();
  }
}

async function tryFetchFHEVMHardhatNodeRelayerMetadata(rpcUrl) {
  const version = await getWeb3Client(rpcUrl);
  if (typeof version !== "string" || !version.toLowerCase().includes("hardhat")) {
    return undefined;
  }
  try {
    const metadata = await getFHEVMRelayerMetadata(rpcUrl);
    if (!metadata || typeof metadata !== "object") return undefined;
    if (!("ACLAddress" in metadata) || typeof metadata.ACLAddress !== "string" || !metadata.ACLAddress.startsWith("0x")) return undefined;
    if (!("InputVerifierAddress" in metadata) || typeof metadata.InputVerifierAddress !== "string" || !metadata.InputVerifierAddress.startsWith("0x")) return undefined;
    if (!("KMSVerifierAddress" in metadata) || typeof metadata.KMSVerifierAddress !== "string" || !metadata.KMSVerifierAddress.startsWith("0x")) return undefined;
    return metadata;
  } catch {
    return undefined;
  }
}

async function resolve(providerOrUrl, mockChains) {
  const chainId = await getChainId(providerOrUrl);
  let rpcUrl = typeof providerOrUrl === "string" ? providerOrUrl : undefined;
  const _mockChains = { 31337: "http://localhost:8545", ...(mockChains ?? {}) };
  if (Object.hasOwn(_mockChains, chainId)) {
    if (!rpcUrl) rpcUrl = _mockChains[chainId];
    return { isMock: true, chainId, rpcUrl };
  }
  return { isMock: false, chainId, rpcUrl };
}

function checkIsAddress(a) {
  return typeof a === "string" && isAddress(a);
}

export const createFhevmInstance = async ({ provider, mockChains, signal, onStatusChange }) => {
  const throwIfAborted = () => {
    if (signal.aborted) {
      const e = new Error("FHEVM operation was cancelled");
      e.name = "FhevmAbortError";
      throw e;
    }
  };
  const notify = (status) => onStatusChange && onStatusChange(status);

  const { isMock, rpcUrl } = await resolve(provider, mockChains);

  if (isMock) {
    const meta = await tryFetchFHEVMHardhatNodeRelayerMetadata(rpcUrl);
    if (meta) {
      notify?.("creating");
      const { fhevmMockCreateInstance } = await import("./mock/fhevmMock");
      const instance = await fhevmMockCreateInstance({ rpcUrl, chainId: await getChainId(provider), metadata: meta });
      throwIfAborted();
      return instance;
    }
  }

  throwIfAborted();

  if (!isFhevmWindowType(window, console.log)) {
    notify?.("sdk-loading");
    const loader = new RelayerSDKLoader({ trace: console.log });
    await loader.load();
    throwIfAborted();
    notify?.("sdk-loaded");
  }

  if (window.relayerSDK.__initialized__ !== true) {
    notify?.("sdk-initializing");
    const ok = await window.relayerSDK.initSDK();
    if (!ok) throwFhevmError("SDK_INIT_FAILED", "initSDK failed");
    window.relayerSDK.__initialized__ = true;
    throwIfAborted();
    notify?.("sdk-initialized");
  }

  const relayerSDK = window.relayerSDK;
  const aclAddress = relayerSDK.SepoliaConfig.aclContractAddress;
  if (!checkIsAddress(aclAddress)) throw new Error(`Invalid address: ${aclAddress}`);

  const pub = await publicKeyStorageGet(aclAddress);
  throwIfAborted();

  const config = {
    ...relayerSDK.SepoliaConfig,
    network: provider,
    publicKey: pub.publicKey,
    publicParams: pub.publicParams,
  };

  notify?.("creating");
  const instance = await relayerSDK.createInstance(config);

  await publicKeyStorageSet(
    aclAddress,
    instance.getPublicKey(),
    instance.getPublicParams(2048)
  );

  throwIfAborted();
  return instance;
};


