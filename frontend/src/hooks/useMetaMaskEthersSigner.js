import { ethers } from "ethers";
import { useEffect, useRef, useState } from "react";

export function useMetaMaskEthersSigner({ initialMockChains } = {}) {
  const [provider, setProvider] = useState();
  const [chainId, setChainId] = useState();
  const [accounts, setAccounts] = useState();
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState();
  const [ethersSigner, setEthersSigner] = useState();
  const [ethersBrowserProvider, setEthersBrowserProvider] = useState();
  const [ethersReadonlyProvider, setEthersReadonlyProvider] = useState();

  const chainIdRef = useRef();
  const ethersSignerRef = useRef();

  const sameChain = useRef((c) => c === chainIdRef.current);
  const sameSigner = useRef((s) => s === ethersSignerRef.current);

  const connect = async () => {
    if (!window.ethereum) {
      setError(new Error("MetaMask not found"));
      return;
    }
    try {
      const bp = new ethers.BrowserProvider(window.ethereum);
      await bp.send("eth_requestAccounts", []);
      const s = await bp.getSigner();
      setProvider(window.ethereum);
      const network = await bp.getNetwork();
      setChainId(Number(network.chainId));
      setAccounts([await s.getAddress()]);
      setIsConnected(true);
      ethersSignerRef.current = s;
      setEthersSigner(s);
      setEthersBrowserProvider(bp);

      let rop = bp;
      const rpcUrl = initialMockChains?.[Number(network.chainId)];
      if (rpcUrl) {
        rop = new ethers.JsonRpcProvider(rpcUrl);
      }
      setEthersReadonlyProvider(rop);
    } catch (e) {
      setError(e);
    }
  };

  useEffect(() => {
    chainIdRef.current = chainId;
  }, [chainId]);

  return {
    provider,
    chainId,
    accounts,
    isConnected,
    error,
    connect,
    sameChain,
    sameSigner,
    ethersBrowserProvider,
    ethersReadonlyProvider,
    ethersSigner,
    initialMockChains,
  };
}


