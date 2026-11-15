import postgres from "postgres";
import { createCloudflareDb } from "../packages/db/src/client";
import { sql } from "../packages/db/node_modules/drizzle-orm/index.js";

export default {
  async fetch(request: Request, env: { SUPABASE_HYPERDRIVE: { connectionString: string } }) {
    const connection = env.SUPABASE_HYPERDRIVE?.connectionString;
    if (!connection) return Response.json({ bindingPresent: false }, { status: 503 });
    const uri = new URL(connection);
    const redact = (input: unknown) => {
      let text = String(input ?? "");
      for (const value of [connection, uri.password, decodeURIComponent(uri.password)]) {
        if (value) text = text.replaceAll(value, "[redacted]");
      }
      return text.replace(/(?:postgres(?:ql)?|https?):\/\/[^\s"'<>]+/gi, "[redacted-url]");
    };
    const mode = new URL(request.url).searchParams.get("mode");
    const appOptions = mode === "app" || mode === "current";
    const current = mode === "current";
    if (mode === "fixed") {
      try {
        await createCloudflareDb({ DATABASE_URL: connection }, { transport: "hyperdrive" }).execute(sql`SELECT 1`);
        return Response.json({ connected: true, implementation: "fixed-application-client" });
      } catch (error: any) {
        return Response.json({ connected: false, implementation: "fixed-application-client", code: error?.code, message: redact(error?.message), causeCode: error?.cause?.code, causeMessage: redact(error?.cause?.message) }, { status: 503 });
      }
    }
    const client = postgres(connection, {
      max: 1, prepare: true, ...(current ? {} : { fetch_types: false }), ssl: current ? "require" : false,
      connect_timeout: 8, idle_timeout: 1,
      ...(appOptions ? { connection: { statement_timeout: 20000, lock_timeout: 10000 } } : {}),
    });
    try {
      await client`SELECT 1`;
      return Response.json({ connected: true, appOptions, internalHost: uri.hostname.endsWith(".hyperdrive.local") });
    } catch (error: any) {
      return Response.json({ connected: false, appOptions, name: error?.name, code: error?.code,
        message: redact(error?.message), causeCode: error?.cause?.code,
        causeMessage: redact(error?.cause?.message) }, { status: 503 });
    } finally {
      await client.end({ timeout: 1 }).catch(() => {});
    }
  },
};
