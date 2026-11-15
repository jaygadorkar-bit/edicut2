import { afterEach, describe, expect, it, vi } from "vitest";
import config from "./react-router.config";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("pricing prerender catalog", () => {
  it("accepts the versioned Admin catalog when selecting package routes", async () => {
    vi.stubEnv("SUPABASE_URL", "https://edicut-test.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-build-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify([{
      value: JSON.stringify({
        version: 1,
        packages: [
          { slug: "creator", active: true },
          { slug: "creator-plus", active: false },
        ],
      }),
    }]), { status: 200 })));

    const prerender = config.prerender;
    if (typeof prerender !== "function") throw new Error("Expected prerender to be configured as a function.");
    const pages = await (prerender as () => Promise<string[]>)();

    expect(pages).toContain("/pricing/creator");
    expect(pages).not.toContain("/pricing/creator-plus");
  });
});
