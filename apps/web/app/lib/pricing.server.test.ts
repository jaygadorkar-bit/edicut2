import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getSiteSetting: vi.fn(), saveSiteSetting: vi.fn() }));
vi.mock("./site-settings.server", () => ({ getSiteSetting: mocks.getSiteSetting, saveSiteSetting: mocks.saveSiteSetting }));

import { configuredEditingPackage, configuredPublicEditingPackages, defaultPricingPackages, getPricingPackages, publicPricingPackages, savePricingPackages } from "./pricing.server";
import { INCLUDED_PACKAGE_THUMBNAIL, REQUIRED_PACKAGE_STAFFING, STUDIO_PACKAGE_STAFFING } from "./subscriptions";

beforeEach(() => vi.clearAllMocks());

describe("configured public editing catalog", () => {
  it("includes one thumbnail with every package while preserving motion and custom prices", async () => {
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify(defaultPricingPackages.map(item => ({
      ...item, price: "$399", features: ["One custom thumbnail and light template-based branded motion", "Custom sound design"], deliverables: ["1 custom thumbnail"],
    }))));
    const packages = configuredPublicEditingPackages(await getPricingPackages(null));
    for (const pack of packages) {
      expect(pack.basePrice).toBe(319.2);
      expect(pack.regularPrice).toBe(399);
      expect(pack.saleDiscountPercent).toBe(20);
      expect(pack.features).toContain("Light template-based branded motion");
      expect(pack.features).toContain("Custom sound design");
      expect(pack.features).toContain(INCLUDED_PACKAGE_THUMBNAIL);
      expect(pack.deliverables).toContain(INCLUDED_PACKAGE_THUMBNAIL);
      expect(pack.features.filter(item => /thumbnail/i.test(item))).toHaveLength(1);
      expect(pack.deliverables.filter(item => /thumbnail/i.test(item))).toHaveLength(1);
    }
  });
  it("publishes exactly three single-video and three monthly packages by default", () => {
    expect(defaultPricingPackages).toHaveLength(6);
    expect(configuredPublicEditingPackages(defaultPricingPackages).map((item) => item.packageType)).toEqual([
      "monthly", "monthly", "monthly", "single", "single", "single",
    ]);
    expect(configuredPublicEditingPackages(defaultPricingPackages).filter((item) => item.packageType === "monthly").map((item) => [item.editingHoursPerMonth, item.editingHoursPerWorkday])).toEqual([
      [96, 4], [192, 8], [384, 16],
    ]);
    expect(configuredPublicEditingPackages(defaultPricingPackages).filter((item) => item.packageType === "monthly").map((item) => [item.workingDaysPerMonth, item.estimatedVideosPerMonth])).toEqual([
      [24, { minimum: 4, maximum: 6 }], [24, { minimum: 8, maximum: 12 }], [24, { minimum: 16, maximum: 24 }],
    ]);
    expect(configuredPublicEditingPackages(defaultPricingPackages).filter((item) => item.packageType === "monthly").map((item) => [item.regularPrice, item.basePrice, item.saleDiscountPercent])).toEqual([
      [2149, 1719.2, 20], [900, 720, 20], [1800, 1440, 20],
    ]);
    expect(configuredPublicEditingPackages(defaultPricingPackages).filter((item) => item.packageType === "single").map((item) => [item.regularPrice, item.basePrice, item.saleDiscountPercent])).toEqual([
      [25, 20, 20], [100, 80, 20], [250, 200, 20],
    ]);
    expect(configuredPublicEditingPackages(defaultPricingPackages).every(item =>
      item.features.includes(INCLUDED_PACKAGE_THUMBNAIL) && item.deliverables.includes(INCLUDED_PACKAGE_THUMBNAIL),
    )).toBe(true);
  });

  it("fails closed on malformed package settings when an admin is about to save them", async () => {
    mocks.getSiteSetting.mockResolvedValue("not valid json");
    await expect(getPricingPackages(null, undefined, { failOnError: true })).rejects.toThrow();

    mocks.getSiteSetting.mockResolvedValue(JSON.stringify({ package: "not-an-array" }));
    await expect(getPricingPackages(null, undefined, { failOnError: true })).rejects.toThrow("unsupported format");

    mocks.getSiteSetting.mockResolvedValue("");
    await expect(getPricingPackages(null, undefined, { failOnError: true })).rejects.toThrow("empty");
  });

  it("rejects unexpected invalid package entries while preserving retired package migrations", async () => {
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify([{ slug: "corrupt", galleryImages: ["https://example.test/image.jpg"] }]));
    await expect(getPricingPackages(null, undefined, { failOnError: true })).rejects.toThrow("read safely");

    mocks.getSiteSetting.mockResolvedValue(JSON.stringify([
      ...defaultPricingPackages,
      { ...defaultPricingPackages[0], slug: "single-short", name: "Short-form Edit" },
    ]));
    await expect(getPricingPackages(null, undefined, { failOnError: true })).resolves.toHaveLength(6);
  });

  it("replaces the retired Studio package with the new short-form offer", async () => {
    const legacyStudio = {
      ...defaultPricingPackages.find(item => item.slug === "single-creator")!,
      name: "Studio Video", slug: "single-studio", price: "$179", sortOrder: 5,
    };
    const saved = [
      ...defaultPricingPackages.filter(item => item.slug !== "short-form-video-editing").map(item => item.slug === "single-creator" ? { ...item, sortOrder: 0 } : item),
      legacyStudio,
    ];
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify(saved));

    const packages = await getPricingPackages(null, undefined, { failOnError: true });

    expect(packages).toHaveLength(6);
    expect(packages.map(item => item.slug)).not.toContain("single-studio");
    expect(packages.map(item => item.slug)).toContain("short-form-video-editing");
    expect(packages.find(item => item.slug === "short-form-video-editing")).toMatchObject({ price: "$25", active: true });
    expect(defaultPricingPackages.find(item => item.slug === "short-form-video-editing")?.sortOrder).toBe(4);
    expect(packages.filter(item => item.packageType === "single").map(item => item.slug)).toEqual([
      "short-form-video-editing", "single-creator", "single-feature",
    ]);
  });

  it("migrates saved legacy package settings and adds the current single-video offers", async () => {
    const previousPrices = new Map([["creator", "$249"], ["creator-plus", "$549"], ["creator-pro", "$1,099"]]);
    const saved = defaultPricingPackages.slice(0, 3).map((item) => ({
      ...item,
      price: previousPrices.get(item.slug)!,
      description: "Legacy video-count package",
      features: ["Old package feature"],
      active: item.slug !== "creator-plus",
    }));
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify(saved));

    const packages = await getPricingPackages(null);

    expect(packages).toHaveLength(6);
    expect(packages.map((item) => item.slug)).toEqual(["creator", "creator-plus", "creator-pro", "short-form-video-editing", "single-creator", "single-feature"]);
    expect(packages.map((item) => item.price)).toEqual(["$2,149", "$900", "$1,800", "$25", "$100", "$250"]);
    expect(packages[0]).toMatchObject({ packageType: "monthly", editingHoursPerMonth: 96, editingHoursPerWorkday: 4, turnaround: "4 editing hours per workday across 24 working days" });
    expect(packages.find((item) => item.slug === "creator-plus")?.active).toBe(false);
    expect(packages.find((item) => item.slug === "creator-plus")?.features).not.toContain("Old package feature");
  });

  it("renames saved Basic, Medium, and Pro plans to Essential, Pro, and Max without changing their prices", async () => {
    const legacyNames = ["Basic", "Medium", "Pro"];
    const legacySlugs = ["basic", "medium", "pro"];
    const legacyPrices = ["$500", "$999", "$1,899"];
    const saved = defaultPricingPackages.slice(0, 3).map((item, index) => ({
      ...item,
      name: legacyNames[index]!,
      slug: legacySlugs[index]!,
      price: legacyPrices[index]!,
    }));
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify(saved));

    const packages = await getPricingPackages(null, undefined, { failOnError: true });

    expect(packages.slice(0, 3).map(({ name, slug, price }) => ({ name, slug, price }))).toEqual([
      { name: "Essential", slug: "creator", price: "$500" },
      { name: "Pro", slug: "creator-plus", price: "$999" },
      { name: "Max", slug: "creator-pro", price: "$1,899" },
    ]);
    expect(packages).toHaveLength(6);
  });

  it("migrates prior catalog tier labels but preserves custom monthly package names", async () => {
    const saved = defaultPricingPackages.slice(0, 3).map((item) => ({
      ...item,
      name: item.slug === "creator" ? "Starter" : item.slug === "creator-plus" ? "Growth" : "Custom Studio",
    }));
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify(saved));

    const packages = await getPricingPackages(null);

    expect(packages.slice(0, 3).map(({ name }) => name)).toEqual(["Essential", "Pro", "Custom Studio"]);
  });

  it("only migrates a complete historical monthly price set and preserves custom prices and ordering", async () => {
    const order = ["short-form-video-editing", "single-feature", "single-creator", "creator-pro", "creator-plus", "creator"];
    const oldMonthlyPrices = new Map([["creator", "$249"], ["creator-plus", "$549"], ["creator-pro", "$1,099"]]);
    const saved = defaultPricingPackages.map((item) => ({
      ...item,
      price: oldMonthlyPrices.get(item.slug) ?? (item.slug === "single-creator" ? "$239" : item.price),
      sortOrder: order.indexOf(item.slug) + 1,
    }));
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify(saved));

    const packages = await getPricingPackages(null);

    expect(packages.map((item) => item.slug)).toEqual(order);
    expect(packages.find((item) => item.slug === "creator")?.price).toBe("$2,149");
    expect(packages.find((item) => item.slug === "single-creator")?.price).toBe("$239");
    expect(configuredPublicEditingPackages(packages).map((item) => item.slug)).toEqual(order);
  });

  it("preserves an admin price that happens to match one historical tier", async () => {
    const saved = defaultPricingPackages.map((item) => item.slug === "creator"
      ? { ...item, price: "$549", description: "Custom starter price" }
      : item);
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify(saved));

    const packages = await getPricingPackages(null);

    expect(packages.find((item) => item.slug === "creator")).toMatchObject({
      price: "$549",
      description: "Custom starter price",
    });
  });

  it("updates old default single-video prices while retaining other custom prices", async () => {
    const saved = defaultPricingPackages.map((item) => item.slug === "single-creator"
      ? { ...item, price: "$109" }
      : item.slug === "single-feature"
        ? { ...item, price: "$249" }
        : item.slug === "short-form-video-editing"
          ? { ...item, price: "$29" }
          : item);
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify({ version: 1, packages: saved }));

    const packages = await getPricingPackages(null);

    expect(packages.find((item) => item.slug === "single-creator")?.price).toBe("$100");
    expect(packages.find((item) => item.slug === "single-feature")?.price).toBe("$250");
    expect(packages.find((item) => item.slug === "short-form-video-editing")?.price).toBe("$29");
  });

  it("normalizes invalid saved sort values to the package list order", async () => {
    const saved = defaultPricingPackages.map((item) => ({ ...item, sortOrder: null as unknown as number }));
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify(saved));

    const packages = await getPricingPackages(null);

    expect(packages.map((item) => item.slug)).toEqual(defaultPricingPackages.map((item) => item.slug));
  });

  it("replaces a saved Short-form Edit with the new larger single-video tier", async () => {
    const saved = defaultPricingPackages.filter((item) => item.slug !== "single-feature").map((item) => ({
      ...item,
      ...(item.slug === "single-creator" ? { sortOrder: 5 } : {}),
      ...(item.slug === "short-form-video-editing" ? { sortOrder: 1 } : {}),
    }));
    saved.splice(3, 0, {
      ...defaultPricingPackages.find((item) => item.slug === "single-creator")!,
      name: "Short-form Edit",
      slug: "single-short",
      price: "$23",
      description: "A retired vertical short package.",
    });
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify(saved));

    const packages = await getPricingPackages(null);
    const feature = configuredEditingPackage("single-feature", packages);

    expect(packages.map((item) => item.slug)).not.toContain("single-short");
    expect(packages.map((item) => item.slug)).toContain("single-feature");
    expect(feature).toMatchObject({ name: "Feature Video", basePrice: 200, regularPrice: 250, saleDiscountPercent: 20, finishedLength: "Up to 30 minutes" });
    expect(configuredEditingPackage("single-short", packages)).toBeNull();
  });

  it("keeps an Admin-set Feature Video price while preserving other package settings", async () => {
    const saved = defaultPricingPackages.map((item) => item.slug === "single-feature"
      ? { ...item, price: "$189", description: "Custom feature description", badge: "Editor pick" }
      : item);
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify({ version: 1, packages: saved }));

    const packages = await getPricingPackages(null);
    const feature = packages.find((item) => item.slug === "single-feature");

    expect(feature).toMatchObject({ price: "$189", description: "Custom feature description", badge: "Editor pick" });
    expect(configuredEditingPackage("single-feature", packages)).toMatchObject({ basePrice: 151.2, regularPrice: 189, saleDiscountPercent: 20 });
  });

  it("marks saved pricing as Admin-managed so historical-looking prices are not reset on later reads", async () => {
    const oldMonthlyPrices = new Map([["creator", "$549"], ["creator-plus", "$1,049"], ["creator-pro", "$1,549"]]);
    const editedPackages = defaultPricingPackages.map((item) => ({
      ...item,
      price: item.slug === "single-feature" ? "$189" : oldMonthlyPrices.get(item.slug) ?? item.price,
    }));

    await savePricingPackages(null, editedPackages);

    const [db, key, rawValue] = mocks.saveSiteSetting.mock.calls[0] as [null, string, string, unknown?];
    expect(db).toBeNull();
    expect(key).toBe("pricing_packages");
    expect(JSON.parse(rawValue)).toMatchObject({ version: 1 });
    mocks.getSiteSetting.mockResolvedValue(rawValue);

    const packages = await getPricingPackages(null);
    expect(packages.filter((item) => item.packageType === "monthly").map((item) => item.price)).toEqual(["$549", "$1,049", "$1,549"]);
    expect(configuredEditingPackage("single-feature", packages)).toMatchObject({ basePrice: 151.2, regularPrice: 189, saleDiscountPercent: 20 });
  });

  it("preserves a custom Feature Video price", async () => {
    const saved = defaultPricingPackages.map((item) => item.slug === "single-feature" ? { ...item, price: "$279" } : item);
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify(saved));

    const packages = await getPricingPackages(null);

    expect(packages.find((item) => item.slug === "single-feature")?.price).toBe("$279");
    expect(configuredEditingPackage("single-feature", packages)).toMatchObject({ basePrice: 223.2, regularPrice: 279, saleDiscountPercent: 20 });
  });

  it("uses the configured whole-dollar price in both public and checkout package data", () => {
    const configured = defaultPricingPackages.map((item) => item.slug === "single-creator" ? { ...item, price: "$119", name: "Creator Video Plus" } : item);
    const offer = configuredEditingPackage("single-creator", configured);
    expect(offer).toMatchObject({ packageType: "single", name: "Creator Video Plus", basePrice: 95.2, regularPrice: 119, saleDiscountPercent: 20 });
    expect(configuredEditingPackage("single-creator", configured.map((item) => item.slug === "single-creator" ? { ...item, active: false } : item))).toBeNull();
  });

  it("keeps required staffing visible when saved package copy predates the staffing offer", async () => {
    const saved = defaultPricingPackages.map((item) => ({
      ...item,
      features: ["66 reserved editing hours per month", "3 editing hours per standard workday", "Legacy saved feature"],
      deliverables: ["66 editing hours per month", "3 editing hours per workday across 22 working days", "Legacy saved deliverable"],
    }));
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify(saved));

    const packages = await getPricingPackages(null);
    const publicPackages = publicPricingPackages(packages);
    const offer = configuredEditingPackage("creator-pro", packages);
    const studio = publicPackages.find((item) => item.slug === "creator-pro");

    expect(publicPackages[0]?.features).toEqual(expect.arrayContaining([...REQUIRED_PACKAGE_STAFFING]));
    expect(publicPackages[0]?.deliverables).toEqual(expect.arrayContaining([...REQUIRED_PACKAGE_STAFFING]));
    expect(publicPackages[0]?.features).not.toContain("66 reserved editing hours per month");
    expect(publicPackages[0]?.features).toContain("One dedicated video editor");
    expect(publicPackages[0]?.features).toContain("96 reserved editing hours per month (estimated 4–6 videos/month)");
    expect(publicPackages[0]?.features.join(" ")).not.toMatch(/revision rounds?/i);
    expect(studio?.features).toEqual(expect.arrayContaining([...STUDIO_PACKAGE_STAFFING]));
    expect(offer?.features).toContain("384 reserved editing hours per month (estimated 16–24 videos/month)");
    expect(offer?.features).not.toContain("One dedicated video editor");
    expect(offer?.features).toEqual(expect.arrayContaining([...STUDIO_PACKAGE_STAFFING]));
    expect(offer?.deliverables).toEqual(expect.arrayContaining([...STUDIO_PACKAGE_STAFFING]));
  });

  it("replaces stale saved editor counts and removes monthly revision counts", async () => {
    const saved = defaultPricingPackages.map((item) => ({
      ...item,
      features: [...item.features, "Dedicated video editor", "Two dedicated video editors", "One revision round per edit"],
      deliverables: [...item.deliverables, "Dedicated video editor", "Two dedicated video editors", "1 revision round per edit"],
      revisions: "1 revision round",
    }));
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify(saved));

    const packages = publicPricingPackages(await getPricingPackages(null));

    for (const pack of packages) {
      const isSingleEditorMonthly = pack.packageType === "monthly" && pack.slug !== "creator-pro";
      const expectedEditor = isSingleEditorMonthly ? "One dedicated video editor" : "Two dedicated video editors";
      expect(pack.features).toContain(expectedEditor);
      expect(pack.deliverables).toContain(expectedEditor);
      expect(pack.features).not.toContain(isSingleEditorMonthly ? "Two dedicated video editors" : "One dedicated video editor");
      expect(pack.deliverables).not.toContain(isSingleEditorMonthly ? "Two dedicated video editors" : "One dedicated video editor");
      expect(pack.features.join(" ")).not.toMatch(/\b(?:one|1) revision round\b/i);
      expect(pack.deliverables.join(" ")).not.toMatch(/\b(?:one|1) revision round\b/i);
      if (pack.packageType === "monthly") {
        expect(pack.features.join(" ")).not.toMatch(/revision rounds?/i);
        expect(pack.deliverables.join(" ")).not.toMatch(/revision rounds?/i);
        expect(pack.revisions).toBe("Editing and feedback use the reserved monthly hours");
      } else {
        expect(pack.features.some((feature) => /at least 2 revision rounds|three revision rounds/i.test(feature))).toBe(true);
        expect(pack.revisions).toMatch(/(?:at least )?[23] revision rounds?/i);
      }
    }
  });

  it("refreshes outdated default capacity copy without replacing an admin-set price", async () => {
    const saved = defaultPricingPackages.map((item) => item.slug === "creator" ? {
      ...item,
      price: "$2,999",
      description: "A focused hour of editing each workday, with clear monthly capacity for a lighter publishing schedule.",
      features: ["22 reserved editing hours per month", "1 editing hour per standard workday"],
      deliverables: ["22 editing hours per month", "1 editing hour per workday across 22 working days"],
    } : item);
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify(saved));

    const packages = await getPricingPackages(null);
    const starter = packages.find((item) => item.slug === "creator");

    expect(starter?.price).toBe("$2,999");
    expect(starter?.description).toBe(defaultPricingPackages[0]?.description);
    expect(starter?.features).toContain("96 reserved editing hours per month (estimated 4–6 videos/month)");
    expect(starter?.features).not.toContain("22 reserved editing hours per month");
    expect(starter?.deliverables).toContain("4 editing hours per workday across 24 working days");
  });

  it("replaces legacy monthly video quotas consistently without duplicating estimates or changing saved prices", async () => {
    const saved = defaultPricingPackages.map((item) => item.slug === "creator-plus" ? {
      ...item, price: "$900", features: ["4 videos monthly", "Custom sound design"],
      deliverables: ["4 videos per month", "Color correction"],
    } : item);
    mocks.getSiteSetting.mockResolvedValue(JSON.stringify(saved));
    const packages = await getPricingPackages(null);
    const publicPackages = publicPricingPackages(publicPricingPackages(packages));
    const record = publicPackages.find(item => item.slug === "creator-plus")!;
    const pack = configuredEditingPackage(record.slug, publicPackages)!;

    expect(record.price).toBe("$900");
    expect(pack.basePrice).toBe(720);
    expect(pack.features[0]).toBe("8–12 estimated videos per month");
    for (const items of [record.features, record.deliverables, pack.features, pack.deliverables]) {
      expect(items.filter(item => item === "8–12 estimated videos per month")).toHaveLength(1);
      expect(items.join(" ")).not.toMatch(/\b4 videos (?:monthly|per month)\b/);
    }
    expect(pack.features).toContain("Custom sound design");
    expect(pack.deliverables).toContain("Color correction");
  });
});
