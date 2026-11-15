import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";
import { parseDatabaseEnv } from "./env.js";

export type DatabaseClient = ReturnType<typeof drizzlePostgres<typeof schema>>;

type ClientCache = {
  url?: string;
  transport?: DatabaseTransport;
  db?: DatabaseClient;
};

export type DatabaseTransport = "direct" | "hyperdrive";

declare global {
  // eslint-disable-next-line no-var
  var __edicutDbCache: ClientCache | undefined;
}

function createDatabase(url: string, transport: DatabaseTransport = "direct"): DatabaseClient {
  const host = new URL(url).hostname;
  const isLocalDatabase = ["localhost", "127.0.0.1", "[::1]"].includes(host);
  const isHyperdrive = transport === "hyperdrive";

  return drizzlePostgres(postgres(url, {
    // Hyperdrive supplies the production connection pool and terminates TLS to
    // Supabase. Keep its internal socket plain and use prepared statements;
    // Postgres.js prepare:false can hang with Hyperdrive transaction pooling.
    // Dashboard loaders run several independent reads concurrently. Allow the
    // request-local client to spread them across Hyperdrive connections so one
    // closed socket does not fail every queued query in that request.
    max: 5,
    prepare: true,
    // Hyperdrive already provides a pooled connection. The schema uses built-in
    // types, so avoid an extra catalog query before the first application read.
    ...(isHyperdrive ? { fetch_types: false } : {}),
    ssl: isLocalDatabase || isHyperdrive ? false : "require",
    connect_timeout: 10,
    idle_timeout: 20,
    connection: {
      statement_timeout: 20_000,
      lock_timeout: 10_000,
    },
  }), { schema });
}

export function createCloudflareDb(
  envSource: Record<string, string | undefined>,
  options: { transport: DatabaseTransport },
) {
  const { DATABASE_URL } = parseDatabaseEnv(envSource);
  // Hyperdrive owns the connection pool. Cloudflare recommends creating the
  // lightweight Postgres.js client per request instead of sharing sockets from
  // a module-global Worker isolate cache.
  return createDatabase(DATABASE_URL, options.transport);
}

export function createNodeDb(envSource: Record<string, string | undefined>) {
  const { DATABASE_URL } = parseDatabaseEnv(envSource);
  return getCachedDatabase(DATABASE_URL);
}

function getCachedDatabase(url: string) {
  const cache = (globalThis.__edicutDbCache ??= {});

  if (cache.db && cache.url === url && cache.transport === "direct") {
    return cache.db;
  }

  const db = createDatabase(url);

  cache.url = url;
  cache.transport = "direct";
  cache.db = db;

  return db;
}
