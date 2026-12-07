import "./globals.css";
import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Inter } from "next/font/google";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import NavBar from "@/components/nav-bar/nav-bar";
import { getMainNavigation } from "@/contentful/api";
import { getFooter } from "@/contentful/api";
import { getSiteConfiguration } from "@/contentful/api";
import { getAudienceSelectionModal } from "@/contentful/api";
import { toAbsoluteAssetUrl } from "@/contentful/parser/utils/parse-asset-data";
import {
  SubscribeCTA,
  shouldRenderSubscribeCTA,
  isSubscribeHref,
} from "@/components/subscribe-cta/subscribe-cta";
import { Footer } from "@/components/footer/footer";
import { Analytics } from "@vercel/analytics/next";
import { MicrocopyProvider } from "@/components/microcopy/microcopy-provider";
import { ReactTrackingManager } from "./tracking/react-tracking-manager";
import { GOOGLE_CONSENT_DEFAULT_SCRIPT } from "./consent/google-consent-mode";
import { getAllMicrocopy } from "@/contentful/api";
import { getMicrocopy } from "@/utils/microcopy/getMicrocopy";
import { VisitorAudienceModal } from "@/components/visitor-audience-modal/visitor-audience-modal";
import { AudienceProvider } from "@/components/visitor-audience-modal/audience-context";
import { parseAudienceSelection } from "@/components/visitor-audience-modal/parse-audience-selection";
import {
  AUDIENCE_SELECTION_COOKIE_NAME,
  ANALYTICS_USER_ACTION,
  DEFAULT_FAVICON_PATH,
} from "@/lib/constants";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const TRANSCEND_AIRGAP_URL = process.env.NEXT_PUBLIC_TRANSCEND_AIRGAP_URL;
const GTM_ID = process.env.GTM_ID;
const GTM_PREVIEW_ID = process.env.GTM_PREVIEW_ID;
const GTM_AUTH_TOKEN = process.env.GTM_AUTH_TOKEN;
const SEGMENT_WRITE_KEY = process.env.SEGMENT_WRITE_KEY;
const SEGMENT_SIGNALS_URL = process.env.NEXT_PUBLIC_SEGMENT_SIGNALS_URL;

async function FooterSlot() {
  const footer = await getFooter();

  if (!footer) return <Footer />;

  const {
    navColumns,
    legalLinks,
    cookiesSettingsLabel,
    disclaimerLabel,
    disclaimerFooter,
    className,
  } = footer;

  return (
    <Footer
      navColumns={navColumns}
      legalLinks={legalLinks}
      cookiesSettingsLabel={cookiesSettingsLabel}
      disclaimerLabel={disclaimerLabel}
      className={className}
      disclaimerFooter={disclaimerFooter}
    />
  );
}

async function SubscribeCTASlot() {
  const siteConfiguration = await getSiteConfiguration();
  const subscribeHref = siteConfiguration?.subscribeHref;

  if (!shouldRenderSubscribeCTA(subscribeHref)) return null;
  return <SubscribeCTA href={subscribeHref} />;
}

async function NavBarSlot() {
  const [mainNavigation, siteConfiguration] = await Promise.all([
    getMainNavigation(),
    getSiteConfiguration(),
  ]);
  const subscribeHref = siteConfiguration?.subscribeHref;

  const utilityLinks = mainNavigation?.utilityLinks?.map((link) =>
    isSubscribeHref(link.href, subscribeHref)
      ? { ...link, userAction: ANALYTICS_USER_ACTION.subscribeHeader }
      : link,
  );

  return <NavBar {...mainNavigation} utilityLinks={utilityLinks} />;
}

