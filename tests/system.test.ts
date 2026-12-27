import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { spawn, type ChildProcess } from "node:child_process";
import { JsonRpcProvider, Contract, sha256, type JsonRpcSigner } from "ethers";
import { deployEscrow } from "../scripts/contract";
import { createService } from "../server/app";
import { Store } from "../server/store";

const fixture = Buffer.from([0, 255, 9, 13, 10, 128]);
const hash = sha256(fixture);
const price = 100000000000000000n;
const dir = mkdtempSync(join(tmpdir(), "file-escrow-"));
let chain: ChildProcess, provider: JsonRpcProvider;
let alice: JsonRpcSigner, bob: JsonRpcSigner, verifier: JsonRpcSigner;
let sale: Contract, purchase: Contract, verified: Contract;
let store: Store,
  service: ReturnType<typeof createService>,
  server: Server,
  url: string;
async function startService() {
  store = new Store(join(dir, "test.sqlite"));
  service = createService(
    verified,
    store,
    "test 31337 " + (await sale.getAddress()),
  );
  server = service.app.listen(0, "127.0.0.1");
  await once(server, "listening");
  url =
    "http://127.0.0.1:" +
    (server.address() as AddressInfo).port +
    "/api/orders/";
}
async function stopService() {
  await new Promise<void>((resolve, reject) =>
    server.close((e) => (e ? reject(e) : resolve())),
  );
  store.db.close();
}
before(async () => {
  chain = spawn("node_modules/@foundry-rs/anvil-win32-amd64/bin/anvil.exe", ["--port","18545","--host","127.0.0.1"]);
  await new Promise<void>((resolve,reject)=>{
    chain.once("error",reject);
    chain.once("exit",()=>reject(new Error("Anvil exited")));
    chain.stdout!.on("data",data=>{if(String(data).includes("Listening on")) resolve();});
  });
  provider = new JsonRpcProvider("http://127.0.0.1:18545", undefined, {
    cacheTimeout: -1,
  });
  [alice, bob, verifier] = await Promise.all(
    [0, 1, 2].map((i) => provider.getSigner(i)),
  );
  sale = (await deployEscrow(alice, verifier.address)).contract;
  purchase = sale.connect(bob) as Contract;
  verified = sale.connect(verifier) as Contract;
  await startService();
});
after(async () => {
  if (server?.listening) await stopService();
  provider?.destroy();
  chain?.kill();
  rmSync(dir, { recursive: true, force: true });
});
async function order(funded = true) {
  await (await sale.create(bob.address, price, hash, 600)).wait();
  const id = String(await sale.count());
  if (funded) await (await purchase.fund(id, { value: price })).wait();
  return id;
}
function post(id: string, path: string, init: RequestInit = {}) {
  return fetch(url + id + "/" + path, { ...init, method: "POST" });
}
async function headers(id: string, action: string, signer: JsonRpcSigner) {
  const res = await post(id, "challenge/" + action);
  assert.equal(res.status, 200);
  const { nonce, message } = await res.json();
  return {
    "x-nonce": nonce,
    "x-signature": await signer.signMessage(message),
    "content-type": "application/octet-stream",
  };
}
test("Đúng tệp, ghi có, giao đúng byte và rút đủ ETH đúng một lần", async () => {
  const id = await order();
  const prev = await sale.credit(alice.address);
  assert.equal(
    (
      await post(id, "upload", {
        headers: await headers(id, "upload", alice),
        body: fixture,
      })
    ).status,
    200,
  );
  assert.equal(await sale.credit(alice.address), prev + price);
  const proof = await headers(id, "download", bob);
  const res = await post(id, "download", { headers: proof });
  assert.equal(res.status, 200);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), fixture);
  assert.equal((await post(id, "download", { headers: proof })).status, 401);
  assert.equal(
    (
      await post(id, "download", {
        headers: await headers(id, "download", alice),
      })
    ).status,
    403,
  );
  const beforeEth = await provider.getBalance(alice.address);
  const receipt = await (await sale.withdraw()).wait();
  assert.equal(
    await provider.getBalance(alice.address),
    beforeEth + prev + price - BigInt(receipt.fee),
  );
  await assert.rejects(sale.withdraw());
  await assert.rejects(purchase.refund(id));
  await assert.rejects(verified.settle(id));
});
test("Ràng buộc đúng người mua, đúng giá, đúng trạng thái và đúng bên xác minh", async () => {
  const id = await order(false);
  assert.equal((await post(id, "challenge/download")).status, 409);
  await assert.rejects(sale.fund(id, { value: price }));
  await assert.rejects(purchase.fund(id, { value: price - 1n }));
  await (await purchase.fund(id, { value: price })).wait();
  await assert.rejects(purchase.fund(id, { value: price }));
  await assert.rejects(sale.settle(id));
  await assert.rejects(purchase.settle(id));
  await assert.rejects(purchase.refund(id));
  assert.equal((await post(id, "challenge/download")).status, 409);
  assert.equal(
    (
      await post(id, "upload", {
        headers: await headers(id, "upload", bob),
        body: fixture,
      })
    ).status,
    403,
  );
});
test("Đổi một byte bị từ chối, Alice được nộp lại", async () => {
  const id = await order(),
    wrong = Buffer.from(fixture);
  const prev = await sale.credit(alice.address);
  wrong[0] ^= 1;
  assert.equal(
    (
      await post(id, "upload", {
        headers: await headers(id, "upload", alice),
        body: wrong,
      })
    ).status,
    422,
  );
  assert.equal(store.file(id), undefined);
  assert.equal(await sale.credit(alice.address), prev);
  assert.equal((await sale.orders(id)).state, 1n);
  assert.equal(
    (
      await post(id, "upload", {
        headers: await headers(id, "upload", alice),
        body: fixture,
      })
    ).status,
    200,
  );
});
test("Tại deadline chỉ Bob hoàn tiền được, dù API đã dừng", async () => {
  const id = await order();
  const deadline = Number((await sale.orders(id)).deadline);
  await stopService();
  try {
    await provider.send("evm_setNextBlockTimestamp", [deadline]);
    await assert.rejects(
      verified.settle.staticCall(id, { blockTag: "pending" }),
    );
    const balance = await provider.getBalance(bob.address);
    const receipt = await (
      await purchase.refund(id, { gasLimit: 200000 })
    ).wait();
    assert.equal(
      (await provider.getBlock(receipt.blockNumber))!.timestamp,
      deadline,
    );
    assert.equal(
      await provider.getBalance(bob.address),
      balance + price - BigInt(receipt.fee),
    );
    assert.equal((await sale.orders(id)).state, 3n);
    await assert.rejects(purchase.refund(id));
    await assert.rejects(verified.settle(id));
  } finally {
    await startService();
  }
  assert.equal((await post(id, "challenge/download")).status, 409);
});
test("Khôi phục sau khi đã lưu tệp, trước và sau lúc thanh toán", async () => {
  const id = await order();
  store.save(id, hash, fixture);
  const prev = await sale.credit(alice.address);
  await stopService();
  await startService();
  await service.recover();
  assert.equal((await sale.orders(id)).state, 2n);
  await stopService();
  await startService();
  await service.recover();
  assert.equal(await sale.credit(alice.address), prev + price);
  const res = await post(id, "download", {
    headers: await headers(id, "download", bob),
  });
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), fixture);
});
test("Chữ ký bị ràng buộc vào mã đơn và thời gian sống", async () => {
  const id = await order(),
    another = await order();
  const proof = await headers(id, "upload", alice);
  assert.equal(
    (await post(another, "upload", { headers: proof, body: fixture })).status,
    401,
  );
  store.db
    .prepare("UPDATE challenges SET expires=0 WHERE nonce=?")
    .run(proof["x-nonce"]);
  assert.equal(
    (await post(id, "upload", { headers: proof, body: fixture })).status,
    401,
  );
});
