"use client";

import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import {
  DEFAULT_AUTO_CONSENT_POLICY,
  DEFAULT_CONSENT_PURPOSE_MAPPING,
  resolveTrackingConsent,
  type AnalyticsConsent,
  type AutoConsentPolicy,
  type ConsentPurposeMapping,
  type TrackingConsentState,
} from "../consent/consent";
import { subscribeToAirgap } from "../consent/airgap";
import { updateGoogleConsentMode } from "../consent/google-consent-mode";
import {
  getConsentIdentifyTraits,
  PREFERENCES_UPDATED_EVENT,
  shouldReportPreferencesUpdated,
} from "../optional/consent-reporting";
import { GtmLoader } from "./gtm-loader";
import { SegmentLoader } from "./segment-loader";

// Segment middleware cannot be detached, so its consent reference must outlive
// TrackingManager remounts.
const sharedSegmentConsentRef = { current: false };

declare global {
  interface Window {
    analytics?: {
      identify: (
        traits: Record<string, unknown>,
        options?: Record<string, unknown>,
        callback?: () => void,
      ) => void;
      track: (event: string, properties?: Record<string, unknown>) => void;
    };
  }
}

type TrackingManagerProps = {
  gtmId?: string;
  gtmPreviewId?: string;
  gtmAuthToken?: string;
  segmentWriteKey?: string;
  segmentSignalsUrl?: string;
  consentPurposeMapping?: ConsentPurposeMapping;
  autoConsentPolicy?: AutoConsentPolicy;
  enableConsentReporting?: boolean;
};

export function TrackingManager({
  gtmId,
  gtmPreviewId,
  gtmAuthToken,
  segmentWriteKey,
  segmentSignalsUrl,
  consentPurposeMapping,
  autoConsentPolicy = DEFAULT_AUTO_CONSENT_POLICY,
  enableConsentReporting = false,
}: TrackingManagerProps) {
  const [segmentAllowed, setSegmentAllowed] = useState(false);
  const [gtmAllowed, setGtmAllowed] = useState(false);
  const [segmentConsentRef] = useState(() => {
    sharedSegmentConsentRef.current = false;
    return sharedSegmentConsentRef;
  });

  function syncConsent(
    state: TrackingConsentState,
    synchronous = false,
  ) {
    segmentConsentRef.current = state.analyticsGranted;
    const updateProviders = () => {
      setSegmentAllowed(state.analyticsGranted);
      setGtmAllowed(state.advertisingGranted);
    };

    if (synchronous) {
      flushSync(updateProviders);
    } else {
      updateProviders();
    }
  }

  function handleConsent(
    consent: AnalyticsConsent | undefined,
    isLiveChange: boolean,
  ) {
    const effectiveMapping =
      consentPurposeMapping ?? DEFAULT_CONSENT_PURPOSE_MAPPING;

    if (consent) {
      for (const error of getReportedPurposeErrors(consent, effectiveMapping)) {
        console.error(`[Consent template] ${error}`);
      }
    }

    const state = resolveTrackingConsent(
      consent,
      effectiveMapping,
      autoConsentPolicy,
    );

    updateGoogleConsentMode(window, state);
    syncConsent(state, enableConsentReporting);

    if (enableConsentReporting) {
      const analytics = window.analytics;
      if (typeof analytics?.identify !== "function") {
        return;
      }

      analytics.identify(getConsentIdentifyTraits(state), {}, () => {
        if (shouldReportPreferencesUpdated(consent, isLiveChange)) {
          analytics.track(PREFERENCES_UPDATED_EVENT);
        }
      });
    }
  }

  useEffect(() => {
    const mappingErrors = getPurposeMappingErrors(consentPurposeMapping);
    if (mappingErrors.length > 0) {
      for (const error of mappingErrors) {
        console.error(`[Consent template] ${error}`);
      }

      syncConsent({
        consentLevel: "implicit",
        analyticsGranted: false,
        advertisingGranted: false,
      });
      return;
    }

    const unsubscribe = subscribeToAirgap(window, {
      onInitialConsent: (consent) => handleConsent(consent, false),
      onConsentChange: (consent) => handleConsent(consent, true),
    });

    return () => {
      unsubscribe();
      segmentConsentRef.current = false;
    };

    // The effect intentionally subscribes once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <SegmentLoader
        enabled={segmentAllowed}
        consentRef={segmentConsentRef}
        writeKey={segmentWriteKey}
        signalsUrl={segmentSignalsUrl}
        allowConsentReporting={enableConsentReporting}
      />
      <GtmLoader
        enabled={gtmAllowed}
        gtmId={gtmId}
        previewId={gtmPreviewId}
        authToken={gtmAuthToken}
      />
    </>
  );
}

function getPurposeMappingErrors(
  mapping: ConsentPurposeMapping | undefined,
): string[] {
  if (!mapping) {
    return [];
  }

  const errors: string[] = [];
  const analytics =
    typeof mapping.analytics === "string" ? mapping.analytics.trim() : "";
  const advertising =
    typeof mapping.advertising === "string" ? mapping.advertising.trim() : "";

  if (!analytics) {
    errors.push("Analytics consent purpose mapping is required.");
  }
  if (!advertising) {
    errors.push("Advertising consent purpose mapping is required.");
  }
  if (analytics && advertising && analytics === advertising) {
    errors.push("Analytics and advertising purpose mappings must be distinct.");
  }

  return errors;
}

function getReportedPurposeErrors(
  consent: AnalyticsConsent,
  mapping: ConsentPurposeMapping,
): string[] {
  const errors: string[] = [];

  if (!(mapping.analytics in consent.purposes)) {
    errors.push(`Airgap purpose "${mapping.analytics}" was not reported.`);
  }
  if (!(mapping.advertising in consent.purposes)) {
    errors.push(`Airgap purpose "${mapping.advertising}" was not reported.`);
  }

  return errors;
}
