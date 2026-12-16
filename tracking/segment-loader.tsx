"use client";

import { useEffect } from "react";
import {
  DEFAULT_AUTO_CONSENT_POLICY,
  getUnreportedPurposes,
  isPurposeGranted,
  resolveTrackingConsent,
  type AirgapConsent,
  type AutoConsentPolicy,
} from "../consent/consent";
import { subscribeToAirgap } from "../consent/airgap";
import {
  DEFAULT_CONSENT_PURPOSE_MAPPING,
  getConsentIdentifyTraits,
  getConsentReportingErrors,
  isConsentReportEvent,
  PREFERENCES_UPDATED_EVENT,
  shouldReportPreferencesUpdated,
  type ConsentReportingPolicy,
} from "../optional/consent-reporting";
import { loadSegmentSignals } from "../optional/segment-signals";
import {
  segmentConsentMiddleware,
  type SegmentEventObj,
} from "./segment-middleware";

// This integration targets Analytics.js v1 (the classic Segment snippet). It
// does not support other Segment SDKs.

// Segment middleware cannot be detached, so its consent reference must outlive
// SegmentLoader remounts. SegmentLoader owns it: it is updated synchronously
// from Airgap's callbacks, never from React rendering, so withdrawing consent
// blocks events immediately.
const sharedSegmentConsentRef = { current: false };

declare global {
  interface Window {
    analytics?: {
      identify: (
        traits: Record<string, unknown>,
        options?: Record<string, unknown>,
        callback?: () => void,
      ) => void;
      track: (event: string, properties?: Record<string, unknown>) => void;
    };
  }
}

// Intentionally using `any` here: Segment's
// bootstrap snippet dynamically creates and mutates `window.analytics` as
// both an array-backed queue and an object with runtime-assigned methods, so
// it can't be meaningfully typed.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnalyticsWindow = any;

type EventExceptionPolicy = (obj: SegmentEventObj) => boolean;

// Safeguard, not a fix: attaches the consent-gating middleware to whatever
// window.analytics instance exists, regardless of who created it. A
// third-party script (e.g. a GTM tag) can win the race to set
// `analytics.invoked`, in which case initSegment below bails out
// before ever attaching it. This keeps consent enforced.
function ensureConsentMiddlewareAttached(
  consentRef: { current: boolean },
  allowEvent?: EventExceptionPolicy,
): boolean {
  const win = window as AnalyticsWindow;
  const analytics = win.analytics;

  if (!analytics || typeof analytics.addSourceMiddleware !== "function") {
    return false;
  }

  if (!analytics.__consentMiddlewareAttached) {
    analytics.addSourceMiddleware(
      segmentConsentMiddleware(consentRef, allowEvent),
    );
    analytics.__consentMiddlewareAttached = true;
  }

  return true;
}

/**
 * Sets up the window.analytics stub queue and loads analytics.js v1,
 * parameterized on writeKey instead of reading it from document.currentScript.
 */
function initSegment(
  writeKey: string,
  consentRef: { current: boolean },
  signalsUrl?: string,
  allowEvent?: EventExceptionPolicy,
) {
  const win = window as AnalyticsWindow;
  const globalKey = "analytics";
  const analytics = (win.analytics = win.analytics || []);

  if (analytics.initialize) {
    ensureConsentMiddlewareAttached(consentRef, allowEvent);
    return; // already loaded, no-op
  }
  if (analytics.invoked) {
    console.warn("Segment snippet included twice.");
    ensureConsentMiddlewareAttached(consentRef, allowEvent);
    return;
  }

  analytics.invoked = true;
  analytics.methods = [
    "trackSubmit",
    "trackClick",
    "trackLink",
    "trackForm",
    "pageview",
    "identify",
    "reset",
    "group",
    "track",
    "ready",
    "alias",
    "debug",
    "page",
    "screen",
    "once",
    "off",
    "on",
    "addSourceMiddleware",
    "addIntegrationMiddleware",
    "setAnonymousId",
    "addDestinationMiddleware",
    "register",
  ];

  analytics.factory = function (methodName: string) {
    return function (...args: unknown[]) {
      if (win[globalKey].initialized)
        return win[globalKey][methodName]?.(...args);
      const queueArgs = args.slice();
      if (
        ["track", "screen", "alias", "group", "page", "identify"].indexOf(
          methodName,
        ) > -1
      ) {
        const canonicalLink = document.querySelector("link[rel='canonical']");
        queueArgs.push({
          __t: "bpc",
          c: (canonicalLink && canonicalLink.getAttribute("href")) || undefined,
          p: location.pathname,
          u: location.href,
          s: location.search,
          t: document.title,
          r: document.referrer,
        });
      }
      queueArgs.unshift(methodName);
      analytics.push(queueArgs);
      return analytics;
    };
  };

  for (const key of analytics.methods) {
    analytics[key] = analytics.factory(key);
  }

  analytics._writeKey = writeKey;

  const firstScript = document.getElementsByTagName("script")[0];

  analytics.load = function (key: string, opts?: unknown) {
    const script = document.createElement("script");
    script.type = "text/javascript";
    script.async = true;
    script.setAttribute("data-global-segment-analytics-key", globalKey);
    script.src = `https://cdn.segment.com/analytics.js/v1/${key}/analytics.min.js`;
    const insertionPoint = firstScript?.parentNode;
    if (insertionPoint) {
      insertionPoint.insertBefore(script, firstScript);
    } else {
      document.head.appendChild(script);
    }
    analytics._loadOptions = opts;
  };

  const loadAnalyticsIfAllowed = (key: string, opts?: unknown) => {
    if (!consentRef.current) {
      analytics.__consentTemplatePendingLoad = () =>
        loadAnalyticsIfAllowed(key, opts);
      return;
    }

    delete analytics.__consentTemplatePendingLoad;
    analytics.load(key, opts);
    analytics.page();
  };

  if (signalsUrl) {
    analytics.loadWithSignals = function (key: string, opts?: unknown) {
      loadSegmentSignals(
        win,
        (plugin) => analytics.register(plugin),
        signalsUrl,
        () => loadAnalyticsIfAllowed(key, opts),
        (error) => {
          console.error(`[Consent template] ${error.message}`);
          loadAnalyticsIfAllowed(key, opts);
        },
        firstScript,
      );
    };
  }

  ensureConsentMiddlewareAttached(consentRef, allowEvent);

  if (signalsUrl) {
    analytics.loadWithSignals(analytics._writeKey);
  } else {
    loadAnalyticsIfAllowed(analytics._writeKey);
  }
}

