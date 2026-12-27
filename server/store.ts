import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";

export class Store {
  db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS files (
        id TEXT PRIMARY KEY, digest TEXT NOT NULL, bytes BLOB NOT NULL, pending INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE IF NOT EXISTS challenges (
        nonce TEXT PRIMARY KEY, message TEXT NOT NULL, address TEXT NOT NULL,
        action TEXT NOT NULL, orderId TEXT NOT NULL, expires INTEGER NOT NULL
      );`);
  }
  challenge(domain: string, id: string, action: string, address: string) {
    const now = Date.now();
    this.db.prepare("DELETE FROM challenges WHERE expires <= ?").run(now);
    const nonce = randomBytes(24).toString("hex");
    const expires = now + 120000;
    const message = [
      domain,
      "Order " + id,
      action,
      address,
      "Nonce " + nonce,
      "Expires " + expires,
    ].join("\n");
    this.db
      .prepare("INSERT INTO challenges VALUES(?,?,?,?,?,?)")
      .run(nonce, message, address, action, id, expires);
    return { nonce, message };
  }
  consume(nonce: string, id: string, action: string) {
    return this.db
      .prepare(
        "DELETE FROM challenges WHERE nonce=? AND orderId=? AND action=? AND expires>? RETURNING address,message",
      )
      .get(nonce, id, action, Date.now()) as
      { address: string; message: string } | undefined;
  }
  save(id: string, digest: string, bytes: Buffer) {
    this.db
      .prepare(
        "INSERT INTO files(id,digest,bytes) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING",
      )
      .run(id, digest, bytes);
  }
  file(id: string) {
    return this.db
      .prepare("SELECT bytes,digest FROM files WHERE id=?")
      .get(id) as { bytes: Uint8Array; digest: string } | undefined;
  }
  pending() {
    return this.db.prepare("SELECT id FROM files WHERE pending=1").all() as {
      id: string;
    }[];
  }
  complete(id: string) {
    this.db.prepare("UPDATE files SET pending=0 WHERE id=?").run(id);
  }
}
