import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "react-router";
import { data, useActionData, useLoaderData, useNavigation } from "react-router";
import {
  SeoManagerPanel,
  type SeoAiDiscoveryInfo,
  type SeoHealthFinding,
  type SeoIndexNowStatus,
  type SeoInternalLinkSuggestion,
  type SeoPageRecord,
  type SeoRedirectRecord,
  type SeoManagerFeedback,
} from "../components/admin/SeoManagerPanel";
import { AdminPanelShell } from "../components/AdminPanelShell";
import { getSupabaseClient } from "../integrations/supabase/client.server";
import { getDbFromContext } from "../lib/db.server";
import { toPublicAdminUser } from "../lib/admin-public";
import { requireAdminUser, getAdminSession, commitAdminSession } from "../lib/session.server";
import { forbiddenMutation, isSameSiteMutation, readMutationForm } from "../lib/mutation-request.server";
import { consumeUsageLimit } from "../lib/usage-protection.server";
import { DEFAULT_PUBLIC_SITE_ORIGIN, DEFAULT_SEO_DESCRIPTION, DEFAULT_SEO_TITLE, SOCIAL_PREVIEW_IMAGE_PATH, applySeoTitleTemplate, getCanonicalUrl, shouldIndexPage } from "../lib/seo";
import { uploadOgImageToCloudinary } from "../lib/cloudinary.server";
import { PUBLIC_PAGE_PATHS } from "../lib/public-pages";
import { PUBLIC_PAGE_META } from "../lib/public-page-meta";
import { SERVICE_PAGES } from "../lib/services";
import { BLOG_POSTS } from "../lib/blog";
import { getPricingPackages, publicPricingPackages, configuredEditingPackage, configuredPublicEditingPackages } from "../lib/pricing.server";
import { getPortfolioSections, publicPortfolioSections } from "../lib/portfolio.server";
import { getPortfolioVideoSeo } from "../lib/portfolio-video-seo";
import { getPackageFocusKeyword, getPackageSeoDescription, getPackageSeoTitle } from "../lib/package-seo";
import { getPricingCatalogMeta } from "../lib/pricing-seo";
import { resolveWebEnv } from "../lib/context.server";
import { getSiteSettingsSnapshot, saveSearchCrawlingEnabled } from "../lib/site-settings.server";
import {
  deleteSeoPageOverride,
  deleteSeoRedirect,
  getSeoAdminSettings,
  saveSeoGlobalMetadata,
  saveSeoPageOverride,
  saveSeoRedirect,
  SeoSettingsValidationError,
  validatePublicPagePath,
  validateInternalRoutePath,
  type SeoPageOverride,
  type SeoRedirectStatus,
} from "../lib/seo-admin.server";
import { runSeoTechnicalAudit } from "../lib/seo-audit.server";
import { GEO_AI_CRAWLERS, type GeoCrawlerPolicies } from "../lib/geo";
import { runGeoTechnicalAudit } from "../lib/geo-audit.server";
import { getGeoSettings, saveGeoSettings } from "../lib/geo-settings.server";
import { ensureIndexNowKey, getIndexNowStatus, submitIndexNowUrls } from "../lib/indexnow.server";
import { clearNotFoundRecords, dismissNotFoundPath, getNotFoundRecords } from "../lib/seo-not-found.server";

const MAX_SEO_ACTION_BYTES = 32 * 1024;
const MAX_SEO_OG_UPLOAD_BYTES = 5 * 1024 * 1024;
const CANONICAL_ORIGIN = new URL(DEFAULT_PUBLIC_SITE_ORIGIN).origin;

export const meta: MetaFunction = () => [
  { title: "SEO | EdiCut Admin" },
  { name: "robots", content: "noindex,nofollow" },
];

export function headers() {
  return {
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  };
}

