"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  DEFAULT_AUTO_CONSENT_POLICY,
  getUnreportedPurposes,
  resolveTrackingConsent,
  type AirgapConsent,
  type AutoConsentPolicy,
  type TrackingConsentState,
} from "../consent/consent";
import { subscribeToAirgap } from "../consent/airgap";

// Optional application-level consent orchestration. Airgap already enforces
// consent natively when it is installed synchronously; use TrackingManager only
// when the application needs consent state in React (for example to gate a
// provider's initialization) or has runtime consent behavior of its own.
//
// It knows nothing about any provider. The consuming application decides which
// providers exist and which purposes each one requires:
//
//   <TrackingManager>
//     {(consent) => (
//       <GtmLoader enabled={isPurposeGranted(consent, "Advertising")} ... />
//     )}
//   </TrackingManager>

export type ConsentContext = {
  isLiveChange: boolean;
};

type TrackingManagerProps = {
  children: (consent: TrackingConsentState) => ReactNode;
  autoConsentPolicy?: AutoConsentPolicy;
  // Purposes the application depends on. Any that Airgap does not report are
  // logged; they are denied either way.
  requiredPurposes?: readonly string[];
  // Called synchronously from Airgap's callback, before React re-renders. Use
  // it for work that must not wait for rendering (for example a manual Google
  // Consent Mode update). Segment does not need it: SegmentLoader subscribes to
  // Airgap itself.
  onConsent?: (consent: TrackingConsentState, context: ConsentContext) => void;
};

// Until Airgap reports consent, and whenever it is unavailable, every purpose
// is denied.
const UNRESOLVED_CONSENT = resolveTrackingConsent(undefined);

// Props are startup configuration: the Airgap subscription is registered once
// on mount and uses the initial values.
export function TrackingManager({
  children,
  autoConsentPolicy = DEFAULT_AUTO_CONSENT_POLICY,
  requiredPurposes = [],
  onConsent,
}: TrackingManagerProps) {
  const [consent, setConsent] =
    useState<TrackingConsentState>(UNRESOLVED_CONSENT);

  useEffect(() => {
    const handleConsent = (
      airgapConsent: AirgapConsent | undefined,
      isLiveChange: boolean,
    ) => {
      if (airgapConsent) {
        for (const purpose of getUnreportedPurposes(
          airgapConsent,
          requiredPurposes,
        )) {
          console.error(
            `[Consent template] Airgap purpose "${purpose}" was not reported.`,
          );
        }
      }

      const next = resolveTrackingConsent(airgapConsent, autoConsentPolicy);

      try {
        onConsent?.(next, { isLiveChange });
      } catch (error) {
        // A failing hook must not stop the resolved consent from being applied.
        console.error("[Consent template] onConsent failed.", error);
      }

      setConsent(next);
    };

    return subscribeToAirgap(window, {
      onInitialConsent: (airgapConsent) => handleConsent(airgapConsent, false),
      onConsentChange: (airgapConsent) => handleConsent(airgapConsent, true),
      onUnavailable: () =>
        console.warn(
          "[Consent template] Airgap is unavailable; application-gated providers remain disabled.",
        ),
    });

    // The effect intentionally subscribes once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <>{children(consent)}</>;
}
