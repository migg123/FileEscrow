import { readFileSync } from "node:fs";
import { JsonRpcProvider, Wallet, Contract } from "ethers";
import { Store } from "./store";
import { createService } from "./app";

const info = JSON.parse(readFileSync("web/public/deployment.json", "utf8"));
const dir = ".runtime/" + info.verifier;
const provider = new JsonRpcProvider(info.rpc);
const wallet = new Wallet(readFileSync(dir + "/wallet.key", "utf8"), provider);
const contract = new Contract(info.address, info.abi, wallet);
if (
  (await provider.getNetwork()).chainId !== BigInt(info.chainId) ||
  (await contract.verifier()) !== wallet.address
)
  throw new Error(
    "Sai mạng hoặc sai ví xác minh. Kiểm tra lại phiên triển khai.",
  );
const store = new Store(dir + "/files.sqlite");
const service = createService(
  contract,
  store,
  `FileEscrow | chain ${info.chainId} | ${info.address} | ${wallet.address}`,
);
service.app.listen(3001, "127.0.0.1", () =>
  console.log("API http://127.0.0.1:3001"),
);
async function recover() {
  try {
    await service.recover();
  } finally {
    setTimeout(recover, 5000);
  }
}
await recover();