export async function loader({ request, context }: LoaderFunctionArgs) {
  const db = getDbFromContext(context);
  const adminUser = await requireAdminUser(request, db, context, new URL(request.url).pathname);
  const settingsDb = getSupabaseClient(context) ? null : db;
  const [seoSettings, siteSettings, geoSettings, pricingPackages, portfolioSections, adminSession, notFoundPaths, indexNow] = await Promise.all([
    getSeoAdminSettings(settingsDb, context),
    getSiteSettingsSnapshot(settingsDb, context),
    getGeoSettings(settingsDb, context, { failOnError: true }),
    getPricingPackages(settingsDb, context),
    getPortfolioSections(settingsDb, context),
    getAdminSession(request.headers.get("Cookie"), context),
    getNotFoundRecords(settingsDb, context),
    getIndexNowStatus(settingsDb, context),
  ]);
  const appUrl = resolveWebEnv(context).APP_URL;
  const pageDefaults = getPageDefaults(publicPricingPackages(pricingPackages), publicPortfolioSections(portfolioSections));
  const pages = pageDefaults.map((page): SeoPageRecord => {
    const saved = seoSettings.pageOverrides.find((item) => item.path === page.path);
    const defaultTitle = applySeoTitleTemplate(page.title, seoSettings.globalMetadata.titleTemplate);
    const defaults = {
      title: defaultTitle,
      description: page.description || seoSettings.globalMetadata.defaultDescription || DEFAULT_SEO_DESCRIPTION,
      canonicalUrl: getCanonicalUrl(appUrl, page.path),
      indexable: shouldIndexPage({
        pathname: page.path,
        appUrl: DEFAULT_PUBLIC_SITE_ORIGIN,
        crawlingEnabled: siteSettings.searchCrawlingEnabled,
        maintenanceModeEnabled: siteSettings.maintenanceModeEnabled,
      }),
      focusKeyword: page.focusKeyword,
      socialTitle: defaultTitle,
      socialDescription: page.description || seoSettings.globalMetadata.defaultDescription || DEFAULT_SEO_DESCRIPTION,
      socialImageUrl: normalizeSocialImageUrl(page.socialImageUrl || SOCIAL_PREVIEW_IMAGE_PATH),
    };
    const overrides = saved ? mapPageOverrideToRecord(saved) : {};
    return {
      id: page.path,
      path: page.path,
      label: page.label,
      defaults,
      overrides,
    };
  });
  const redirects: SeoRedirectRecord[] = seoSettings.redirects.map((item) => ({
    id: item.from,
    sourcePath: item.from,
    destinationUrl: `${CANONICAL_ORIGIN}${item.to}`,
    statusCode: item.status,
    enabled: item.enabled,
  }));

  const aiDiscovery: SeoAiDiscoveryInfo = {
    llmsTxtUrl: `${CANONICAL_ORIGIN}/llms.txt`,
    llmsFullTxtUrl: `${CANONICAL_ORIGIN}/llms-full.txt`,
    serviceCount: SERVICE_PAGES.length,
    blogCount: BLOG_POSTS.length,
    packageCount: configuredPublicEditingPackages(publicPricingPackages(pricingPackages)).length,
  };

  return data({
    adminUser: toPublicAdminUser(adminUser),
    pages,
    redirects,
    searchConsole: { status: "not-connected" as const, propertyUrl: "sc-domain:edicut.com" },
    notFoundPaths,
    indexNow: indexNow as SeoIndexNowStatus,
    aiDiscovery,
    geoSettings,
    globalSettings: {
      ...seoSettings.globalMetadata,
      allowIndexing: siteSettings.searchCrawlingEnabled,
    },
  }, {
    headers: {
      "Set-Cookie": await commitAdminSession(adminSession, { maxAge: 60 * 60 * 2 }, context),
    },
  });
}

