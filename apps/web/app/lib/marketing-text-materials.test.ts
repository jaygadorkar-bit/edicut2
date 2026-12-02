import { describe, expect, it } from "vitest";
import { marketingTextMaterialSchema } from "./marketing-text-materials";

describe("marketing text materials", () => {
  it("trims saved copy and validates its category", () => {
    expect(marketingTextMaterialSchema.parse({
      title: "  Intro email  ",
      category: "client-outreach",
      content: "  Hello, we help creators publish consistently.  ",
    })).toEqual({
      title: "Intro email",
      category: "client-outreach",
      content: "Hello, we help creators publish consistently.",
    });
  });

  it("rejects empty fields, unsupported categories, and oversized copy", () => {
    expect(marketingTextMaterialSchema.safeParse({ title: " ", category: "email", content: "Hello" }).success).toBe(false);
    expect(marketingTextMaterialSchema.safeParse({ title: "Email", category: "unknown", content: "Hello" }).success).toBe(false);
    expect(marketingTextMaterialSchema.safeParse({ title: "Email", category: "email", content: "x".repeat(20_001) }).success).toBe(false);
  });
});
