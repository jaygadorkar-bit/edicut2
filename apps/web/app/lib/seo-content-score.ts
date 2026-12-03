export type SeoCheckStatus = "pass" | "warn" | "fail";

export type SeoScoreCheck = {
  id: string;
  label: string;
  status: SeoCheckStatus;
  detail: string;
  points: number;
  maxPoints: number;
};

export type SeoContentScoreResult = {
  score: number;
  grade: "good" | "ok" | "needs-work";
  checks: SeoScoreCheck[];
};

export type SeoContentScoreInput = {
  path: string;
  title: string;
  description: string;
  focusKeyword?: string;
  canonicalUrl?: string;
  indexable: boolean;
  socialTitle?: string;
  socialDescription?: string;
  socialImageUrl?: string;
};

function normalizeText(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9\s]+/g, " ").replace(/\s+/g, " ").trim();
}

function keywordMatchesText(text: string, keyword: string) {
  const normText = normalizeText(text);
  const normKeyword = normalizeText(keyword);
  if (!normKeyword) return false;
  if (normText.includes(normKeyword)) return true;
  const tokens = normKeyword.split(" ").filter((token) => token.length >= 3);
  if (tokens.length === 0) return false;
  const matched = tokens.filter((token) => normText.includes(token)).length;
  return matched / tokens.length >= 0.75;
}

function urlAlignsWithKeyword(path: string, keyword: string) {
  const normPath = normalizeText(path.replaceAll("/", " ").replaceAll("-", " "));
  const normKeyword = normalizeText(keyword);
  if (!normPath || !normKeyword) return false;
  if (keywordMatchesText(normPath, normKeyword)) return true;

  const pathTokens = normPath.split(" ").filter((token) => token.length >= 3);
  const kwTokens = normKeyword.split(" ").filter((token) => token.length >= 3);
  if (pathTokens.length === 0 || kwTokens.length === 0) return false;

  const tokenMatches = (a: string, b: string) =>
    a === b || (a.length >= 3 && b.startsWith(a)) || (b.length >= 3 && a.startsWith(b));

  const hasDirectOverlap = pathTokens.some((pt) => kwTokens.some((kt) => tokenMatches(pt, kt)));
  if (hasDirectOverlap) return true;

  // Canonical `/pricing/:slug` package paths align with package/pricing focus keywords.
  if (path.startsWith("/pricing/") && kwTokens.some((kt) => kt === "package" || kt === "packages" || kt === "pricing")) {
    return true;
  }

  return false;
}

/**
 * Rank Math-inspired on-page SEO scorer (0–100) for title, description, focus keyword,
 * URL slug alignment, canonical/indexability, and social sharing metadata.
 */
