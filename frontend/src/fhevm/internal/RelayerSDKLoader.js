import { SDK_CDN_URL } from "./constants";

export class RelayerSDKLoader {
  constructor(options = {}) {
    this._trace = options.trace;
  }

  isLoaded() {
    if (typeof window === "undefined") return false;
    return isFhevmWindowType(window, this._trace);
  }

  load() {
    if (typeof window === "undefined") {
      return Promise.reject(new Error("RelayerSDKLoader: browser only"));
    }

    if ("relayerSDK" in window) {
      if (!isFhevmRelayerSDKType(window.relayerSDK, this._trace)) {
        throw new Error("RelayerSDKLoader: Unable to load FHEVM Relayer SDK");
      }
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${SDK_CDN_URL}"]`);
      if (existing) {
        if (!isFhevmWindowType(window, this._trace)) {
          reject(new Error("RelayerSDKLoader: window.relayerSDK invalid"));
        }
        resolve();
        return;
      }

      const script = document.createElement("script");
      script.src = SDK_CDN_URL;
      script.type = "text/javascript";
      script.async = true;
      script.onload = () => {
        if (!isFhevmWindowType(window, this._trace)) {
          reject(new Error("RelayerSDKLoader: relayerSDK invalid after load"));
        }
        resolve();
      };
      script.onerror = () =>
        reject(new Error(`RelayerSDKLoader: Failed to load ${SDK_CDN_URL}`));

      document.head.appendChild(script);
    });
  }
}

function isFhevmRelayerSDKType(o, trace) {
  if (typeof o === "undefined") {
    trace?.("relayerSDK is undefined");
    return false;
  }
  if (o === null || typeof o !== "object") return false;
  if (typeof o.initSDK !== "function") return false;
  if (typeof o.createInstance !== "function") return false;
  if (typeof o.SepoliaConfig !== "object") return false;
  return true;
}

export function isFhevmWindowType(win, trace) {
  if (typeof win === "undefined" || win === null || typeof win !== "object") {
    trace?.("window invalid");
    return false;
  }
  if (!("relayerSDK" in win)) return false;
  return isFhevmRelayerSDKType(win.relayerSDK, trace);
}


