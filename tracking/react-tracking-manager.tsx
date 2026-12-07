"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { SegmentLoader } from "./segment-loader";
import { GtmLoader } from "./gtm-loader";
import {
  resolveTrackingConsent,
  DEFAULT_CONSENT_FAILURE_POLICY,
  DEFAULT_CONSENT_PURPOSE_MAPPING,
  type AnalyticsConsent,
  type ConsentFailurePolicy,
  type ConsentPurposeMapping,
  type TrackingConsentState,
} from "../consent/analytics-consent";
import {
  getConsentIdentifyTraits,
  PREFERENCES_UPDATED_EVENT,
  shouldReportPreferencesUpdated,
} from "../consent/consent-reporting";
import { subscribeToAirgap } from "../consent/airgap";
import { updateGoogleConsentMode } from "../consent/google-consent-mode";
import {
  DEFAULT_PROVIDER_REGISTRY,
  resolveProviderConsentState,
} from "./provider-registry";
import {
  validateReportedConsentPurposes,
  validateTemplateStartupConfig,
} from "./startup-validation";

declare global {
  interface Window {
    analytics?: {
      identify: (
        traits: Record<string, unknown>,
        options?: Record<string, unknown>,
        callback?: () => void,
      ) => void;
      track: (event: string, properties?: Record<string, unknown>) => void;
      user?: () => { id: () => string | null };
      ready?: (callback: () => void) => void;
    };
    gtag?: (
      command: string,
      action: string,
      params?: Record<string, string>,
    ) => void;
  }
}

type ReactTrackingManagerProps = {
  gtmId?: string;
  gtmPreviewId?: string;
  gtmAuthToken?: string;
  segmentWriteKey?: string;
  segmentSignalsUrl?: string;
  consentPurposeMapping?: ConsentPurposeMapping;
  consentFailurePolicy?: ConsentFailurePolicy;
};

export function ReactTrackingManager({
  gtmId,
  gtmPreviewId,
  gtmAuthToken,
  segmentWriteKey,
  segmentSignalsUrl,
  consentPurposeMapping,
  consentFailurePolicy = DEFAULT_CONSENT_FAILURE_POLICY,
}: ReactTrackingManagerProps) {
  const [segmentAllowed, setSegmentAllowed] = useState(false);
  const [gtmAllowed, setGtmAllowed] = useState(false);
  // Mirrors segmentAllowed, but updated synchronously (not via a
  // useEffect-deferred sync) so segmentConsentMiddleware sees the current
  // consent decision at the exact moment identify/track fire in
  // handleConsent, rather than the previous render's value.
  const segmentConsentRef = useRef(false);

  // `onSent` runs once identify's own request has been dispatched, not
  // just after this function returns -- identify/track each become an
  // independent network request, so calling them in the right JS order
  // alone doesn't guarantee they arrive at Segment in that order. Chaining
  // on the callback (verified against the real loaded analytics.js in the
  // browser console, not assumed) is what actually guarantees it.
  function identifyConsent(state: TrackingConsentState, onSent?: () => void) {
    if (!window.analytics) {
      onSent?.();
      return;
    }

    window.analytics.identify(getConsentIdentifyTraits(state), {}, onSent);
  }

  function syncConsent(state: TrackingConsentState) {
    const providers = resolveProviderConsentState(
      state,
      DEFAULT_PROVIDER_REGISTRY,
    );

    segmentConsentRef.current = providers.segment ?? false;

    flushSync(() => {
      setSegmentAllowed(providers.segment ?? false);
      setGtmAllowed(providers.gtm ?? false);
    });
  }

  function handleConsent(
    consent: AnalyticsConsent | undefined,
    isLiveChange: boolean,
  ) {
    const effectiveMapping =
      consentPurposeMapping ?? DEFAULT_CONSENT_PURPOSE_MAPPING;

    if (consent) {
      const purposeErrors = validateReportedConsentPurposes(
        consent.purposes,
        effectiveMapping,
      );

      if (purposeErrors.length > 0) {
        for (const error of purposeErrors) {
          console.error(`[Consent template] ${error}`);
        }

        const deniedState: TrackingConsentState = {
          consentLevel: "implicit",
          analyticsGranted: false,
          advertisingGranted: false,
        };
        updateGoogleConsent(deniedState);
        syncConsent(deniedState);
        return;
      }
    }

    const state = resolveTrackingConsent(consent, consentPurposeMapping);

    updateGoogleConsent(state);
    syncConsent(state);

    identifyConsent(state, () => {
      if (shouldReportPreferencesUpdated(consent, isLiveChange)) {
        window.analytics?.track(PREFERENCES_UPDATED_EVENT);
      }
    });
  }

  useEffect(() => {
    const validation = validateTemplateStartupConfig({
      consentFailurePolicy,
      consentPurposeMapping,
      gtmId,
      gtmPreviewId,
      gtmAuthToken,
    });

    if (!validation.valid) {
      for (const error of validation.errors) {
        console.error(`[Consent template] ${error}`);
      }

      syncConsent({
        consentLevel: "implicit",
        analyticsGranted: false,
        advertisingGranted: false,
      });
      return;
    }

    return subscribeToAirgap(window, {
      onInitialConsent: (consent) => handleConsent(consent, false),
      onConsentChange: (consent) => handleConsent(consent, true),
    });

    // Helper functions above only close over the stable setState setters,
    // so this effect is correct to run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      {/* Initialize Segment only after Airgap consent evaluation. */}
      <SegmentLoader
        enabled={segmentAllowed}
        consentRef={segmentConsentRef}
        writeKey={segmentWriteKey}
        signalsUrl={segmentSignalsUrl}
      />

      {/* Initialize GTM only after Airgap consent evaluation. */}
      <GtmLoader
        enabled={gtmAllowed}
        gtmId={gtmId}
        previewId={gtmPreviewId}
        authToken={gtmAuthToken}
      />
    </>
  );
}

function updateGoogleConsent(state: TrackingConsentState) {
  updateGoogleConsentMode(window, state);
}