export function evaluateSeoContentScore(input: SeoContentScoreInput): SeoContentScoreResult {
  const title = input.title.trim();
  const description = input.description.trim();
  const keyword = (input.focusKeyword ?? "").trim();
  const hasKeyword = keyword.length >= 2;
  const checks: SeoScoreCheck[] = [];

  // 1. Focus keyword defined (10 pts)
  checks.push({
    id: "focus-keyword",
    label: "Focus keyword set",
    status: hasKeyword ? "pass" : "warn",
    detail: hasKeyword ? `Targeting “${keyword}”.` : "Set a focus keyword to evaluate keyword placement.",
    points: hasKeyword ? 10 : 0,
    maxPoints: 10,
  });

  // 2. Title length (15 pts)
  const titleLen = title.length;
  const titleLengthStatus: SeoCheckStatus =
    titleLen >= 30 && titleLen <= 60 ? "pass"
      : titleLen >= 20 && titleLen <= 70 ? "warn"
        : "fail";
  checks.push({
    id: "title-length",
    label: "SEO title length (30–60 chars)",
    status: titleLengthStatus,
    detail: `${titleLen} characters${titleLengthStatus === "pass" ? " — ideal for Google SERPs." : titleLen > 60 ? " — may truncate in search results." : " — consider expanding with descriptive keywords."}`,
    points: titleLengthStatus === "pass" ? 15 : titleLengthStatus === "warn" ? 8 : 0,
    maxPoints: 15,
  });

  // 3. Focus keyword in SEO title (20 pts)
  const kwInTitle = hasKeyword && keywordMatchesText(title, keyword);
  const kwNearStart = kwInTitle && normalizeText(title).indexOf(normalizeText(keyword).split(" ")[0] ?? "") <= 20;
  checks.push({
    id: "keyword-in-title",
    label: "Focus keyword in SEO title",
    status: !hasKeyword ? "warn" : kwInTitle ? "pass" : "fail",
    detail: !hasKeyword
      ? "Add a focus keyword to check title relevance."
      : kwNearStart
        ? "Focus keyword appears prominently near the start of the title."
        : kwInTitle
          ? "Focus keyword is present in the title."
          : "Include your focus keyword in the SEO title.",
    points: !hasKeyword ? 10 : kwNearStart ? 20 : kwInTitle ? 16 : 0,
    maxPoints: 20,
  });

  // 4. Meta description length (15 pts)
  const descLen = description.length;
  const descLengthStatus: SeoCheckStatus =
    descLen >= 110 && descLen <= 160 ? "pass"
      : descLen >= 70 && descLen <= 200 ? "warn"
        : "fail";
  checks.push({
    id: "description-length",
    label: "Meta description length (110–160 chars)",
    status: descLengthStatus,
    detail: `${descLen} characters${descLengthStatus === "pass" ? " — optimal snippet length." : descLen > 160 ? " — may be trimmed in search snippets." : " — add clearer value proposition copy."}`,
    points: descLengthStatus === "pass" ? 15 : descLengthStatus === "warn" ? 8 : 0,
    maxPoints: 15,
  });

  // 5. Focus keyword in meta description (15 pts)
  const kwInDesc = hasKeyword && keywordMatchesText(description, keyword);
  checks.push({
    id: "keyword-in-description",
    label: "Focus keyword in meta description",
    status: !hasKeyword ? "warn" : kwInDesc ? "pass" : "fail",
    detail: !hasKeyword
      ? "Add a focus keyword to verify snippet alignment."
      : kwInDesc
        ? "Focus keyword is echoed in the meta description."
        : "Work the focus keyword naturally into the meta description.",
    points: !hasKeyword ? 8 : kwInDesc ? 15 : 0,
    maxPoints: 15,
  });

  // 6. Focus keyword in URL slug (10 pts)
  const isHome = input.path === "/";
  const kwInUrl = isHome || (hasKeyword && urlAlignsWithKeyword(input.path, keyword));
  checks.push({
    id: "keyword-in-url",
    label: "URL slug relevance",
    status: isHome ? "pass" : !hasKeyword ? "warn" : kwInUrl ? "pass" : "warn",
    detail: isHome
      ? "Homepage root URL is canonical."
      : kwInUrl
        ? `URL path (${input.path}) aligns with focus keyword.`
        : `Path (${input.path}) does not directly include the focus keyword.`,
    points: isHome || kwInUrl ? 10 : 5,
    maxPoints: 10,
  });

  // 7. Social sharing metadata (10 pts)
  const hasSocial = Boolean(input.socialTitle?.trim()) && Boolean(input.socialDescription?.trim()) && Boolean(input.socialImageUrl?.trim()?.startsWith("https://"));
  checks.push({
    id: "social-metadata",
    label: "Open Graph & social image",
    status: hasSocial ? "pass" : "warn",
    detail: hasSocial ? "Social title, description, and HTTPS preview image are set." : "Complete social title, description, and HTTPS preview image.",
    points: hasSocial ? 10 : 4,
    maxPoints: 10,
  });

  // 8. Indexability & canonical (5 pts)
  const hasCanonical = Boolean(input.canonicalUrl?.trim()?.startsWith("https://"));
  const indexOk = input.indexable && hasCanonical;
  checks.push({
    id: "indexability",
    label: "Indexable with HTTPS canonical",
    status: indexOk ? "pass" : "warn",
    detail: indexOk ? "Page is indexable with a clean HTTPS canonical URL." : !input.indexable ? "Page is currently set to noindex." : "Missing HTTPS canonical URL.",
    points: indexOk ? 5 : 0,
    maxPoints: 5,
  });

  const earned = checks.reduce((sum, item) => sum + item.points, 0);
  const total = checks.reduce((sum, item) => sum + item.maxPoints, 0);
  const score = Math.round((earned / total) * 100);
  const grade = score >= 80 ? "good" : score >= 55 ? "ok" : "needs-work";

  return { score, grade, checks };
}