export async function action({ request, context }: ActionFunctionArgs) {
  if (!isSameSiteMutation(request)) return forbiddenMutation();
  const db = getDbFromContext(context);
  const admin = await requireAdminUser(request, db, context, new URL(request.url).pathname);
  if (!admin.active || admin.role !== "admin") return { feedback: errorFeedback("Admin access is required to change SEO settings.") };
  const limit = await consumeUsageLimit({
    request,
    context,
    bindingName: "USER_ACTION_LIMITER",
    key: `admin-seo:${admin.id}`,
    localLimit: 30,
    localPeriodSeconds: 60,
  });
  if (limit !== "allowed") {
    return {
      feedback: errorFeedback(
        limit === "limited"
          ? "Too many SEO actions in a short time. Wait a minute and try again."
          : "Usage protection is temporarily unavailable. Try again shortly.",
      ),
    };
  }
  const contentType = request.headers.get("Content-Type")?.toLowerCase() || "";
  const isMultipart = contentType.startsWith("multipart/form-data");
  const form = await readMutationForm(request, isMultipart ? MAX_SEO_OG_UPLOAD_BYTES : MAX_SEO_ACTION_BYTES);
  if (!form) return { feedback: errorFeedback("The request could not be read or exceeds the SEO upload limit.") };
  const settingsDb = getSupabaseClient(context) ? null : db;
  const intent = String(form.get("intent") || "");

  try {
    if (intent === "run-audit") {
      const audit = await runSeoTechnicalAudit({ maxPages: 150, concurrency: 8, timeoutMs: 4_000 });
      const priority = { error: 0, warning: 1, info: 2 };
      const findings: SeoHealthFinding[] = [...audit.issues]
        .sort((left, right) => priority[left.severity] - priority[right.severity])
        .slice(0, 400).map((issue) => ({
        id: issue.id,
        severity: issue.severity === "info" ? "notice" : issue.severity,
        title: issue.code.replaceAll("_", " "),
        detail: issue.message,
        pagePath: issue.path,
        recommendation: issue.recommendation,
      }));
      const internalLinkSuggestions: SeoInternalLinkSuggestion[] = audit.suggestions.slice(0, 100).map((item) => ({
        id: `${item.sourcePath}::${item.targetPath}`,
        sourcePath: item.sourcePath,
        targetPath: item.targetPath,
        anchorText: item.anchorText,
        reason: item.reason,
      }));
      return {
        feedback: successFeedback(`Scanned ${audit.pages.length} of ${audit.limits.requestedPageCount} public pages.`),
        findings,
        internalLinkSuggestions,
        lastAuditAt: audit.auditedAt,
        healthCoverage: { ...audit.limits, totalFindings: audit.issues.length },
      };
    }

    if (intent === "run-geo-audit") {
      const geoAudit = await runGeoTechnicalAudit({ maxPages: 24, concurrency: 6, timeoutMs: 4_000 });
      return {
        feedback: successFeedback(`GEO audit completed (${geoAudit.overallScore}/100 across ${geoAudit.pages.length} pages).`),
        geoAudit,
      };
    }

    if (intent === "save-geo-crawlers") {
      const current = await getGeoSettings(settingsDb, context, { failOnError: true });
      const nextCrawlers = { ...current.crawlers } as GeoCrawlerPolicies;
      for (const crawler of GEO_AI_CRAWLERS) {
        nextCrawlers[crawler.id] = form.get(`crawler:${crawler.id}`) === "on";
      }
      await saveGeoSettings(
        settingsDb,
        {
          ...current,
          crawlers: nextCrawlers,
          includeLlmsDirectiveInRobots: form.get("includeLlmsDirectiveInRobots") === "on",
        },
        context,
      );
      return { feedback: successFeedback("AI crawler access policy saved for /robots.txt.") };
    }

    if (intent === "save-geo-entity") {
      const current = await getGeoSettings(settingsDb, context, { failOnError: true });
      const brandSummary = readField(form, "brandSummary", 420);
      const areaServed = readField(form, "areaServed", 100);
      const keyFacts = splitLinesField(form, "keyFacts", 2_500);
      const knowsAbout = splitListField(form, "knowsAbout", 1_500);
      const sameAs = splitLinesField(form, "sameAs", 3_000);
      const targetPrompts = splitLinesField(form, "targetPrompts", 3_000);
      await saveGeoSettings(
        settingsDb,
        {
          ...current,
          entity: {
            brandSummary,
            keyFacts,
            knowsAbout,
            areaServed,
            sameAs,
            targetPrompts,
          },
        },
        context,
      );
      return { feedback: successFeedback("Brand entity & llms.txt profile saved.") };
    }

    if (intent === "save-global-settings") {
      const titleTemplate = readField(form, "titleTemplate", 100);
      const defaultDescription = readField(form, "defaultDescription", 320);
      await saveSeoGlobalMetadata(settingsDb, { titleTemplate, defaultDescription }, context);
      await saveSearchCrawlingEnabled(settingsDb, form.get("allowIndexing") === "on", context);
      return { feedback: successFeedback("Site-wide SEO defaults saved.") };
    }

    if (intent === "save-page-metadata") {
      const path = validatePublicPagePath(readField(form, "pageId", 512));
      const override: SeoPageOverride = {
        path,
        title: readField(form, "title", 70),
        description: readField(form, "description", 320),
        canonicalPath: canonicalUrlToPath(readField(form, "canonicalUrl", 2048)),
        indexable: form.get("indexable") === "on",
        focusKeyword: readField(form, "focusKeyword", 100),
        socialTitle: readField(form, "socialTitle", 70),
        socialDescription: readField(form, "socialDescription", 200),
        socialImageUrl: readField(form, "socialImageUrl", 2048),
      };
      await saveSeoPageOverride(settingsDb, override, context);
      const indexNowStatus = await getIndexNowStatus(settingsDb, context);
      if (indexNowStatus.key && override.indexable !== false) {
        await submitIndexNowUrls({
          db: settingsDb,
          context,
          key: indexNowStatus.key,
          urls: [getCanonicalUrl(DEFAULT_PUBLIC_SITE_ORIGIN, path)],
        }).catch(() => {});
      }
      return { feedback: successFeedback(`Metadata for ${path} saved.`) };
    }

    if (intent === "regenerate-og-image") {
      const path = validatePublicPagePath(readField(form, "pageId", 512));
      const ogFile = form.get("ogImage");
      if (!(ogFile instanceof File) || ogFile.size === 0) {
        return { feedback: errorFeedback("No captured OG image was received. Try regenerating again.") };
      }
      const uploaded = await uploadOgImageToCloudinary(ogFile, path, context);
      const currentSettings = await getSeoAdminSettings(settingsDb, context);
      const existing = currentSettings.pageOverrides.find((item) => item.path === path);
      const nextOverride: SeoPageOverride = {
        ...(existing ?? {}),
        path,
        socialImageUrl: uploaded.secure_url,
      };
      await saveSeoPageOverride(settingsDb, nextOverride, context);
      const indexNowStatus = await getIndexNowStatus(settingsDb, context);
      if (indexNowStatus.key && nextOverride.indexable !== false) {
        await submitIndexNowUrls({
          db: settingsDb,
          context,
          key: indexNowStatus.key,
          urls: [getCanonicalUrl(DEFAULT_PUBLIC_SITE_ORIGIN, path)],
        }).catch(() => {});
      }
      return {
        feedback: successFeedback(`Regenerated OG image for ${path} from the latest live page view.`),
        regeneratedPageId: path,
        regeneratedSocialImageUrl: uploaded.secure_url,
      };
    }

    if (intent === "delete-page-metadata") {
      const path = validatePublicPagePath(readField(form, "pageId", 512));
      await deleteSeoPageOverride(settingsDb, path, context);
      return { feedback: successFeedback(`Metadata overrides for ${path} reset to page defaults.`) };
    }

    if (intent === "create-redirect") {
      const from = readField(form, "sourcePath", 512);
      const to = canonicalUrlToPath(readField(form, "destinationUrl", 2048), true, true);
      if (!to) throw new SeoSettingsValidationError("Enter a destination path on edicut.com.");
      const status = parseRedirectStatus(readField(form, "statusCode", 3));
      await saveSeoRedirect(settingsDb, { from, to, status, enabled: true }, context);
      return { feedback: successFeedback(`Redirect from ${from} added.`) };
    }

    if (intent === "update-redirect") {
      const from = readField(form, "redirectId", 512);
      const current = (await getSeoAdminSettings(settingsDb, context)).redirects.find((item) => item.from === from);
      if (!current) return { feedback: errorFeedback("That redirect no longer exists. Refresh and try again.") };
      const enabled = form.get("enabled") === "on";
      await saveSeoRedirect(settingsDb, { ...current, enabled }, context);
      return { feedback: successFeedback(`Redirect from ${from} ${enabled ? "enabled" : "paused"}.`) };
    }

    if (intent === "delete-redirect") {
      const from = readField(form, "redirectId", 512);
      await deleteSeoRedirect(settingsDb, from, context);
      return { feedback: successFeedback(`Redirect from ${from} deleted.`) };
    }

    if (intent === "dismiss-404") {
      const path = readField(form, "path", 512);
      await dismissNotFoundPath(settingsDb, path, context);
      return { feedback: successFeedback(`Dismissed 404 entry for ${path}.`) };
    }

    if (intent === "clear-404s") {
      await clearNotFoundRecords(settingsDb, context);
      return { feedback: successFeedback("Cleared all recorded 404 requests.") };
    }

    if (intent === "generate-indexnow-key") {
      const key = await ensureIndexNowKey(settingsDb, context);
      return { feedback: successFeedback(`IndexNow key saved (${key.slice(0, 8)}…). Verification file live at /indexnow-key.txt.`) };
    }

    if (intent === "ping-indexnow") {
      const status = await getIndexNowStatus(settingsDb, context);
      const key = status.key ?? await ensureIndexNowKey(settingsDb, context);
      const [packages, portfolioSections] = await Promise.all([
        getPricingPackages(settingsDb, context).then(publicPricingPackages),
        getPortfolioSections(settingsDb, context).then(publicPortfolioSections),
      ]);
      const portfolioVideoPaths = portfolioSections.flatMap((section) =>
        section.videos.flatMap((video) => {
          const seo = getPortfolioVideoSeo(video, section);
          return seo ? [seo.path] : [];
        }),
      );
      const urls = [
        ...PUBLIC_PAGE_PATHS.map((path) => getCanonicalUrl(DEFAULT_PUBLIC_SITE_ORIGIN, path)),
        ...packages.map((pkg) => getCanonicalUrl(DEFAULT_PUBLIC_SITE_ORIGIN, `/pricing/${pkg.slug}`)),
        ...portfolioVideoPaths.map((path) => getCanonicalUrl(DEFAULT_PUBLIC_SITE_ORIGIN, path)),
      ];
      const result = await submitIndexNowUrls({ db: settingsDb, context, key, urls });
      return result.ok
        ? { feedback: successFeedback(`Submitted ${result.submittedCount} canonical URLs to IndexNow (HTTP ${result.status}).`) }
        : { feedback: errorFeedback(result.error ?? `IndexNow submission failed (HTTP ${result.status}).`) };
    }

    return { feedback: errorFeedback("Choose a supported SEO action.") };
  } catch (error) {
    if (error instanceof SeoSettingsValidationError) return { feedback: errorFeedback(error.message) };
    console.error("SEO admin action failed.", error);
    return { feedback: errorFeedback("The SEO change could not be saved. Check the database connection and try again.") };
  }
}

