import type { AnalyticsConsent } from "./analytics-consent";

export type AirgapInstance = {
  getConsent: () => AnalyticsConsent | undefined;
  addEventListener: (event: "consent-change", callback: () => void) => void;
  removeEventListener?: (event: "consent-change", callback: () => void) => void;
  __consentTrackingAttached?: boolean;
};

export type AirgapWindow = {
  airgap?: {
    ready: (callback: (airgap: AirgapInstance) => void) => void;
    getConsent: () => AnalyticsConsent | undefined;
  };
};

export type AirgapConsentCallbacks = {
  onInitialConsent: (consent: AnalyticsConsent | undefined) => void;
  onConsentChange: (consent: AnalyticsConsent | undefined) => void;
};

export function subscribeToAirgap(
  target: AirgapWindow,
  callbacks: AirgapConsentCallbacks,
): () => void {
  let cleanup: (() => void) | undefined;

  target.airgap?.ready((airgap) => {
    if (airgap.__consentTrackingAttached) {
      return;
    }

    airgap.__consentTrackingAttached = true;

    let active = true;
    const onConsentChange = () => {
      if (active) {
        callbacks.onConsentChange(airgap.getConsent());
      }
    };

    queueMicrotask(() => {
      if (active) {
        callbacks.onInitialConsent(airgap.getConsent());
      }
    });

    airgap.addEventListener("consent-change", onConsentChange);

    cleanup = () => {
      active = false;
      airgap.removeEventListener?.("consent-change", onConsentChange);
      airgap.__consentTrackingAttached = false;
    };
  });

  return () => cleanup?.();
}