type SegmentLoaderProps = {
  writeKey?: string;
  // Airgap purposes that must all be granted before Segment may initialize or
  // collect. Required and explicit: the template does not assume which purpose
  // gates Segment. An empty list keeps Segment disabled.
  requiredPurposes: readonly string[];
  autoConsentPolicy?: AutoConsentPolicy;
  signalsUrl?: string;
  // Opt-in custom consent reporting (consent_level identify and
  // preferences_updated). Disabled when omitted.
  consentReporting?: ConsentReportingPolicy;
};

// Sends the optional consent report. Requires Segment to already be
// initialized in this tick: the Airgap callback initializes Segment first, so
// `identify` exists whenever Segment is allowed to run. If analytics consent
// was denied from the start, Segment never initializes and nothing is sent.
function reportConsent(
  consent: AirgapConsent | undefined,
  isLiveChange: boolean,
  policy: ConsentReportingPolicy,
) {
  const analytics = window.analytics;
  if (typeof analytics?.identify !== "function") {
    return;
  }

  analytics.identify(
    getConsentIdentifyTraits(
      consent,
      policy.purposeMapping ?? DEFAULT_CONSENT_PURPOSE_MAPPING,
    ),
    {},
    () => {
      if (shouldReportPreferencesUpdated(consent, isLiveChange)) {
        analytics.track(PREFERENCES_UPDATED_EVENT);
      }
    },
  );
}

function getRequiredPurposeErrors(requiredPurposes: readonly string[]): string[] {
  if (
    !Array.isArray(requiredPurposes) ||
    requiredPurposes.length === 0 ||
    requiredPurposes.some(
      (purpose) => typeof purpose !== "string" || !purpose.trim(),
    )
  ) {
    return ["Segment requires at least one non-empty consent purpose."];
  }

  return [];
}

// Subscribes to Airgap itself, so it works with or without TrackingManager.
// Props are startup configuration: they are read once on mount.
export function SegmentLoader({
  writeKey,
  requiredPurposes,
  autoConsentPolicy = DEFAULT_AUTO_CONSENT_POLICY,
  signalsUrl,
  consentReporting,
}: SegmentLoaderProps) {
  useEffect(() => {
    const consentRef = sharedSegmentConsentRef;
    consentRef.current = false;

    let reporting = consentReporting;
    const reportingErrors = reporting
      ? getConsentReportingErrors(reporting)
      : [];
    if (reportingErrors.length > 0) {
      for (const error of reportingErrors) {
        console.error(`[Consent template] ${error}`);
      }
      // Fail closed: invalid reporting configuration disables reporting.
      reporting = undefined;
    }

    // Gates any analytics instance already on the page, regardless of
    // `writeKey` or consent.
    ensureConsentMiddlewareAttached(
      consentRef,
      reporting ? isConsentReportEvent : undefined,
    );

    const purposeErrors = getRequiredPurposeErrors(requiredPurposes);
    if (purposeErrors.length > 0) {
      for (const error of purposeErrors) {
        console.error(`[Consent template] ${error}`);
      }
      return;
    }

    let started = false;

    const startSegment = () => {
      if (!writeKey) {
        return;
      }

      const analytics = (window as AnalyticsWindow).analytics;
      if (typeof analytics?.__consentTemplatePendingLoad === "function") {
        analytics.__consentTemplatePendingLoad();
        return;
      }

      if (started) {
        return;
      }

      started = true;

      initSegment(
        writeKey,
        consentRef,
        signalsUrl,
        reporting ? isConsentReportEvent : undefined,
      );
    };

    const handleConsent = (
      consent: AirgapConsent | undefined,
      isLiveChange: boolean,
    ) => {
      if (consent) {
        for (const purpose of getUnreportedPurposes(
          consent,
          requiredPurposes,
        )) {
          console.error(
            `[Consent template] Airgap purpose "${purpose}" was not reported.`,
          );
        }
      }

      const state = resolveTrackingConsent(consent, autoConsentPolicy);
      const granted = requiredPurposes.every((purpose) =>
        isPurposeGranted(state, purpose),
      );

      // Synchronous: this is what makes withdrawal block events immediately.
      consentRef.current = granted;

      if (granted) {
        startSegment();
      }

      if (reporting) {
        reportConsent(consent, isLiveChange, reporting);
      }
    };

    const unsubscribe = subscribeToAirgap(window, {
      onInitialConsent: (consent) => handleConsent(consent, false),
      onConsentChange: (consent) => handleConsent(consent, true),
      onUnavailable: () =>
        console.warn(
          "[Consent template] Airgap is unavailable; Segment remains disabled.",
        ),
    });

    return () => {
      unsubscribe();
      consentRef.current = false;
    };

    // Startup configuration: the Airgap subscription is registered once on
    // mount, and its callbacks and Segment middleware use the initial values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
