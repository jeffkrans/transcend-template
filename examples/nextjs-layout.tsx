import type { ReactNode } from "react";
import { GOOGLE_CONSENT_DEFAULT_SCRIPT } from "../consent/google-consent-mode";
import { TrackingManager } from "../tracking/tracking-manager";

/* eslint-disable @next/next/no-sync-scripts */
const airgapUrl = process.env.NEXT_PUBLIC_TRANSCEND_AIRGAP_URL;

export default function ExampleRootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: GOOGLE_CONSENT_DEFAULT_SCRIPT,
          }}
        />
        {/* Load Airgap synchronously before provider scripts. */}
        {airgapUrl && <script data-cfasync="false" src={airgapUrl} />}
      </head>
      <body>
        <TrackingManager
          gtmId={process.env.GTM_ID}
          gtmPreviewId={process.env.GTM_PREVIEW_ID}
          gtmAuthToken={process.env.GTM_AUTH_TOKEN}
          segmentWriteKey={process.env.SEGMENT_WRITE_KEY}
          segmentSignalsUrl={process.env.NEXT_PUBLIC_SEGMENT_SIGNALS_URL}
        />
        {children}
      </body>
    </html>
  );
}
