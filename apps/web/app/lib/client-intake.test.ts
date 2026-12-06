import { describe, expect, it } from "vitest";
import { earliestProjectDeliveryDate, inferCreatorPlatform, validateCreatorProfile, validateProjectBrief, projectBriefNotes } from "./client-intake";
import { purchaseExpiry, purchaseAllowance, isMissingClientWorkspaceSchema } from "./client-workspace.server";

function form(values: Record<string, string>) { const result = new FormData(); for (const [key, value] of Object.entries(values)) result.set(key, value); return result; }
export const channelValues = { channelName: "Test creator", platform: "YouTube", channelUrl: "https://www.youtube.com/@test", brandUrl: "" };
export const briefValues = { title: "Science explained", objective: "Explain the latest experiment", videoType: "YouTube video", finishedMinutes: "8", rawMinutes: "60", aspectRatio: "16:9", resolution: "1080p", deadline: "2099-12-01", footageUrl: "https://drive.google.com/drive/folders/example", scriptUrl: "", referenceUrl: "", instructions: "Open with the experiment and keep a steady pace.", captions: "Burned-in", editingHours: "2.5" };
describe("channel and project intake", () => {
  it("validates a reusable profile on any secure platform", () => expect(validateCreatorProfile(form(channelValues))).toEqual({ value: channelValues }));
  it.each(["http://tiktok.com/@test", "javascript:alert(1)", "https://user:pass@instagram.com/test"])("rejects unsafe profile URL %s", channelUrl => expect(validateCreatorProfile(form({ ...channelValues, channelUrl })).errors).toHaveProperty("channelUrl"));
  it.each([
    ["TikTok", "https://www.tiktok.com/@test"],
    ["Instagram", "https://www.instagram.com/test"],
    ["My portfolio", "https://example.com/creator"],
  ])("accepts %s creator profiles", (platform, channelUrl) => {
    expect(validateCreatorProfile(form({ ...channelValues, platform, channelUrl })).value).toMatchObject({ platform, channelUrl });
  });
  it("accepts a platform selected from the creator profile dropdown", () => {
    expect(validateCreatorProfile(form({ channelName: "Test creator", platformChoice: "Instagram", channelUrl: channelValues.channelUrl })).value).toMatchObject({ platform: "Instagram" });
  });
  it("accepts a custom platform and allows leaving its name empty", () => {
    expect(validateCreatorProfile(form({ channelName: "Test creator", platformChoice: "__other__", customPlatform: "Kick", channelUrl: channelValues.channelUrl })).value).toMatchObject({ platform: "Kick" });
    expect(validateCreatorProfile(form({ platformChoice: "__other__", customPlatform: "" })).value).toEqual({ platform: "" });
  });
  it("infers common legacy platforms and defaults unknown domains to websites", () => {
    expect(inferCreatorPlatform("https://m.youtube.com/@test")).toBe("YouTube");
    expect(inferCreatorPlatform("https://creator.tiktok.com/@test")).toBe("TikTok");
    expect(inferCreatorPlatform("https://example.com/creator")).toBe("Website");
  });
  it("allows independent fields, explicit clearing, and a blank profile", () => {
    expect(validateCreatorProfile(form({ channelUrl: channelValues.channelUrl })).value).toEqual({ channelUrl: channelValues.channelUrl });
    expect(validateCreatorProfile(form({ channelUrl: channelValues.channelUrl, platformChoice: "" })).value).toEqual({ channelUrl: channelValues.channelUrl, platform: "" });
    expect(validateCreatorProfile(form({ brandUrl: "", editingStyle: "Use simple cuts." })).value).toEqual({ brandUrl: "", editingStyle: "Use simple cuts." });
    expect(validateCreatorProfile(form({})).value).toEqual({});
    expect(validateCreatorProfile(form({ referenceUrl: "javascript:alert(1)" })).errors).toHaveProperty("referenceUrl");
  });
  it("ignores removed profile fields sent by older forms", () => {
    expect(validateCreatorProfile(form({ niche: "Travel", language: "English", cadence: "Weekly", audience: "Returning viewers" })).value).toEqual({});
  });
  it("validates a brief without requesting video type, footage length, or editing hours", () => {
    const submitted = form(briefValues);
    submitted.delete("rawMinutes");
    submitted.delete("videoType");
    submitted.delete("editingHours");
    const result = validateProjectBrief(submitted);
    expect(result.value).toMatchObject({ finishedMinutes: 8, editingMinutes: 0, videoType: "Online video" });
    expect(result.value).not.toHaveProperty("rawMinutes");
    expect(validateProjectBrief(form(briefValues)).value).not.toHaveProperty("rawMinutes");
  });
  it("accepts Video or Reel projectType and rejects invalid projectType", () => {
    const reel = validateProjectBrief(form({ ...briefValues, projectType: "Reel", finishedLengthUnit: "seconds", finishedMinutes: "45" }));
    expect(reel.value).toMatchObject({ projectType: "Reel", videoType: "Reel", finishedMinutes: 0.75 });
    expect(projectBriefNotes(null, reel.value!, "single")).toContain("Project type: Reel");
    expect(projectBriefNotes(null, reel.value!, "single")).toContain("Finished runtime: 45 seconds");
    expect(validateProjectBrief(form({ ...briefValues, projectType: "Video" })).value).toMatchObject({ projectType: "Video", videoType: "Video" });
    expect(validateProjectBrief(form({ ...briefValues, projectType: "Cinema" })).errors).toHaveProperty("projectType");
  });
  it("accepts a platform-neutral online video brief", () => expect(validateProjectBrief(form({ ...briefValues, videoType: "Online video" })).value).toMatchObject({ videoType: "Online video" }));
  it.each(["NaN", "Infinity", "-1", "0", "111", "0.01", "1e2"])("ignores removed editing hours %s", editingHours => expect(validateProjectBrief(form({ ...briefValues, editingHours })).value).toMatchObject({ editingMinutes: 0 }));
  it("rejects past and impossible dates", () => {
    expect(validateProjectBrief(form({ ...briefValues, deadline: "2026-02-30" })).errors).toHaveProperty("deadline");
    expect(validateProjectBrief(form({ ...briefValues, deadline: "2020-01-01" })).errors).toHaveProperty("deadline");
  });
  it("enforces 24 elapsed hours and rounds date-only delivery up in Bangladesh time", () => {
    const now = new Date("2026-10-14T10:30:00Z");
    expect(earliestProjectDeliveryDate(now)).toBe("2026-10-16");
    expect(validateProjectBrief(form({ ...briefValues, deadline: "2026-10-15" }), now).errors).toHaveProperty("deadline");
    expect(validateProjectBrief(form({ ...briefValues, deadline: "2026-10-16" }), now).value).toBeDefined();
    expect(earliestProjectDeliveryDate(new Date("2026-10-14T18:00:00Z"))).toBe("2026-10-16");
    expect(earliestProjectDeliveryDate(new Date("2026-12-30T17:59:59Z"))).toBe("2027-01-01");
  });
  it("resolves 24h ultra fast and standard delivery options cleanly", () => {
    const now = new Date("2026-12-06T10:00:00Z");
    const ultraFast = validateProjectBrief(form({ ...briefValues, deadline: "24h" }), now);
    expect(ultraFast.value).toMatchObject({ deadline: "2026-12-07", deliverySpeed: "Ultra fast delivery (24 hours)" });
    expect(projectBriefNotes(null, ultraFast.value!)).toContain("Target date: 2026-12-07 (Ultra fast delivery (24 hours))");

    const standard = validateProjectBrief(form({ ...briefValues, deadline: "standard24h" }), now);
    expect(standard.value).toMatchObject({ deadline: "2026-12-07", deliverySpeed: "Standard (24 hours)" });
    expect(projectBriefNotes(null, standard.value!)).toContain("Target date: 2026-12-07 (Standard (24 hours))");
  });
  it("rejects unsafe footage and unsupported delivery choices", () => {
    expect(validateProjectBrief(form({ ...briefValues, footageUrl: "http://drive.google.com", resolution: "8K", aspectRatio: "other" })).errors).toMatchObject({ footageUrl: expect.any(String), resolution: expect.any(String), aspectRatio: expect.any(String) });
  });
  it("keeps the creator profile and project brief readable without removed preferences", () => {
    const notes = projectBriefNotes(validateCreatorProfile(form(channelValues)).value!, validateProjectBrief(form(briefValues)).value!, "monthly");
    expect(notes).toContain(channelValues.channelName); expect(notes).toContain("Creator profile:"); expect(notes).toContain("YouTube ·"); expect(notes).toContain(briefValues.footageUrl); expect(notes).toContain(briefValues.instructions); expect(notes).toContain("no hours deducted at submission");
    expect(notes).not.toContain("Topic:"); expect(notes).not.toContain("Audience:"); expect(notes).not.toContain("Channel style:"); expect(notes).not.toContain("Channel references:");
    expect(notes).not.toContain("raw footage"); expect(notes).not.toContain("undefined");
  });
  it("does not carry removed profile fields into new project briefs", () => {
    const olderProfile = { channelName: "Creator", niche: "Travel", language: "English", cadence: "Weekly", audience: "Returning viewers" };
    const notes = projectBriefNotes(olderProfile, validateProjectBrief(form(briefValues)).value!);
    expect(notes).not.toContain("Travel");
    expect(notes).not.toContain("English");
    expect(notes).not.toContain("Weekly");
    expect(notes).not.toContain("Returning viewers");
  });
  it("formats brief notes cleanly when the optional creator profile is omitted", () => {
    const notes = projectBriefNotes(null, validateProjectBrief(form(briefValues)).value!, "single");
    expect(notes).toContain("Creator profile: Not provided (optional)");
    expect(notes).toContain(briefValues.footageUrl);
    expect(notes).toContain("Uses one purchased video credit");
  });
  it("includes saved brand assets and editing preferences without a removed audience field", () => {
    const profile = { brandUrl: "https://example.com/kit", brandNotes: "Use navy captions.", editingStyle: "Use simple cuts.", audience: "New creators" };
    const notes = projectBriefNotes(profile, validateProjectBrief(form(briefValues)).value!);
    expect(notes).toContain("Brand assets: https://example.com/kit");
    expect(notes).toContain("Brand guidelines: Use navy captions.");
    expect(notes).toContain("Creator editing preferences: Use simple cuts.");
    expect(notes).not.toContain("Audience: New creators");
    expect(notes).not.toContain("undefined");
  });
});
describe("purchased capacity", () => {
  it("keeps hour and video units distinct", () => { expect(purchaseAllowance("creator", "monthly")).toBe(5760); expect(purchaseAllowance("single-creator", "single")).toBe(1); expect(purchaseAllowance("creator", "single")).toBe(0); expect(purchaseAllowance("unrecognized", "monthly")).toBe(0); });
  it("clamps monthly expiration at month end without a rollover", () => {
    expect(purchaseExpiry(new Date("2026-01-31T12:30:00Z"), "monthly")?.toISOString()).toBe("2026-02-28T12:30:00.000Z");
    expect(purchaseExpiry(new Date("2028-01-31T12:30:00Z"), "monthly")?.toISOString()).toBe("2028-02-29T12:30:00.000Z");
    expect(purchaseExpiry(new Date(), "single")).toBeNull();
  });
  it("handles unapplied migrations without masking database permissions", () => {
    expect(isMissingClientWorkspaceSchema({ message: "select creator_profiles", cause: { code: "42P01" } })).toBe(true);
    expect(isMissingClientWorkspaceSchema({ code: "42501", message: "permission denied for creator_profiles" })).toBe(false);
  });
});
