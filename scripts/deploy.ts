import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { JsonRpcProvider, Wallet, parseEther } from "ethers";
import { deployEscrow } from "./contract";

const rpc = "http://127.0.0.1:8545";
const provider = new JsonRpcProvider(rpc);
const owner = await provider.getSigner(0);
const network = await provider.getNetwork();
if (network.chainId !== 31337n) throw new Error("Cần mạng Anvil 31337");
const manifest = "web/public/deployment.json";
if (existsSync(manifest)) {
  const { readFileSync } = await import("node:fs");
  const old = JSON.parse(readFileSync(manifest, "utf8"));
  if ((await provider.getCode(old.address)) !== "0x")
    throw new Error(
      "Đã có hợp đồng. Khởi động lại node để tạo phiên demo mới.",
    );
}
const verifier = Wallet.createRandom();
const { abi, contract } = await deployEscrow(owner, verifier.address);
await (
  await owner.sendTransaction({ to: verifier.address, value: parseEther("1") })
).wait();
const address = await contract.getAddress();
const dir = ".runtime/" + verifier.address;
mkdirSync(dir, { recursive: true });
writeFileSync(dir + "/wallet.key", verifier.privateKey, {
  mode: 0o600,
  flag: "wx",
});
mkdirSync("web/public", { recursive: true });
writeFileSync(
  manifest,
  JSON.stringify(
    { rpc, chainId: 31337, address, verifier: verifier.address, abi },
    null,
    2,
  ),
);
console.log(
  "FileEscrow:",
  address,
  "\nAlice (ví 0):",
  await owner.getAddress(),
  "\nBob (ví 1):",
  await (await provider.getSigner(1)).getAddress(),
);
