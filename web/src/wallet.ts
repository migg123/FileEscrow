import {
  BrowserProvider,
  Contract,
  type Eip1193Provider,
  type InterfaceAbi,
} from "ethers";

interface WalletProvider extends Eip1193Provider {
  on(event: string, callback: () => void): void;
  removeListener(event: string, callback: () => void): void;
}
declare global {
  interface Window {
    ethereum?: WalletProvider;
  }
}
export async function connect() {
  const wallet = window.ethereum;
  if (!wallet) throw new Error("Hãy mở trang bằng trình duyệt có MetaMask.");
  const response = await fetch("/deployment.json", { cache: "no-store" });
  if (!response.ok || !response.headers.get("content-type")?.includes("json"))
    throw new Error("Cần chạy npm run deploy trước.");
  const info: { address: string; abi: InterfaceAbi; verifier: string } =
    await response.json();
  const chainId = "0x7a69";
  if ((await wallet.request({ method: "eth_chainId" })) !== chainId) {
    try {
      await wallet.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId }],
      });
    } catch (e) {
      if ((e as { code: number }).code !== 4902) throw e;
      await wallet.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId,
            chainName: "Anvil local",
            rpcUrls: ["http://127.0.0.1:8545"],
            nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          },
        ],
      });
    }
  }
  await wallet.request({ method: "eth_requestAccounts" });
  const provider = new BrowserProvider(wallet);
  if ((await provider.getNetwork()).chainId !== 31337n)
    throw new Error("Hãy chọn mạng Anvil 31337.");
  const signer = await provider.getSigner();
  const contract = new Contract(info.address, info.abi, signer);
  if ((await provider.getCode(info.address)) === "0x")
    throw new Error("Thiếu hợp đồng trên mạng hiện tại. Kiểm tra RPC Anvil, chạy npm run deploy rồi khởi động lại API.");
  if ((await contract.verifier()) !== info.verifier)
    throw new Error("Phiên triển khai đã thay đổi.");
  return { signer, contract };
}
export type Session = Awaited<ReturnType<typeof connect>>;
export async function transfer(
  session: Session,
  id: string,
  action: "download" | "upload",
  file?: File,
) {
  const url = "/api/orders/" + id;
  async function checked(path: string, init: RequestInit) {
    const res = await fetch(url + path, { method: "POST", ...init });
    if (!res.ok) {
      const info = await res.json().catch(() => ({}));
      throw new Error(info.error || "Dịch vụ giao tệp chưa sẵn sàng.");
    }
    return res;
  }
  const { message, nonce } = await (
    await checked("/challenge/" + action, {})
  ).json();
  const signature = await session.signer.signMessage(message);
  return checked("/" + action, {
    headers: {
      "x-signature": signature,
      "x-nonce": nonce,
      "content-type": "application/octet-stream",
    },
    body: file,
  });
}
