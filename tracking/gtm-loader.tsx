"use client";

import { useEffect, useRef } from "react";
import { validateGtmConfig } from "./startup-validation";

declare global {
  interface Window {
    dataLayer: DataLayerEvent[];
  }
}

type DataLayerEvent = {
  event?: string;
  "gtm.start"?: number;
};

type GtmLoaderProps = {
  enabled: boolean;
  gtmId?: string;
  previewId?: string;
  authToken?: string;
};

function initGtm(gtmId: string, previewId?: string, authToken?: string) {
  const configErrors = validateGtmConfig(gtmId, previewId, authToken);
  if (configErrors.length > 0) {
    for (const error of configErrors) {
      console.error(`[Consent template] ${error}`);
    }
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

  // gtm_auth/gtm_preview only apply to a GTM preview/debug environment --
  // production should hit the published container with just the ID.
  const previewParams =
    previewId && authToken
      ? `&gtm_auth=${authToken}&gtm_preview=${previewId}&gtm_cookies_win=x`
      : "";

  script.src = `https://www.googletagmanager.com/gtm.js?id=${gtmId}${previewParams}`;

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

    const configErrors = validateGtmConfig(gtmId, previewId, authToken);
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
