import { formatPackagePrice, SUBSCRIPTION_PACKAGES } from "../../lib/subscriptions";

export const navLinks = [
  { label: "Home", to: "/" },
  { label: "Pricing", to: "/pricing" },
  { label: "Portfolio", to: "/portfolio" },
  { label: "Contact", to: "/contact" },
];

export const legalLinks = [
  { label: "Privacy", to: "/privacy" },
  { label: "Terms", to: "/terms" },
  { label: "FAQ", to: "/faq" },
];

export const plans = SUBSCRIPTION_PACKAGES.map((plan) => ({
  name: plan.name,
  slug: plan.slug,
  price: formatPackagePrice(plan.basePrice),
  description: plan.description,
  features: plan.features,
  popular: plan.slug === "creator-plus",
}));

export const workflow = [
  ["01", "Choose your plan", "Pick the editing lane that matches your upload rhythm and content scope.", "sell"],
  ["02", "Share your footage", "Keep large files in your own storage and add private sharing links, references, and notes to the project.", "cloud_upload"],
  ["03", "Review and approve", "Leave timestamped notes, request revisions, and approve the final export.", "rate_review"],
];

export const faqs = [
  ["How fast can you deliver my edited videos?", "Your very first edit takes up to 48 hours while we dial in your channel’s style and pacing. After that, we deliver first drafts for standard long-form videos—and finished short-form edits—within 24 hours."],
  ["What content types do you edit?", "Talking-head videos, podcasts, gaming, education, vlogs, product reviews, Shorts, Reels, and TikToks."],
  ["What is your revision policy?", "Single-video packages include the listed revision rounds. Monthly editing and revisions use your reserved editing hours. We agree the scope before production starts."],
  ["Can I change my editing package?", "Contact us to discuss a different package for your next project or billing period. We confirm any changes to scope, price, and timing before you pay."],
  ["Do I get a dedicated video editor and project manager?", "Yes—you’re paired with a dedicated editor who learns your style, plus a dedicated project manager who takes the workload off your plate by supervising every video end to end so you don’t have to. If your primary editor is ever unavailable, a trained studio backup editor steps in seamlessly so your schedule never stalls."],
];
