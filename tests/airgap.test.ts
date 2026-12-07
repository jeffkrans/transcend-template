import { describe, expect, it, vi } from "vitest";
import { subscribeToAirgap } from "../consent/airgap";

describe("subscribeToAirgap", () => {
  it("reports initial consent and subsequent consent changes", async () => {
    let consent = { confirmed: true, purposes: { Analytics: true } };
    let changeHandler: (() => void) | undefined;

    const onInitialConsent = vi.fn();
    const onConsentChange = vi.fn();

    const target = {
      airgap: {
        ready: (callback: (airgap: any) => void) =>
          callback({
            getConsent: () => consent,
            addEventListener: (_event: string, handler: () => void) => {
              changeHandler = handler;
            },
          }),
        getConsent: () => consent,
      },
    };

    subscribeToAirgap(target, { onInitialConsent, onConsentChange });

    await Promise.resolve();
    expect(onInitialConsent).toHaveBeenCalledWith(consent);

    consent = { confirmed: true, purposes: { Analytics: false } };
    changeHandler?.();

    expect(onConsentChange).toHaveBeenCalledWith(consent);
  });

  it("removes the consent-change listener when cleaned up", () => {
    const removeEventListener = vi.fn();
    const handlerRef: { handler?: () => void } = {};

    const cleanup = subscribeToAirgap(
      {
        airgap: {
          ready: (callback: (airgap: any) => void) =>
            callback({
              getConsent: () => ({ purposes: {} }),
              addEventListener: (_event: string, handler: () => void) => {
                handlerRef.handler = handler;
              },
              removeEventListener,
            }),
          getConsent: () => ({ purposes: {} }),
        },
      },
      {
        onInitialConsent: vi.fn(),
        onConsentChange: vi.fn(),
      },
    );

    cleanup();

    expect(removeEventListener).toHaveBeenCalledWith(
      "consent-change",
      handlerRef.handler,
    );
  });

  it("does not attach twice to the same Airgap instance", () => {
    const addEventListener = vi.fn();
    const airgap = {
      getConsent: () => ({ purposes: {} }),
      addEventListener,
      __consentTrackingAttached: false,
    };
    const target = {
      airgap: {
        ready: (callback: (instance: typeof airgap) => void) =>
          callback(airgap),
        getConsent: () => ({ purposes: {} }),
      },
    };

    subscribeToAirgap(target, {
      onInitialConsent: vi.fn(),
      onConsentChange: vi.fn(),
    });
    subscribeToAirgap(target, {
      onInitialConsent: vi.fn(),
      onConsentChange: vi.fn(),
    });

    expect(addEventListener).toHaveBeenCalledTimes(1);
  });

  it("does not attach or report when cleaned up before Airgap is ready", () => {
    let readyCallback: ((airgap: any) => void) | undefined;
    const callbacks = {
      onInitialConsent: vi.fn(),
      onConsentChange: vi.fn(),
    };

    const cleanup = subscribeToAirgap(
      {
        airgap: {
          ready: (callback: (airgap: any) => void) => {
            readyCallback = callback;
          },
          getConsent: () => ({ purposes: {} }),
        },
      },
      callbacks,
    );

    cleanup();

    readyCallback?.({
      getConsent: () => ({ purposes: {} }),
      addEventListener: vi.fn(),
    });

    expect(callbacks.onInitialConsent).not.toHaveBeenCalled();
    expect(callbacks.onConsentChange).not.toHaveBeenCalled();
  });
});
