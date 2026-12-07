import type {
  AnalyticsConsent,
  TrackingConsentState,
} from "./analytics-consent";

export const PREFERENCES_UPDATED_EVENT = "preferences_updated";

export function getConsentIdentifyTraits(
  state: TrackingConsentState,
): Record<string, unknown> {
  return { consent_level: state.consentLevel };
}

export function shouldReportPreferencesUpdated(
  consent: AnalyticsConsent | undefined,
  isLiveChange: boolean,
): boolean {
  return isLiveChange && consent?.confirmed === true;
}
