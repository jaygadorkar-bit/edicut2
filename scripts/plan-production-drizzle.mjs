import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";

const productionProject = "uebqtbydqkdpicdskoej";
const directory = new URL("../packages/db/drizzle/", import.meta.url);
const affiliateMigration = {
  tag: "0027_affiliate_program",
  sourceHash: "17c66b94ddbd55f302a87944ea392bc4005eab7cba8adccfe6681cdf27ab80f9",
  productionHash: "c805bc120816de5ef5761b0faa7adf4361f81bdb5368ad97e48645433ced9189",
};

function verifyTarget(connection) {
  if (!connection) throw new Error("Set SUPABASE_DATABASE_URL in the production environment.");

  try {
    const url = new URL(connection);
    const user = decodeURIComponent(url.username);
    const direct = url.hostname === `db.${productionProject}.supabase.co` && user === "postgres";
    const pooler = /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) && user === `postgres.${productionProject}`;
    if (
      ["postgres:", "postgresql:"].includes(url.protocol) &&
      (direct || pooler) &&
      (!url.port || url.port === "5432") &&
      url.pathname === "/postgres" &&
      url.password &&
      !url.hash &&
      url.searchParams.size === 1 &&
      url.searchParams.get("sslmode") === "require"
    ) return;
  } catch {
    // Never include a URL parsing error in deployment logs.
  }

  throw new Error("Use the EdiCut production Supabase direct or session connection on port 5432 with sslmode=require.");
}

function readMigrations() {
  const { entries } = JSON.parse(readFileSync(new URL("meta/_journal.json", directory), "utf8"));
  if (entries.some((entry, index) => index > 0 && entry.when <= entries[index - 1].when)) {
    throw new Error("Drizzle migration timestamps must be in strictly increasing order.");
  }
  return entries.map(({ tag, when }) => {
    const source = readFileSync(new URL(`${tag}.sql`, directory), "utf8").replace(/\r\n/g, "\n");
    // Previous migrations can have been applied from Windows checkouts.
    const hashes = [source, source.replace(/\n/g, "\r\n")].map(text => createHash("sha256").update(text).digest("hex"));
    // The production affiliate schema matches a clean replay of the tracked migrations.
    if (tag === affiliateMigration.tag && hashes[0] === affiliateMigration.sourceHash) {
      hashes.push(affiliateMigration.productionHash);
    }
    return { tag, when, hashes };
  });
}

const connection = process.env.SUPABASE_DATABASE_URL;
verifyTarget(connection);
const migrations = readMigrations();
const sql = postgres(connection, { max: 1, connect_timeout: 10, connection: { statement_timeout: 10_000 } });
let applied;
try {
  applied = await sql`SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at`;
} catch {
  throw new Error("Could not read the production Drizzle journal. Check the connection and existing migration history.");
} finally {
  await sql.end();
}

if (!applied.length || applied.some((row, index) => {
  const migration = migrations[index];
  return !migration || Number(row.created_at) !== migration.when || !migration.hashes.includes(row.hash);
})) {
  throw new Error("The production Drizzle journal is missing entries or differs from this checkout. Reconcile it before deploying.");
}

const pending = migrations.slice(applied.length).map(migration => migration.tag);
if (process.argv.includes("--verify-applied") && pending.length) {
  throw new Error(`Drizzle migrations still pending: ${pending.join(", ")}`);
}
console.log(pending.length ? `Pending Drizzle migrations: ${pending.join(", ")}` : "No pending Drizzle migrations.");
