import type { AirgapConsent } from "./consent";

export type AirgapInstance = {
  getConsent: () => AirgapConsent | undefined;
  addEventListener: (event: "consent-change", callback: () => void) => void;
  removeEventListener?: (event: "consent-change", callback: () => void) => void;
};

export type AirgapWindow = {
  airgap?: {
    ready: (callback: (airgap: AirgapInstance) => void) => void;
    getConsent: () => AirgapConsent | undefined;
  };
};

declare global {
  interface Window extends AirgapWindow {}
}

export type AirgapConsentCallbacks = {
  onInitialConsent: (consent: AirgapConsent | undefined) => void;
  onConsentChange: (consent: AirgapConsent | undefined) => void;
  // Called once, synchronously, when window.airgap is not available. Airgap is
  // not polled for: if it loads later (asynchronous installation), subscribe
  // again once it is ready. Application-gated providers should stay disabled.
  onUnavailable?: () => void;
};

// A thin interface to Airgap's native API. It never decides what consent
// means and never modifies the Airgap instance. Each subscription is
// independent, so several consumers (and React remounts) can subscribe safely;
// the returned function removes only that subscription.
export function subscribeToAirgap(
  target: AirgapWindow,
  callbacks: AirgapConsentCallbacks,
): () => void {
  if (typeof target.airgap?.ready !== "function") {
    callbacks.onUnavailable?.();
    return () => {};
  }

  let active = true;
  let attached = false;
  let instanceCleanup: (() => void) | undefined;

  target.airgap.ready((airgap) => {
    // `ready` can invoke its callback more than once; attach once per
    // subscription. The guard is local so the Airgap instance is not modified.
    if (!active || attached) {
      return;
    }

    attached = true;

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

    // If this Airgap build has no removeEventListener the listener stays
    // attached but inert: it checks `active` before calling back.
    instanceCleanup = () => {
      airgap.removeEventListener?.("consent-change", onConsentChange);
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
