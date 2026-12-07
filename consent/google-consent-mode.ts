import type { TrackingConsentState } from "./analytics-consent";

export type GoogleConsentCommand = (
  command: string,
  action: string,
  params: Record<string, string>,
) => void;

export type GoogleConsentWindow = {
  gtag?: GoogleConsentCommand;
};

export const GOOGLE_CONSENT_DEFAULT_SCRIPT = `
  window.dataLayer = window.dataLayer || [];

  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };

  window.gtag("set", "developer_id.dODQ2Mj", true);

  window.gtag("consent", "default", {
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    functionality_storage: "denied",
    personalization_storage: "denied",
    security_storage: "denied"
  });
`;

export function updateGoogleConsentMode(
  target: GoogleConsentWindow,
  state: TrackingConsentState,
): void {
  if (typeof target.gtag !== "function") {
    return;
  }

  target.gtag("consent", "update", {
    analytics_storage: state.analyticsGranted ? "granted" : "denied",
    ad_storage: state.advertisingGranted ? "granted" : "denied",
    ad_user_data: state.advertisingGranted ? "granted" : "denied",
    ad_personalization: state.advertisingGranted ? "granted" : "denied",
  });
}