function mapPageOverrideToRecord(override: SeoPageOverride): SeoPageRecord["overrides"] {
  return {
    ...(override.title !== undefined ? { title: override.title } : {}),
    ...(override.description !== undefined ? { description: override.description } : {}),
    ...(override.canonicalPath !== undefined ? { canonicalUrl: getCanonicalUrl(DEFAULT_PUBLIC_SITE_ORIGIN, override.canonicalPath) } : {}),
    ...(override.indexable !== undefined ? { indexable: override.indexable } : {}),
    ...(override.focusKeyword !== undefined ? { focusKeyword: override.focusKeyword } : {}),
    ...(override.socialTitle !== undefined ? { socialTitle: override.socialTitle } : {}),
    ...(override.socialDescription !== undefined ? { socialDescription: override.socialDescription } : {}),
    ...(override.socialImageUrl !== undefined ? { socialImageUrl: normalizeSocialImageUrl(override.socialImageUrl) } : {}),
  };
}

function normalizeSocialImageUrl(value: string) {
  try { return new URL(value, DEFAULT_PUBLIC_SITE_ORIGIN).toString(); }
  catch { return value; }
}

function canonicalUrlToPath(value: string, required = false, allowAnyLocalPath = false) {
  const raw = value.trim();
  if (!raw) {
    if (required) throw new SeoSettingsValidationError("Enter a destination path on edicut.com.");
    return undefined;
  }
  let url: URL;
  try { url = new URL(raw, `${CANONICAL_ORIGIN}/`); }
  catch { throw new SeoSettingsValidationError("Enter a valid edicut.com URL or local path."); }
  const isEdiCutHost = url.hostname.toLowerCase() === "edicut.com" || url.hostname.toLowerCase() === "www.edicut.com";
  if (url.protocol !== "https:" || !isEdiCutHost || url.port || url.search || url.hash || url.username || url.password) {
    throw new SeoSettingsValidationError("Use a clean HTTPS URL on edicut.com with no query or fragment.");
  }
  return allowAnyLocalPath
    ? validateInternalRoutePath(url.pathname, "Destination path")
    : validatePublicPagePath(url.pathname, "Canonical path");
}

