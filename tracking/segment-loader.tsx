"use client";

import { useEffect, useRef } from "react";
import { segmentConsentMiddleware } from "./segment-middleware";

// Intentionally using `any` here, same as initSegmentSignals below: Segment's
// bootstrap snippet dynamically creates and mutates `window.analytics` as
// both an array-backed queue and an object with runtime-assigned methods, so
// it can't be meaningfully typed.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnalyticsWindow = any;

// Safeguard, not a fix: attaches the consent-gating middleware to whatever
// window.analytics instance exists, regardless of who created it. A
// third-party script (e.g. a GTM tag) can win the race to set
// `analytics.invoked`, in which case initSegmentSignals below bails out
// before ever attaching it. This keeps consent enforced.
function ensureConsentMiddlewareAttached(
  consentRef: React.RefObject<boolean>,
): boolean {
  const win = window as AnalyticsWindow;
  const analytics = win.analytics;

  if (!analytics || typeof analytics.addSourceMiddleware !== "function") {
    return false;
  }

  if (!analytics.__consentMiddlewareAttached) {
    analytics.addSourceMiddleware(segmentConsentMiddleware(consentRef));
    analytics.__consentMiddlewareAttached = true;
  }

  return true;
}

/**
 * Sets up the window.analytics stub queue and kicks off the v1 CDN loads
 * (analytics.js v1 + the Signals UMD plugin), exactly as the original
 * inline snippet did — just parameterized on writeKey instead of reading
 * it from document.currentScript, so it can be called imperatively.
 */
function initSegmentSignals(
  writeKey: string,
  consentRef: React.RefObject<boolean>,
  signalsUrl?: string,
) {
  const win = window as AnalyticsWindow;
  const globalKey = "analytics";
  const analytics = (win.analytics = win.analytics || []);

  if (analytics.initialize) {
    ensureConsentMiddlewareAttached(consentRef);
    return; // already loaded, no-op
  }
  if (analytics.invoked) {
    console.warn("Segment snippet included twice.");
    ensureConsentMiddlewareAttached(consentRef);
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

  analytics.loadWithSignals = function (key: string, opts?: unknown) {
    win.signalsPluginReady = function (SignalsPlugin: new () => unknown) {
      const signalsPlugin = new SignalsPlugin();
      analytics.register(signalsPlugin);
    };

    if (signalsUrl) {
      const signalsScript = document.createElement("script");
      signalsScript.type = "text/javascript";
      signalsScript.src = signalsUrl;
      signalsScript.async = true;
      const insertionPoint = firstScript?.parentNode;
      if (insertionPoint) {
        insertionPoint.insertBefore(signalsScript, firstScript);
      } else {
        document.head.appendChild(signalsScript);
      }
    }

    analytics.load(key, opts);
  };

  ensureConsentMiddlewareAttached(consentRef);

  analytics.loadWithSignals(analytics._writeKey);
  analytics.page();
}

// GTM loads asynchronously, so a third-party analytics instance may not
// exist yet on mount — poll for it at this interval.
const CONSENT_MIDDLEWARE_POLL_INTERVAL_MS = 250;

type SegmentLoaderProps = {
  enabled: boolean;
  consentRef: React.RefObject<boolean>;
  writeKey?: string;
  signalsUrl?: string;
};

export function SegmentLoader({
  enabled,
  consentRef,
  writeKey,
  signalsUrl,
}: SegmentLoaderProps) {
  const initializedRef = useRef(false);

  // Runs regardless of `enabled`/`writeKey` — gates any analytics instance
  // on the page, not just one this component initializes itself.
  useEffect(() => {
    if (ensureConsentMiddlewareAttached(consentRef)) {
      return;
    }

    let elapsed = 0;
    const interval = setInterval(() => {
      elapsed += CONSENT_MIDDLEWARE_POLL_INTERVAL_MS;
      const attached = ensureConsentMiddlewareAttached(consentRef);
      if (attached || elapsed >= 10_000) {
        clearInterval(interval);
      }
    }, CONSENT_MIDDLEWARE_POLL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [consentRef]);

  useEffect(() => {
    if (!writeKey || !enabled || initializedRef.current) {
      return;
    }

    initializedRef.current = true;

    initSegmentSignals(writeKey, consentRef, signalsUrl);
  }, [enabled, writeKey, consentRef, signalsUrl]);

  return null;
}
