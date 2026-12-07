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

type GtmLoaderProps = {
  enabled: boolean;
  gtmId?: string;
  previewId?: string;
  authToken?: string;
};

function initGtm(gtmId: string, previewId?: string, authToken?: string) {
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

  firstScript.parentNode?.insertBefore(script, firstScript);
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

    initializedRef.current = true;

    initGtm(gtmId, previewId, authToken);
  }, [enabled, gtmId, previewId, authToken]);

  return null;
}
