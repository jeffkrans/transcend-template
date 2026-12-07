import type { AnalyticsConsent } from "./consent";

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

declare global {
  interface Window extends AirgapWindow {}
}

export type AirgapConsentCallbacks = {
  onInitialConsent: (consent: AnalyticsConsent | undefined) => void;
  onConsentChange: (consent: AnalyticsConsent | undefined) => void;
};

export function subscribeToAirgap(
  target: AirgapWindow,
  callbacks: AirgapConsentCallbacks,
): () => void {
  let active = true;
  let instanceCleanup: (() => void) | undefined;

  target.airgap?.ready((airgap) => {
    if (!active) {
      return;
    }

    if (airgap.__consentTrackingAttached) {
      return;
    }

    airgap.__consentTrackingAttached = true;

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

    instanceCleanup = () => {
      airgap.removeEventListener?.("consent-change", onConsentChange);
      airgap.__consentTrackingAttached = false;
    };
  });

  return () => {
    if (!active) {
      return;
    }

    active = false;
    instanceCleanup?.();
  };
}
