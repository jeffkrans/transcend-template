"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    dataLayer: DataLayerEvent[];
  }
}

type DataLayerEvent = {
  event?: string;
  "gtm.start"?: number;
};

// The consuming application decides when GTM may initialize; this loader does
// not assume which consent purpose that requires. Under Advanced Consent Mode
// GTM may load immediately with Google consent defaults denied; under Basic
// Consent Mode, gate it on the purposes the client approved. Once initialized,
// disabling the loader does not unload GTM: later enforcement depends on
// Airgap, Google Consent Mode and the container's tag-level consent checks.
type GtmLoaderProps = {
  enabled: boolean;
  gtmId?: string;
  previewId?: string;
  authToken?: string;
};

function getGtmConfigErrors(
  gtmId: string,
  previewId?: string,
  authToken?: string,
): string[] {
  const errors: string[] = [];

  if (!/^GTM-[A-Z0-9]+$/i.test(gtmId.trim())) {
    errors.push("GTM ID must use the GTM-XXXXXX format.");
  }
  if (Boolean(previewId) !== Boolean(authToken)) {
    errors.push("GTM preview ID and auth token must be supplied together.");
  }

  return errors;
}

function initGtm(gtmId: string, previewId?: string, authToken?: string) {
  if (
    document.querySelector(
      `script[data-consent-template-gtm-id="${gtmId}"]`,
    )
  ) {
    return;
  }

  window.dataLayer = window.dataLayer || [];

  window.dataLayer.push({
    "gtm.start": new Date().getTime(),
    event: "gtm.js",
  });

  const firstScript = document.getElementsByTagName("script")[0];

  const script = document.createElement("script");

  script.async = true;
  script.setAttribute("data-consent-template-gtm-id", gtmId);

  // gtm_auth/gtm_preview only apply to a GTM preview/debug environment --
  // production should hit the published container with just the ID.
  const previewParams =
    previewId && authToken
      ? `&gtm_auth=${encodeURIComponent(authToken)}&gtm_preview=${encodeURIComponent(previewId)}&gtm_cookies_win=x`
      : "";

  script.src = `https://www.googletagmanager.com/gtm.js?id=${gtmId}${previewParams}`;
  script.onerror = () => {
    console.error(`[Consent template] Failed to load GTM container ${gtmId}.`);
  };

  const insertionPoint = firstScript?.parentNode;
  if (insertionPoint) {
    insertionPoint.insertBefore(script, firstScript);
  } else {
    document.head.appendChild(script);
  }
}

export function GtmLoader({
  enabled,
  gtmId,
  previewId,
  authToken,
}: GtmLoaderProps) {
  const initializedRef = useRef(false);

  useEffect(() => {
    if (!enabled || !gtmId || initializedRef.current) {
      return;
    }

    const configErrors = getGtmConfigErrors(gtmId, previewId, authToken);
    if (configErrors.length > 0) {
      for (const error of configErrors) {
        console.error(`[Consent template] ${error}`);
      }
      return;
    }

    initializedRef.current = true;

    initGtm(gtmId, previewId, authToken);
  }, [enabled, gtmId, previewId, authToken]);

  return null;
}
