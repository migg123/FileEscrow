import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { formatEther, parseEther, ZeroAddress, sha256 } from "ethers";
import { connect, transfer, type Session } from "./wallet";
import "./style.css";

type Order = {
  seller: string;
  buyer: string;
  price: bigint;
  duration: bigint;
  deadline: bigint;
  state: bigint;
  expectedHash: string;
};
const states = [
  "Chờ đặt tiền",
  "Đang giữ tiền",
  "Đã thanh toán",
  "Đã hoàn tiền",
];
function App() {
  const [session, setSession] = useState<Session>();
  const [id, setId] = useState("1");
  const [view, setView] = useState<{ id: string; o: Order }>();
  const [file, setFile] = useState<File>();
  const [known, setKnown] = useState("");
  const [credit, setCredit] = useState("0");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState("order");
  useEffect(() => {
    const wallet = window.ethereum;
    const reset = () => {
      setSession(undefined);
      setView(undefined);
      setCredit("0");
      setNotice("Ví hoặc mạng vừa đổi. Hãy kết nối lại.");
    };
    wallet?.on("accountsChanged", reset);
    wallet?.on("chainChanged", reset);
    return () => {
      wallet?.removeListener("accountsChanged", reset);
      wallet?.removeListener("chainChanged", reset);
    };
  }, []);
  async function act(fn: () => Promise<string>) {
    setBusy(true);
    setNotice("Đang xử lý…");
    try {
      setNotice(await fn());
    } catch (err) {
      const e = err as { shortMessage?: string; message: string };
      setNotice(e.shortMessage || e.message);
    } finally {
      setBusy(false);
    }
  }
  async function read(s: Session, n: string) {
    if (!/^[1-9]\d*$/.test(n)) throw new Error("Nhập mã đơn nguyên dương.");
    const o = (await s.contract.orders(n)) as Order;
    if (o.seller === ZeroAddress) throw new Error("Không tìm thấy đơn.");
    setView({ id: n, o });
    setCredit(formatEther(await s.contract.credit(s.signer.address)));
  }
  const o = view?.o;
  const buyer = session?.signer.address === o?.buyer;
  const seller = session?.signer.address === o?.seller;
  async function action(kind: string) {
    if (!session || !view) throw new Error("Cần kết nối ví và mở đơn.");
    const n = view.id;
    if (kind === "upload") {
      if (!file || file.size > 16 * 1024 * 1024)
        throw new Error("Chọn tệp tối đa 16 MiB.");
      await transfer(session, n, "upload", file);
    } else if (kind === "download") {
      const blob = await (await transfer(session, n, "download")).blob();
      if (
        sha256(new Uint8Array(await blob.arrayBuffer())) !== view.o.expectedHash
      )
        throw new Error("SHA-256 tải về không khớp.");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "order-" + n + ".bin";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else if (kind === "fund") {
      if (hash(known) !== view.o.expectedHash)
        throw new Error("Giá trị băm của Bob chưa khớp.");
      await (await session.contract.fund(n, { value: view.o.price })).wait();
    } else if (kind === "refund")
      await (await session.contract.refund(n)).wait();
    await read(session, n);
    return "Đã hoàn tất thao tác cho đơn #" + n + ".";
  }
  function hash(s: string) {
    return "0x" + s.trim().toLowerCase().replace(/^0x/, "");
  }
  const btn = (label: string, kind: string) => (
    <button onClick={() => act(() => action(kind))}>{label}</button>
  );
  return (
    <>
      <header>
        <strong>FILE / ESCROW</strong>
        <span>Anvil · 31337</span>
      </header>
      <main>
        <section className="intro">
          <div>
            <h1>Giao dịch tệp số</h1>
            <p>Ký quỹ bằng ETH · Xác minh nội dung bằng SHA-256</p>
          </div>
          <button
            disabled={busy}
            onClick={() =>
              act(async () => {
                const s = await connect();
                setSession(s);
                setCredit(
                  formatEther(await s.contract.credit(s.signer.address)),
                );
                return "Đã kết nối " + s.signer.address;
              })
            }
          >
            {session
              ? session.signer.address.slice(0, 6) +
                "…" +
                session.signer.address.slice(-4)
              : "Kết nối MetaMask"}
          </button>
        </section>
        <nav>
          {[
            ["order", "Tra cứu đơn"],
            ["create", "Tạo đơn bán"],
          ].map(([k, v]) => (
            <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>
              {v}
            </button>
          ))}
        </nav>
        <p className="notice" role="status">
          {notice || "Kết nối ví để bắt đầu giao dịch."}
        </p>
        <fieldset disabled={!session || busy}>
          {tab === "create" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                act(async () => {
                  const tx = await session!.contract.create(
                    data.get("buyer"),
                    parseEther(String(data.get("price"))),
                    hash(String(data.get("hash"))),
                    BigInt(String(data.get("seconds"))),
                  );
                  const receipt = await tx.wait();
                  const event = receipt.logs
                    .map((l: any) => session!.contract.interface.parseLog(l))
                    .find((l: any) => l?.name === "Created");
                  const n = String(event.args.id);
                  setId(n);
                  await read(session!, n);
                  setTab("order");
                  return "Đã tạo đơn #" + n;
                });
              }}
            >
              <h2>Điều khoản bán</h2>
              <label>
                Địa chỉ ví Bob
                <input name="buyer" required pattern="0x[0-9a-fA-F]{40}" />
              </label>
              <label>
                SHA-256 đã thống nhất
                <input name="hash" required pattern="(0x)?[0-9a-fA-F]{64}" />
              </label>
              <div className="row">
                <label>
                  Giá (ETH)
                  <input name="price" required defaultValue="0.1" />
                </label>
                <label>
                  Thời hạn (giây)
                  <input
                    type="number"
                    min="1"
                    name="seconds"
                    required
                    defaultValue="600"
                  />
                </label>
              </div>
              <button>Tạo đơn</button>
            </form>
          ) : (
            <article>
              <form
                className="lookup"
                onSubmit={(e) => {
                  e.preventDefault();
                  setView(undefined);
                  act(async () => {
                    await read(session!, id);
                    return "Đã cập nhật đơn #" + id;
                  });
                }}
              >
                <label>
                  Mã đơn
                  <input
                    value={id}
                    onChange={(e) => {
                      setId(e.target.value);
                      setView(undefined);
                      setKnown("");
                      setFile(undefined);
                    }}
                  />
                </label>
                <button>Tra cứu</button>
              </form>
              {o && view && (
                <section>
                  <h2>
                    Đơn #{view.id} <small>{states[Number(o.state)]}</small>
                  </h2>
                  <dl>
                    {Object.entries({
                      Alice: o.seller,
                      Bob: o.buyer,
                      "Giá bán": formatEther(o.price) + " ETH",
                      "SHA-256": o.expectedHash,
                      "Thời hạn": o.duration + " giây",
                      "Hết hạn lúc": o.deadline
                        ? new Date(Number(o.deadline) * 1000).toLocaleString(
                            "vi-VN",
                          )
                        : "Tính từ khi đặt tiền",
                    }).map(([k, v]) => (
                      <React.Fragment key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </React.Fragment>
                    ))}
                  </dl>
                  {buyer && o.state === 0n && (
                    <>
                      <label>
                        SHA-256 Bob biết trước
                        <input
                          value={known}
                          onChange={(e) => setKnown(e.target.value)}
                        />
                      </label>
                      {btn("Đặt " + formatEther(o.price) + " ETH", "fund")}
                    </>
                  )}
                  {seller && o.state === 1n && (
                    <>
                      <label>
                        Tệp giao cho Bob · tối đa 16 MiB
                        <input
                          type="file"
                          onChange={(e) => setFile(e.target.files?.[0])}
                        />
                      </label>
                      {btn("Nộp tệp để xác minh", "upload")}
                    </>
                  )}
                  {buyer &&
                    o.state === 1n &&
                    btn("Hoàn tiền khi hết hạn", "refund")}
                  {buyer &&
                    o.state === 2n &&
                    btn("Tải tệp đã xác minh", "download")}
                </section>
              )}
            </article>
          )}
          <aside>
            <div>
              <small>Khoản có thể rút</small>
              <strong>{credit} ETH</strong>
            </div>
            <button
              disabled={credit === "0" || credit === "0.0"}
              onClick={() =>
                act(async () => {
                  await (await session!.contract.withdraw()).wait();
                  setCredit(
                    formatEther(
                      await session!.contract.credit(session!.signer.address),
                    ),
                  );
                  return "Đã rút ETH về ví.";
                })
              }
            >
              Rút ETH
            </button>
          </aside>
        </fieldset>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
