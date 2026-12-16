import type { ReactNode } from "react";
import { GOOGLE_CONSENT_DEFAULT_SCRIPT } from "../consent/google-consent-mode";

// NATIVE-FIRST (recommended starting point)
//
// Airgap is installed synchronously, ahead of every tracking script, and
// enforces consent natively. No TrackingManager is needed. Add provider scripts
// after Airgap using each provider's standard installation.
//
// Google Consent Mode is optional. Omit the defaults script for clients that do
// not use Google technologies. Prefer Airgap's native Google Consent Mode
// integration, and confirm in a browser whether Airgap also emits its own
// defaults before keeping this script: Airgap and application code must not
// both issue consent commands for the same signals.
//
// Basic versus Advanced Consent Mode is a deployment decision, made together
// with how the Google tag (GTM) is installed:
//   - Basic: Google tags do not load until consent is granted.
//   - Advanced: Google tags load immediately with defaults denied, and Consent
//     Mode gates them.
//
// When requirements go beyond native enforcement, move to the enhanced pattern
// in ./global-x-enhanced.tsx (TrackingManager, consent-aware loaders, optional
// reporting). Add it only with a documented reason.

/* eslint-disable @next/next/no-sync-scripts */
const airgapUrl = process.env.NEXT_PUBLIC_TRANSCEND_AIRGAP_URL;
const emitGoogleConsentDefaults =
  process.env.NEXT_PUBLIC_GOOGLE_CONSENT_MODE_DEFAULTS === "true";

export default function ExampleRootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        {/* Optional: Google Consent Mode defaults, before Airgap. */}
        {emitGoogleConsentDefaults && (
          <script
            dangerouslySetInnerHTML={{
              __html: GOOGLE_CONSENT_DEFAULT_SCRIPT,
            }}
          />
        )}
        {/* Load Airgap synchronously before any provider script. */}
        {airgapUrl && <script data-cfasync="false" src={airgapUrl} />}
        {/* Standard provider installation goes here, after Airgap. */}
      </head>
      <body>{children}</body>
    </html>
  );
}
