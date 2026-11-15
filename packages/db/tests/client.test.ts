import { beforeEach, describe, expect, it, vi } from "vitest";

const { drizzleMock, postgresMock } = vi.hoisted(() => ({
  drizzleMock: vi.fn(),
  postgresMock: vi.fn(),
}));

vi.mock("drizzle-orm/postgres-js", () => ({ drizzle: drizzleMock }));
vi.mock("postgres", () => ({ default: postgresMock }));

import { createCloudflareDb } from "../src/client";

const opaqueDatabaseUrl = "postgresql://worker@opaque-endpoint.example:5432/postgres";

describe("Cloudflare database transport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    postgresMock.mockReturnValue({});
    drizzleMock.mockReturnValue({});
  });

  it("uses the plain Hyperdrive socket regardless of its opaque endpoint hostname", () => {
    createCloudflareDb(
      { DATABASE_URL: opaqueDatabaseUrl },
      { transport: "hyperdrive" },
    );

    expect(postgresMock).toHaveBeenCalledWith(opaqueDatabaseUrl, expect.objectContaining({
      ssl: false,
      fetch_types: false,
      prepare: true,
    }));
  });

  it("keeps direct Supabase endpoints on TLS even if their hostname is opaque", () => {
    createCloudflareDb(
      { DATABASE_URL: opaqueDatabaseUrl },
      { transport: "direct" },
    );

    const options = postgresMock.mock.calls[0][1];
    expect(options).toEqual(expect.objectContaining({
      ssl: "require",
      prepare: true,
    }));
    expect(options).not.toHaveProperty("fetch_types");
  });
});
