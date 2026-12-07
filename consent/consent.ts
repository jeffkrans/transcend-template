export type ConsentPurposeMapping = {
  analytics: string;
  advertising: string;
};

export const DEFAULT_CONSENT_PURPOSE_MAPPING: ConsentPurposeMapping = {
  analytics: "Analytics",
  advertising: "Advertising",
};

export type ConsentPurposeValue = boolean | "Auto";
export type AutoConsentPolicy = "deny" | "grant";

export const DEFAULT_AUTO_CONSENT_POLICY: AutoConsentPolicy = "deny";

// Structurally compatible with the consent object exposed by window.airgap.
export type AnalyticsConsent = {
  confirmed?: boolean;
  purposes: Record<string, ConsentPurposeValue | undefined>;
};

export type ConsentLevel =
  | "implicit"
  | "explicit_both"
  | "explicit_analytics_only"
  | "explicit_marketing_only"
  | "consent_removed";

export type TrackingConsentState = {
  consentLevel: ConsentLevel;
  analyticsGranted: boolean;
  advertisingGranted: boolean;
};

export function getConsentLevel(
  consent: AnalyticsConsent,
  mapping: ConsentPurposeMapping = DEFAULT_CONSENT_PURPOSE_MAPPING,
): ConsentLevel {
  const analyticsValue = consent.purposes[mapping.analytics];
  const advertisingValue = consent.purposes[mapping.advertising];

  if (
    !consent.confirmed ||
    analyticsValue === undefined ||
    advertisingValue === undefined ||
    analyticsValue === "Auto" ||
    advertisingValue === "Auto"
  ) {
    return "implicit";
  }

  const analytics = analyticsValue === true;
  const advertising = advertisingValue === true;

  if (analytics && advertising) return "explicit_both";
  if (analytics) return "explicit_analytics_only";
  if (advertising) return "explicit_marketing_only";
  return "consent_removed";
}

function resolveGrantedValue(
  value: ConsentPurposeValue | undefined,
  autoConsentPolicy: AutoConsentPolicy,
): boolean {
  return value === true || (value === "Auto" && autoConsentPolicy === "grant");
}

export function resolveTrackingConsent(
  consent: AnalyticsConsent | undefined,
  mapping: ConsentPurposeMapping = DEFAULT_CONSENT_PURPOSE_MAPPING,
  autoConsentPolicy: AutoConsentPolicy = DEFAULT_AUTO_CONSENT_POLICY,
): TrackingConsentState {
  if (!consent) {
    return {
      consentLevel: "implicit",
      analyticsGranted: false,
      advertisingGranted: false,
    };
  }

  const analyticsValue = consent.purposes[mapping.analytics];
  const advertisingValue = consent.purposes[mapping.advertising];

  return {
    consentLevel: getConsentLevel(consent, mapping),
    analyticsGranted: resolveGrantedValue(analyticsValue, autoConsentPolicy),
    advertisingGranted: resolveGrantedValue(advertisingValue, autoConsentPolicy),
  };
}

export function isAnalyticsConsentGranted(
  consent: AnalyticsConsent | undefined,
  mapping: ConsentPurposeMapping = DEFAULT_CONSENT_PURPOSE_MAPPING,
  autoConsentPolicy: AutoConsentPolicy = DEFAULT_AUTO_CONSENT_POLICY,
): boolean {
  return resolveTrackingConsent(consent, mapping, autoConsentPolicy)
    .analyticsGranted;
}

export function isAdvertisingConsentGranted(
  consent: AnalyticsConsent | undefined,
  mapping: ConsentPurposeMapping = DEFAULT_CONSENT_PURPOSE_MAPPING,
  autoConsentPolicy: AutoConsentPolicy = DEFAULT_AUTO_CONSENT_POLICY,
): boolean {
  return resolveTrackingConsent(consent, mapping, autoConsentPolicy)
    .advertisingGranted;
}
