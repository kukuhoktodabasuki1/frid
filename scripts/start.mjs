import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";

const isWindows = process.platform === "win32";
const databaseUrl = process.env.DATABASE_URL || "";

// Di Railway database SQLite disimpan di volume persisten (/data).
// Siapkan file awal + jalankan migrasi sebelum aplikasi start.
if (databaseUrl.startsWith("file:")) {
  const dbPath = resolve(process.cwd(), databaseUrl.slice("file:".length));
  mkdirSync(dirname(dbPath), { recursive: true });
  const needsInit = !existsSync(dbPath) || statSync(dbPath).size === 0;
  if (needsInit && existsSync("prisma/dev.db")) {
    copyFileSync("prisma/dev.db", dbPath);
    console.log(`[start] database awal disalin ke ${dbPath}`);
  }
  console.log("[start] menjalankan prisma migrate deploy…");
  const migrate = spawnSync("npx", ["prisma", "migrate", "deploy"], { stdio: "inherit", shell: isWindows });
  if (migrate.status !== 0) process.exit(migrate.status ?? 1);
}

const child = spawn("npx", ["next", "start"], { stdio: "inherit", shell: isWindows, env: process.env });
child.on("exit", (code) => process.exit(code ?? 0));