async function VisitorAudienceModalSlot() {
  // Always mounted when the CMS entry is complete (regardless of whether a
  // selection cookie already exists) — AudienceContext controls its actual
  // visibility, and the nav bar's "change audience" control needs it in the
  // tree to reopen even for returning visitors.
  const audienceSelectionModal = await getAudienceSelectionModal();
  if (
    !audienceSelectionModal?.financialAdvisorCard?.button ||
    !audienceSelectionModal?.individualInvestorCard?.button ||
    !audienceSelectionModal?.institutionalCard?.button
  ) {
    return null;
  }

  const [copyright, footer] = await Promise.all([
    getMicrocopy("footer.copyright").then((value) =>
      value.replace("{__year__}", `${new Date().getFullYear()}`),
    ),
    getFooter(),
  ]);

  return (
    <VisitorAudienceModal
      introLabel={audienceSelectionModal.introLabel}
      heading={audienceSelectionModal.heading}
      subheading={audienceSelectionModal.subheading}
      financialAdvisorCard={audienceSelectionModal.financialAdvisorCard}
      individualInvestorCard={audienceSelectionModal.individualInvestorCard}
      institutionalCard={audienceSelectionModal.institutionalCard}
      legalLinks={audienceSelectionModal.legalLinks}
      cookiesSettingsLabel={footer?.cookiesSettingsLabel}
      copyright={copyright}
    />
  );
}

// Reads cookies() to seed AudienceProvider's initial audience selection — a
// per-request dynamic API, so this must stay behind a Suspense boundary (see
// RootLayout) or it blocks every route from prerendering. Doesn't resolve
// requireAudienceModal here: that's redundant with what each route's own
// RequireAudienceModalGate already computes from data it fetches anyway, and
// awaiting that same CMS lookup this early would warm the cache before the
// route's own Suspense boundary got a chance to render — collapsing its
// resolveSlugPage() await to a no-op and skipping the page skeleton entirely.
// The modal is seeded closed instead, and RequireAudienceModalGate opens it
// once mounted, exactly as it already does for client-side navigation.
async function AudienceAwareApp({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const initialAudienceSelection = parseAudienceSelection(
    cookieStore.get(AUDIENCE_SELECTION_COOKIE_NAME)?.value,
  );

  return (
    <AudienceProvider
      initialRequireAudienceModal={false}
      initialAudienceSelection={initialAudienceSelection}
    >
      <VisitorAudienceModalSlot />
      <NavBarSlot />

      <section>
        <main>{children}</main>
      </section>

      <SubscribeCTASlot />
      <FooterSlot />

      <SpeedInsights />
      <Analytics />
    </AudienceProvider>
  );
}

// Falls back to the static DEFAULT_FAVICON_PATH (public/) when no CMS
// favicon is configured. Page-level generateMetadata doesn't set `icons`, so
// this value is inherited on every route via Next's metadata merging.
export async function generateMetadata(): Promise<Metadata> {
  const configData = await getSiteConfiguration();
  const favicon = configData?.favicon;

  return {
    icons: {
      icon: favicon
        ? [{ url: toAbsoluteAssetUrl(favicon.url), type: favicon.contentType }]
        : DEFAULT_FAVICON_PATH,
    },
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable}>
      <head>
        {/* 
          Google Consent Mode bootstrap.
          Must execute before Airgap so Airgap can publish
          consent default/update commands into dataLayer.
        */}
        <script
          dangerouslySetInnerHTML={{
            __html: GOOGLE_CONSENT_DEFAULT_SCRIPT,
          }}
        />

        {TRANSCEND_AIRGAP_URL && (
          <>
            {/* 
              Transcend airgap.js must load synchronously and before any
              tracking resources so it can gate downstream tracking.
            */}
            {/* eslint-disable-next-line @next/next/no-sync-scripts */}
            <script data-cfasync="false" src={TRANSCEND_AIRGAP_URL} />
          </>
        )}
      </head>

      <body>
        <ReactTrackingManager
          gtmId={GTM_ID}
          gtmPreviewId={GTM_PREVIEW_ID}
          gtmAuthToken={GTM_AUTH_TOKEN}
          segmentWriteKey={SEGMENT_WRITE_KEY}
          segmentSignalsUrl={SEGMENT_SIGNALS_URL}
        />

        <NuqsAdapter>
          <MicrocopyProvider microcopy={await getAllMicrocopy()}>
            <Suspense fallback={null}>
              <AudienceAwareApp>{children}</AudienceAwareApp>
            </Suspense>
          </MicrocopyProvider>
        </NuqsAdapter>
      </body>
    </html>
  );
}
