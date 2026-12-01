import { z } from "zod";

export const MARKETING_TEXT_CATEGORIES = [
  "client-outreach",
  "social-caption",
  "email",
  "ad-copy",
  "other",
] as const;

export const marketingTextCategoryLabels: Record<(typeof MARKETING_TEXT_CATEGORIES)[number], string> = {
  "client-outreach": "Client outreach",
  "social-caption": "Social caption",
  email: "Email",
  "ad-copy": "Ad copy",
  other: "Other",
};

export const marketingTextMaterialSchema = z.object({
  title: z.string().trim().min(1).max(120),
  category: z.enum(MARKETING_TEXT_CATEGORIES),
  content: z.string().trim().min(1).max(20_000),
});

export type MarketingTextCategory = (typeof MARKETING_TEXT_CATEGORIES)[number];
export type MarketingTextMaterialInput = z.infer<typeof marketingTextMaterialSchema>;
