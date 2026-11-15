import { describe, expect, it } from "vitest";
import {
  FIRST_ORDER_OFFER_COOLDOWN_MS,
  isFirstOrderOfferCoolingDown,
} from "./first-order-offer.client";

describe("first-order offer display cooldown", () => {
  const now = 1_800_000_000_000;

  it("allows visitors who have not seen the offer", () => {
    expect(isFirstOrderOfferCoolingDown(null, now)).toBe(false);
  });

  it("suppresses another display before 30 minutes have passed", () => {
    expect(isFirstOrderOfferCoolingDown(String(now - FIRST_ORDER_OFFER_COOLDOWN_MS + 1), now)).toBe(true);
  });

  it("allows the offer again at the 30-minute boundary", () => {
    expect(isFirstOrderOfferCoolingDown(String(now - FIRST_ORDER_OFFER_COOLDOWN_MS), now)).toBe(false);
  });

  it("keeps the cooldown if the browser clock moves backward", () => {
    expect(isFirstOrderOfferCoolingDown(String(now + 5 * 60 * 1000), now)).toBe(true);
  });

  it("ignores an invalid stored timestamp", () => {
    expect(isFirstOrderOfferCoolingDown("not-a-timestamp", now)).toBe(false);
  });
});
