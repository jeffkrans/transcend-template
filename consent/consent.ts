export type ConsentPurposeValue = boolean | "Auto";
export type AutoConsentPolicy = "deny" | "grant";

// Application-level gating default. This is a conservative project policy, not
// Airgap's regional consent behavior: confirm it against the client's Airgap
// configuration before relying on it.
export const DEFAULT_AUTO_CONSENT_POLICY: AutoConsentPolicy = "deny";

// Structurally compatible with the consent object exposed by window.airgap.
export type AirgapConsent = {
  confirmed?: boolean;
  purposes: Record<string, ConsentPurposeValue | undefined>;
};

export type TrackingConsentState = {
  confirmed: boolean;
  // Every purpose Airgap reported, resolved to a boolean. Purposes that Airgap
  // did not report are absent and are treated as denied.
  purposes: Record<string, boolean>;
  // The unmodified Airgap consent, including "Auto" values.
  raw: AirgapConsent | undefined;
};

export function resolveTrackingConsent(
  consent: AirgapConsent | undefined,
  autoConsentPolicy: AutoConsentPolicy = DEFAULT_AUTO_CONSENT_POLICY,
): TrackingConsentState {
  return {
    confirmed: consent?.confirmed === true,
    purposes: Object.fromEntries(
      Object.entries(consent?.purposes ?? {}).map(([purpose, value]) => [
        purpose,
        value === true || (value === "Auto" && autoConsentPolicy === "grant"),
      ]),
    ),
    raw: consent,
  };
}

// Fails closed: unavailable consent and unreported purposes are denied.
export function isPurposeGranted(
  state: TrackingConsentState,
  purpose: string,
): boolean {
  return Object.hasOwn(state.purposes, purpose) && state.purposes[purpose];
}

// Purposes the application depends on that Airgap did not report. Callers
// decide how to surface this; isPurposeGranted already denies them.
export function getUnreportedPurposes(
  consent: AirgapConsent,
  requiredPurposes: readonly string[],
): string[] {
  return requiredPurposes.filter(
    (purpose) => !Object.hasOwn(consent.purposes, purpose),
  );
}
