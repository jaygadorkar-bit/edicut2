import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "react-router";
import { useLoaderData, useSearchParams } from "react-router";
import { ContactSection, PageShell } from "../components/site/Marketing.js";
import { DEFAULT_CONTACT_EMAIL, getConfiguredContactEmail } from "../lib/contact-email";
import { submitContactInquiry } from "../lib/contact-intake.server";
import { createBreadcrumbStructuredData, createRouteMeta, isCanonicalIndexableMeta } from "../lib/seo";
import { MessageCircle } from "lucide-react";
import "../styles/contact.css";

export const meta: MetaFunction = (args) => {
  const routeMeta = createRouteMeta(args,
    "Contact Our Video Editing Team | EdiCut",
    "Tell EdiCut about your next YouTube, podcast, Shorts, or gaming video. Share your footage, format, and schedule to discuss a suitable editing service and package.",
  );
  if (!isCanonicalIndexableMeta(routeMeta, "/contact")) return routeMeta;
  return [
    ...routeMeta,
    {
      "script:ld+json": createBreadcrumbStructuredData([
        { name: "Home", path: "/" },
        { name: "Contact", path: "/contact" },
      ]),
    },
  ];
};

export async function loader({ context }: LoaderFunctionArgs) {
  return {
    contactEmail: getConfiguredContactEmail(context) || DEFAULT_CONTACT_EMAIL,
  };
}

export async function action({ request, context }: ActionFunctionArgs) {
  return submitContactInquiry({ request, context, returnTo: "/contact" });
}

export default function ContactPage() {
  const { contactEmail } = useLoaderData<typeof loader>();
  const [searchParams] = useSearchParams();
  const sent = searchParams.get("sent") === "1";
  const error = searchParams.get("error");
  const contactStatus = sent ? "sent"
    : error === "security" ? "security-error"
      : error === "invalid" ? "invalid-error"
        : error === "delivery" ? "delivery-error"
          : error === "blocked" ? "blocked-error"
          : undefined;

  return (
    <PageShell className="contact-page">
      <section data-analytics-region="contact" className="contact-hero" aria-labelledby="contact-page-title">
        <p className="contact-kicker neo-section-label"><MessageCircle size={17} aria-hidden="true" /> Contact EdiCut</p>
        <h1 id="contact-page-title">Contact EdiCut about your next video</h1>
        <p>Tell us what you&apos;re making and what support you need. We&apos;ll help you find an editing plan that fits.</p>
      </section>
      <ContactSection action="/contact#contact" status={contactStatus} contactEmail={contactEmail || DEFAULT_CONTACT_EMAIL} page />
    </PageShell>
  );
}
