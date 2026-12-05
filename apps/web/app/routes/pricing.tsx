import type { LinksFunction, LoaderFunctionArgs, MetaFunction } from "react-router";
import { useLoaderData, useSearchParams } from "react-router";
import { PageShell } from "../components/site/Marketing.js";
import { PricingPacks } from "../components/site/PricingPacks";
import { PricingWorkflowFilm } from "../components/site/PricingWorkflowFilm";
import { getSupabaseClient } from "../integrations/supabase/client.server";
import { getDbFromContext } from "../lib/db.server";
import { configuredPublicEditingPackages, getPricingPackages } from "../lib/pricing.server";
import { shouldSuppressFirstOrderOffer } from "../lib/first-order-offer.server.ts";
import { createBreadcrumbStructuredData, createRouteMeta } from "../lib/seo";
import { createPricingCatalogStructuredData, createPricingFaqStructuredData, getPricingCatalogMeta } from "../lib/pricing-seo";
import { PRICING_FAQS } from "../lib/pricing-faq";
import pricingStyles from "../styles/pricing.css?url";
import priceStyles from "../styles/package-prices.css?url";

export const links: LinksFunction = () => [{ rel: "stylesheet", href: pricingStyles }, { rel: "stylesheet", href: priceStyles }];

export const meta: MetaFunction<typeof loader> = (args) => {
  const packages = args.loaderData?.packages ?? [];
  // The query variant is a convenience for choosing the tab. The dedicated
  // monthly route owns monthly search metadata and schema so /pricing stays
  // consistent with its canonical single-video catalog.
  const pageMeta = getPricingCatalogMeta(packages, "single");
  const routeMeta = createRouteMeta(args, pageMeta.title, pageMeta.description);
  const schema = createPricingCatalogStructuredData(packages, "single", "https://edicut.com/pricing");
  const isCanonicalIndexable = routeMeta.some((item) => "name" in item && item.name === "robots" && item.content === "index, follow")
    && routeMeta.some((item) => "tagName" in item && item.tagName === "link" && item.rel === "canonical" && item.href === "https://edicut.com/pricing");
  if (!isCanonicalIndexable) return routeMeta;
  return [
    ...routeMeta,
    ...(schema ? [{ "script:ld+json": schema }] : []),
    { "script:ld+json": createPricingFaqStructuredData(PRICING_FAQS) },
    {
      "script:ld+json": createBreadcrumbStructuredData([
        { name: "Home", path: "/" },
        { name: "Pricing", path: "/pricing" },
      ]),
    },
  ];
};

export async function loader({ request, context }: LoaderFunctionArgs) {
  const db = getSupabaseClient(context) ? null : getDbFromContext(context);
  const [packages, suppressFirstOrderOffer] = await Promise.all([
    getPricingPackages(db, context).then(configuredPublicEditingPackages),
    shouldSuppressFirstOrderOffer(request, context),
  ]);
  return {
    packages,
    suppressFirstOrderOffer,
  };
}

export default function PricingPage() {
  const { packages, suppressFirstOrderOffer } = useLoaderData<typeof loader>();
  const [searchParams] = useSearchParams();
  const initialKind = searchParams.get("type") === "monthly" ? "monthly" : "single";

  return (
    <PageShell>
      <PricingPacks
        key={initialKind}
        packages={packages}
        initialKind={initialKind}
        suppressFirstOrderOffer={suppressFirstOrderOffer}
        workflowFilm={<PricingWorkflowFilm />}
      />
    </PageShell>
  );
}
