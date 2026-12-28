import { spawn, spawnSync } from "node:child_process";

const isWindows = process.platform === "win32";

console.log("[start] menjalankan prisma migrate deploy…");
const migrate = spawnSync("npx", ["prisma", "migrate", "deploy"], { stdio: "inherit", shell: isWindows });
if (migrate.status !== 0) process.exit(migrate.status ?? 1);

if (process.env.IMPORT_SQLITE_ON_BOOT === "1") {
  console.log("[start] import data awal dari SQLite…");
  const imported = spawnSync("node", ["scripts/import-sqlite.mjs"], { stdio: "inherit" });
  if (imported.status !== 0) process.exit(imported.status ?? 1);
}

const child = spawn("npx", ["next", "start"], { stdio: "inherit", shell: isWindows, env: process.env });
child.on("exit", (code) => process.exit(code ?? 0));
