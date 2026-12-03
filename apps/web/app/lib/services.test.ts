import { describe, expect, it } from "vitest";
import { getServiceBySlug, SERVICE_PAGES } from "./services";

describe("public service content", () => {
  it("keeps published URLs and search snippets distinct", () => {
    const slugs = SERVICE_PAGES.map((service) => service.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(new Set(SERVICE_PAGES.map((service) => service.metaTitle)).size).toBe(slugs.length);
    expect(new Set(SERVICE_PAGES.map((service) => service.description)).size).toBe(slugs.length);

    for (const service of SERVICE_PAGES) {
      expect(service.slug).toMatch(/^[a-z]+(?:-[a-z]+)*$/);
      expect(service.metaTitle.length).toBeLessThanOrEqual(75);
      expect(service.description.length).toBeLessThanOrEqual(180);
      expect(service.preparation.length).toBeGreaterThanOrEqual(3);
      expect(service.deliverables.length).toBeGreaterThanOrEqual(3);
      expect(service.questions.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("only links to other published services", () => {
    for (const service of SERVICE_PAGES) {
      expect(service.relatedSlugs.length).toBeGreaterThan(0);
      expect(new Set(service.relatedSlugs).size).toBe(service.relatedSlugs.length);
      for (const relatedSlug of service.relatedSlugs) {
        expect(relatedSlug).not.toBe(service.slug);
        expect(getServiceBySlug(relatedSlug)).toBeDefined();
      }
    }
  });

  it("positions the YouTube page as a done-for-you editor for creators", () => {
    const youtube = getServiceBySlug("youtube-video-editing");

    expect(youtube).toMatchObject({
      heading: "Hire a YouTube video editor for your channel",
      metaTitle: "Hire a YouTube Video Editor for Your Channel | EdiCut",
    });
    expect(youtube?.description).toMatch(/YouTube video editor/i);
    expect(youtube?.questions.some((item) => /editing app or a service/i.test(item.question))).toBe(true);
    expect(youtube?.questions.some((item) => /compare before hiring/i.test(item.question))).toBe(true);
  });

  it("answers short-form hiring intent without cannibalizing Instagram Reels service", () => {
    const shortForm = getServiceBySlug("short-form-video-editing");
    const reels = getServiceBySlug("instagram-reels-editing");

    expect(shortForm?.metaTitle).toBe("Short-Form Video Editing Service | YouTube Shorts | EdiCut");
    expect(reels?.metaTitle).toBe("Hire an Instagram Reels Video Editor | 9:16 Edits | EdiCut");
    expect(shortForm?.heading).toMatch(/^Instagram Reels editor & short-form video editing$/i);
    expect(shortForm?.summary).toMatch(/hire an Instagram Reels editor/i);
    expect(shortForm?.questions.some(({ question, answer }) => /single video/i.test(question) && /price.*revisions/i.test(answer))).toBe(true);
  });

  it("publishes a substantive real-estate editing page for the homepage audience card", () => {
    const realEstate = getServiceBySlug("real-estate-video-editing");

    expect(realEstate).toMatchObject({
      heading: "Real estate video editing for property tours",
      metaTitle: "Real Estate Video Editing Service | Property Tours | EdiCut",
      format: "Property tours and listing videos",
    });
    expect(realEstate?.description.length).toBeLessThanOrEqual(180);
    expect(realEstate?.preparation.length).toBeGreaterThanOrEqual(4);
    expect(realEstate?.questions.some((item) => /property tour|listing video/i.test(item.question))).toBe(true);
  });

  it("does not resolve unknown or incomplete service paths", () => {
    expect(getServiceBySlug(undefined)).toBeUndefined();
    expect(getServiceBySlug("")).toBeUndefined();
    expect(getServiceBySlug("unknown-service")).toBeUndefined();
    expect(getServiceBySlug("youtube-video-editing/extra")).toBeUndefined();
  });
});
