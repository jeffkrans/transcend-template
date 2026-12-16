"use client";

import { isPurposeGranted, type AutoConsentPolicy } from "../consent/consent";
import {
  ANALYTICS_ADVERTISING_SIGNAL_MAPPING,
  updateGoogleConsentMode,
} from "../consent/google-consent-mode";
import { GtmLoader } from "../tracking/gtm-loader";
import { SegmentLoader } from "../tracking/segment-loader";
import { TrackingManager } from "../tracking/tracking-manager";

// ENHANCED PATTERN: the original Global X configuration, expressed with the
// reusable building blocks. It is also the regression reference for the
// template (see tests/global-x-enhanced.test.tsx).
//
// This is client configuration, not template behavior. Every choice below is a
// Global X decision that another client may make differently:
//   - Segment requires the "Analytics" purpose.
//   - GTM is gated on the "Advertising" purpose.
//   - Google Consent Mode updates are issued manually from the resolved state.
//   - Custom consent reporting is available but off unless enabled.
//
// Mount it after the document and Airgap are available, e.g. in the layout body.

const PURPOSES = {
  segment: ["Analytics"],
  gtm: "Advertising",
} as const;

type GlobalXTrackingProps = {
  gtmId?: string;
  gtmPreviewId?: string;
  gtmAuthToken?: string;
  segmentWriteKey?: string;
  segmentSignalsUrl?: string;
  // Treating "Auto" as granted is an approved, client-specific decision.
  autoConsentPolicy?: AutoConsentPolicy;
  // Custom reporting must be approved before it is enabled.
  enableConsentReporting?: boolean;
};

export function GlobalXTracking({
  gtmId,
  gtmPreviewId,
  gtmAuthToken,
  segmentWriteKey,
  segmentSignalsUrl,
  autoConsentPolicy,
  enableConsentReporting = false,
}: GlobalXTrackingProps) {
  return (
    <>
      {/* Subscribes to Airgap itself and owns its synchronous consent reference. */}
      <SegmentLoader
        writeKey={segmentWriteKey}
        requiredPurposes={PURPOSES.segment}
        signalsUrl={segmentSignalsUrl}
        autoConsentPolicy={autoConsentPolicy}
        consentReporting={enableConsentReporting ? {} : undefined}
      />
      <TrackingManager
        autoConsentPolicy={autoConsentPolicy}
        requiredPurposes={[...PURPOSES.segment, PURPOSES.gtm]}
        // Manual Google Consent Mode updates. Retain only while Airgap's native
        // integration does not satisfy the client's requirements, and never
        // alongside native updates for the same signals.
        onConsent={(consent) =>
          updateGoogleConsentMode(
            window,
            consent,
            ANALYTICS_ADVERTISING_SIGNAL_MAPPING,
          )
        }
      >
        {(consent) => (
          <GtmLoader
            enabled={isPurposeGranted(consent, PURPOSES.gtm)}
            gtmId={gtmId}
            previewId={gtmPreviewId}
            authToken={gtmAuthToken}
          />
        )}
      </TrackingManager>
    </>
  );
}
