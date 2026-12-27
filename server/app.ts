import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import { createHash } from "node:crypto";
import { Contract, verifyMessage } from "ethers";
import { Store } from "./store";

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function createService(
  contract: Contract,
  store: Store,
  domain: string,
) {
  const app = express();
  const digest = (bytes: Uint8Array) =>
    "0x" + createHash("sha256").update(bytes).digest("hex");
  app.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.param("id", (_req, res, next, id) =>
    /^[1-9]\d{0,76}$/.test(id)
      ? next()
      : res.status(400).json({ error: "Mã đơn sai" }),
  );

  async function eligible(id: string, action: string) {
    const o = await contract.orders(id);
    if (o.state !== (action === "upload" ? 1n : 2n))
      throw new HttpError(409, "Trạng thái đơn chưa cho phép thao tác");
    return o;
  }
  // Serialize transactions signed by the same verifier, including recovery retries.
  let tail: Promise<void> = Promise.resolve();
  function settle(id: string) {
    const task = tail.then(async () => {
      const order = await contract.orders(id);
      if (order.state === 1n) {
        const block = await contract.runner!.provider!.getBlock("latest");
        if (BigInt(block!.timestamp) >= order.deadline)
          throw new HttpError(409, "Đơn đã hết hạn");
        const saved = store.file(id);
        if (!saved || digest(saved.bytes) !== order.expectedHash)
          throw new Error("Stored bytes failed verification");
        await (await contract.settle(id)).wait();
      }
      store.complete(id);
      if ((await contract.orders(id)).state !== 2n)
        throw new HttpError(409, "Đơn chưa thanh toán");
    });
    tail = task.catch(() => {});
    return task;
  }
  app.post("/api/orders/:id/challenge/:action", async (req, res) => {
    const { id, action } = req.params;
    if (!["upload", "download"].includes(action))
      throw new HttpError(400, "Thao tác sai");
    const order = await eligible(id, action);
    res.json(
      store.challenge(
        domain,
        id,
        action,
        action === "upload" ? order.seller : order.buyer,
      ),
    );
  });
  function authorize(action: string) {
    return async (req: Request, res: Response, next: NextFunction) => {
      const id = String(req.params.id);
      const challenge = store.consume(req.get("x-nonce") ?? "", id, action);
      if (!challenge)
        throw new HttpError(401, "Mã xác thực hết hạn hoặc đã sử dụng");
      let signer: string;
      try {
        signer = verifyMessage(challenge.message, req.get("x-signature") ?? "");
      } catch {
        throw new HttpError(403, "Chữ ký sai");
      }
      if (signer !== challenge.address)
        throw new HttpError(403, "Ví không có quyền");
      res.locals.order = await eligible(id, action);
      next();
    };
  }
  app.post(
    "/api/orders/:id/upload",
    authorize("upload"),
    express.raw({
      type: "application/octet-stream",
      limit: "16mb",
      inflate: false,
    }),
    async (req, res) => {
      if (
        !req.is("application/octet-stream") &&
        req.get("content-type") !== "application/octet-stream"
      )
        throw new HttpError(415, "Cần gửi tệp nhị phân");
      const bytes = req.body ?? Buffer.alloc(0);
      const hash = digest(bytes);
      if (hash !== res.locals.order.expectedHash)
        throw new HttpError(422, "SHA-256 của tệp không khớp điều khoản");
      const id = String(req.params.id);
      store.save(id, hash, bytes);
      await settle(id);
      res.json({ settled: true });
    },
  );
  app.post("/api/orders/:id/download", authorize("download"), (req, res) => {
    const saved = store.file(String(req.params.id));
    if (!saved || digest(saved.bytes) !== res.locals.order.expectedHash)
      throw new HttpError(503, "Bản lưu không khả dụng");
    res
      .attachment("order-" + req.params.id + ".bin")
      .send(Buffer.from(saved.bytes));
  });
  app.use(
    (
      err: Error & { status?: number },
      _req: Request,
      res: Response,
      _next: NextFunction,
    ) => {
      if (!err.status) console.error(err.message);
      res
        .status(err.status || 503)
        .json({
          error: err.status
            ? err.message
            : "Chưa hoàn thành. Kiểm tra kết nối và trạng thái đơn.",
        });
    },
  );
  async function recover() {
    for (const { id } of store.pending()) {
      try {
        await settle(id);
      } catch (err) {
        if (!(err instanceof HttpError))
          console.error("Settlement retry", id, (err as Error).message);
      }
    }
  }
  return { app, recover };
}