function parseRedirectStatus(value: string): SeoRedirectStatus {
  if (value === "301" || value === "302" || value === "307" || value === "308") return Number(value) as SeoRedirectStatus;
  throw new SeoSettingsValidationError("Choose a supported redirect status.");
}

function readField(form: FormData, key: string, maxLength: number) {
  const value = form.get(key);
  if (typeof value !== "string") throw new SeoSettingsValidationError(`Enter a valid ${key} value.`);
  const trimmed = value.trim();
  if (trimmed.length > maxLength) throw new SeoSettingsValidationError(`${key} must be ${maxLength} characters or fewer.`);
  return trimmed;
}

function splitLinesField(form: FormData, key: string, maxLength: number) {
  return readField(form, key, maxLength)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function splitListField(form: FormData, key: string, maxLength: number) {
  return readField(form, key, maxLength)
    .split(/[,\r\n]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function errorFeedback(message: string): SeoManagerFeedback {
  return { kind: "error", message };
}

function successFeedback(message: string): SeoManagerFeedback {
  return { kind: "success", message };
}

function getPageDefaults(
  pricingPackages: ReturnType<typeof publicPricingPackages>,
  portfolioSections: ReturnType<typeof publicPortfolioSections> = [],
) {
  const pages: Array<{ path: string; label: string; title: string; description: string; focusKeyword?: string; socialTitle?: string; socialDescription?: string; socialImageUrl?: string }> = [];
  const byPath = new Map<string, typeof pages[number]>();
  const editingPackages = configuredPublicEditingPackages(pricingPackages);
  const add = (page: typeof pages[number]) => { byPath.set(page.path, page); };
  const blogPostsByPath = new Map(BLOG_POSTS.map((post) => [`/blog/${post.slug}`, post]));
  const servicesByPath = new Map(SERVICE_PAGES.map((service) => [`/services/${service.slug}`, service]));

  for (const path of PUBLIC_PAGE_PATHS) {
    const service = servicesByPath.get(path);
    const post = blogPostsByPath.get(path);
    const staticMeta = PUBLIC_PAGE_META[path as keyof typeof PUBLIC_PAGE_META];
    if (service) {
      add({ path, label: service.title, title: service.metaTitle, description: service.description, focusKeyword: service.focusKeyword ?? service.title.toLocaleLowerCase() });
    } else if (post) {
      add({ path, label: post.title, title: post.seoTitle, description: post.description, focusKeyword: post.primaryKeyword, socialTitle: post.seoTitle, socialImageUrl: post.socialImage });
    } else if (staticMeta) {
      add({ path, ...staticMeta });
    } else if (path === "/pricing") {
      const metadata = getPricingCatalogMeta(editingPackages, "single");
      add({ path, label: "Pricing", ...metadata, focusKeyword: "video editing pricing" });
    } else if (path === "/pricing/monthly-packages") {
      const metadata = getPricingCatalogMeta(editingPackages, "monthly");
      add({ path, label: "Monthly packages", ...metadata, focusKeyword: "monthly video editing retainer" });
    } else {
      const label = path.split("/").filter(Boolean).at(-1)?.replaceAll("-", " ") ?? path;
      add({ path, label, title: `${label.replace(/\b\w/g, (letter) => letter.toUpperCase())} | EdiCut`, description: DEFAULT_SEO_DESCRIPTION });
    }
  }

  for (const record of pricingPackages) {
    const editingPackage = configuredEditingPackage(record.slug, pricingPackages);
    if (!editingPackage) continue;
    add({
      path: `/pricing/${editingPackage.slug}`,
      label: `${editingPackage.name} package`,
      title: getPackageSeoTitle(editingPackage),
      description: getPackageSeoDescription(editingPackage),
      focusKeyword: getPackageFocusKeyword(editingPackage),
    });
  }

  for (const section of portfolioSections) {
    for (const video of section.videos) {
      const seo = getPortfolioVideoSeo(video, section);
      if (!seo) continue;
      add({
        path: seo.path,
        label: `${video.title} (${seo.category} video)`,
        title: seo.title,
        description: seo.description,
        focusKeyword: seo.keyword,
        socialTitle: seo.title,
        socialDescription: seo.description,
        socialImageUrl: seo.thumbnailUrl,
      });
    }
  }

  for (const path of PUBLIC_PAGE_PATHS) {
    if (!byPath.has(path)) {
      const label = path.split("/").filter(Boolean).at(-1)?.replaceAll("-", " ") ?? "Home";
      add({ path, label, title: `${label.replace(/\b\w/g, (letter) => letter.toUpperCase())} | EdiCut`, description: DEFAULT_SEO_DESCRIPTION });
    }
  }

  return [...byPath.values()];
}

export default function AdminSeoRoute() {
  const { adminUser, pages, redirects, searchConsole, notFoundPaths, indexNow, aiDiscovery, geoSettings, globalSettings } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();

  return (
    <AdminPanelShell title="SEO" activeTab="seo" account={{ name: adminUser.name || "Admin", detail: adminUser.email }}>
      <div className="admin-mobile-route admin-mobile-route--seo"><SeoManagerPanel
        pages={pages}
        findings={actionData?.findings ?? []}
        redirects={redirects}
        notFoundPaths={notFoundPaths}
        searchConsole={searchConsole}
        internalLinkSuggestions={actionData?.internalLinkSuggestions ?? []}
        indexNow={indexNow}
        aiDiscovery={aiDiscovery}
        geoSettings={geoSettings}
        geoAudit={actionData?.geoAudit ?? null}
        globalSettings={globalSettings}
        lastAuditAt={actionData?.lastAuditAt}
        healthCoverage={actionData?.healthCoverage}
        feedback={actionData?.feedback}
        isSubmitting={navigation.state !== "idle"}
      /></div>
    </AdminPanelShell>
  );
}
