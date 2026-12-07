"use client";

import { useEffect, useRef } from "react";
import { loadSegmentSignals } from "../optional/segment-signals";
import { segmentConsentMiddleware } from "./segment-middleware";

// Intentionally using `any` here: Segment's
// bootstrap snippet dynamically creates and mutates `window.analytics` as
// both an array-backed queue and an object with runtime-assigned methods, so
// it can't be meaningfully typed.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnalyticsWindow = any;

// Safeguard, not a fix: attaches the consent-gating middleware to whatever
// window.analytics instance exists, regardless of who created it. A
// third-party script (e.g. a GTM tag) can win the race to set
// `analytics.invoked`, in which case initSegment below bails out
// before ever attaching it. This keeps consent enforced.
function ensureConsentMiddlewareAttached(
  consentRef: { current: boolean },
  allowConsentReporting: boolean,
): boolean {
  const win = window as AnalyticsWindow;
  const analytics = win.analytics;

  if (!analytics || typeof analytics.addSourceMiddleware !== "function") {
    return false;
  }

  if (!analytics.__consentMiddlewareAttached) {
    analytics.addSourceMiddleware(
      segmentConsentMiddleware(consentRef, allowConsentReporting),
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
  allowConsentReporting = false,
) {
  const win = window as AnalyticsWindow;
  const globalKey = "analytics";
  const analytics = (win.analytics = win.analytics || []);

  if (analytics.initialize) {
    ensureConsentMiddlewareAttached(consentRef, allowConsentReporting);
    return; // already loaded, no-op
  }
  if (analytics.invoked) {
    console.warn("Segment snippet included twice.");
    ensureConsentMiddlewareAttached(consentRef, allowConsentReporting);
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

  ensureConsentMiddlewareAttached(consentRef, allowConsentReporting);

  if (signalsUrl) {
    analytics.loadWithSignals(analytics._writeKey);
  } else {
    loadAnalyticsIfAllowed(analytics._writeKey);
  }
}

type SegmentLoaderProps = {
  enabled: boolean;
  consentRef: React.RefObject<boolean>;
  writeKey?: string;
  signalsUrl?: string;
  allowConsentReporting?: boolean;
};

export function SegmentLoader({
  enabled,
  consentRef,
  writeKey,
  signalsUrl,
  allowConsentReporting = false,
}: SegmentLoaderProps) {
  const initializedRef = useRef(false);

  // Runs regardless of `enabled`/`writeKey` — gates any analytics instance
  // already present on the page.
  useEffect(() => {
    ensureConsentMiddlewareAttached(consentRef, allowConsentReporting);
  }, [allowConsentReporting, consentRef]);

  useEffect(() => {
    if (!writeKey || !enabled) {
      return;
    }

    const analytics = (window as AnalyticsWindow).analytics;
    if (typeof analytics?.__consentTemplatePendingLoad === "function") {
      analytics.__consentTemplatePendingLoad();
      return;
    }

    if (initializedRef.current) {
      return;
    }

    initializedRef.current = true;

    initSegment(
      writeKey,
      consentRef,
      signalsUrl,
      allowConsentReporting,
    );
  }, [enabled, writeKey, consentRef, signalsUrl, allowConsentReporting]);

  return null;
}
