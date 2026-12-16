import type { AirgapConsent } from "../consent/consent";

// Optional, client-specific consent reporting. The consent_level property, its
// values and the preferences_updated event are custom reporting conventions,
// not Transcend or Segment requirements. Keep reporting disabled unless the
// client has approved it.

export const PREFERENCES_UPDATED_EVENT = "preferences_updated";

// Reporting classifies consent using exactly two purposes.
export type ConsentPurposeMapping = {
  analytics: string;
  advertising: string;
};

export const DEFAULT_CONSENT_PURPOSE_MAPPING: ConsentPurposeMapping = {
  analytics: "Analytics",
  advertising: "Advertising",
};

export const CONSENT_LEVELS = [
  "implicit",
  "explicit_both",
  "explicit_analytics_only",
  "explicit_marketing_only",
  "consent_removed",
] as const;

export type ConsentLevel = (typeof CONSENT_LEVELS)[number];

// Reporting is enabled by passing a policy to the Segment integration and is
// disabled by default. The mapping names the two Airgap purposes used to
// classify consent.
export type ConsentReportingPolicy = {
  purposeMapping?: ConsentPurposeMapping;
};

export function getConsentReportingErrors(
  policy: ConsentReportingPolicy,
): string[] {
  const mapping = policy.purposeMapping ?? DEFAULT_CONSENT_PURPOSE_MAPPING;
  const analytics =
    typeof mapping.analytics === "string" ? mapping.analytics.trim() : "";
  const advertising =
    typeof mapping.advertising === "string" ? mapping.advertising.trim() : "";
  const errors: string[] = [];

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

export function getConsentLevel(
  consent: AirgapConsent | undefined,
  mapping: ConsentPurposeMapping = DEFAULT_CONSENT_PURPOSE_MAPPING,
): ConsentLevel {
  const analyticsValue = consent?.purposes[mapping.analytics];
  const advertisingValue = consent?.purposes[mapping.advertising];

  if (
    !consent?.confirmed ||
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

export function getConsentIdentifyTraits(
  consent: AirgapConsent | undefined,
  mapping: ConsentPurposeMapping = DEFAULT_CONSENT_PURPOSE_MAPPING,
): Record<string, unknown> {
  return { consent_level: getConsentLevel(consent, mapping) };
}

export function shouldReportPreferencesUpdated(
  consent: AirgapConsent | undefined,
  isLiveChange: boolean,
): boolean {
  return isLiveChange && consent?.confirmed === true;
}

// Structurally compatible with a Segment source-middleware event.
export type ReportableEvent = {
  type: string;
  event?: string;
  traits?: Record<string, unknown>;
  properties?: Record<string, unknown>;
};

// True only for the exact identify and track calls this extension sends. Pass
// it to the Segment middleware as its event exception policy so reports are
// delivered even after analytics consent is withdrawn. It permits nothing else.
export function isConsentReportEvent(obj: ReportableEvent): boolean {
  if (obj.type === "identify") {
    const keys = Object.keys(obj.traits ?? {});
    const consentLevel = obj.traits?.consent_level;

    return (
      keys.length === 1 &&
      keys[0] === "consent_level" &&
      typeof consentLevel === "string" &&
      (CONSENT_LEVELS as readonly string[]).includes(consentLevel)
    );
  }

  return (
    obj.type === "track" &&
    obj.event === PREFERENCES_UPDATED_EVENT &&
    Object.keys(obj.properties ?? {}).length === 0
  );
}
