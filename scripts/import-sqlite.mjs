// Utilitas migrasi sekali pakai: menyalin isi prisma/dev.db (SQLite) ke database
// PostgreSQL yang sedang aktif. Dilewati bila database tujuan sudah berisi data.
import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const SQLITE_PATH = "prisma/dev.db";

const prisma = new PrismaClient();

function convert(type, value) {
  if (value === null || value === undefined) return null;
  if (type === "boolean") return value === 1 || value === true || value === "1" || value === "true";
  if (
    typeof value === "number" &&
    (type === "timestamp without time zone" || type === "timestamp with time zone" || type === "date")
  ) {
    return new Date(value);
  }
  if (typeof value === "bigint") return Number(value);
  return value;
}

async function main() {
  if (!existsSync(SQLITE_PATH)) {
    console.log(`[import] ${SQLITE_PATH} tidak ada, dilewati.`);
    return;
  }
  const existing = await prisma.tenant.count();
  if (existing > 0) {
    console.log("[import] database tujuan sudah berisi data, dilewati.");
    return;
  }

  const sqlite = new DatabaseSync(SQLITE_PATH, { readOnly: true });
  const tables = sqlite
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != '_prisma_migrations' ORDER BY name",
    )
    .all()
    .map((row) => row.name);

  const columnTypes = await prisma.$queryRawUnsafe(
    "SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = current_schema()",
  );
  const types = {};
  for (const column of columnTypes) {
    (types[column.table_name] ??= {})[column.column_name] = column.data_type;
  }

  const data = {};
  for (const table of tables) {
    data[table] = sqlite.prepare(`SELECT * FROM "${table}"`).all();
  }

  let pending = [...tables];
  let savepoint = 0;
  await prisma.$transaction(
    async (tx) => {
      while (pending.length > 0) {
        let progressed = false;
        const failures = {};
        for (const table of [...pending]) {
          const rows = data[table];
          if (rows.length === 0) {
            pending = pending.filter((t) => t !== table);
            progressed = true;
            continue;
          }
          const name = `sp_${savepoint++}`;
          await tx.$executeRawUnsafe(`SAVEPOINT ${name}`);
          try {
            for (const row of rows) {
              const keys = Object.keys(row);
              const sql = `INSERT INTO "${table}" (${keys.map((k) => `"${k}"`).join(", ")}) VALUES (${keys
                .map((_, i) => `$${i + 1}`)
                .join(", ")})`;
              await tx.$executeRawUnsafe(sql, ...keys.map((k) => convert(types[table]?.[k], row[k])));
            }
            await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${name}`);
            pending = pending.filter((t) => t !== table);
            progressed = true;
          } catch (error) {
            await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${name}`);
            await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${name}`);
            failures[table] = String(error.message).split("\n").slice(-3).join(" ").slice(0, 220);
          }
        }
        if (!progressed) {
          throw new Error(`Import berhenti. Tabel gagal: ${JSON.stringify(failures)}`);
        }
      }
    },
    { timeout: 180000, maxWait: 30000 },
  );

  console.log(`[import] selesai: ${tables.length} tabel disalin.`);
}

main()
  .catch((error) => {
    console.error("[import] gagal:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
