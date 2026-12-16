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

  function createAirgap(initial: { confirmed: boolean; purposes: Record<string, boolean> }) {
    let consent = initial;
    const listeners = new Set<() => void>();
    const instance = Object.freeze({
      getConsent: () => consent,
      addEventListener: (_event: string, handler: () => void) => {
        listeners.add(handler);
      },
      removeEventListener: (_event: string, handler: () => void) => {
        listeners.delete(handler);
      },
    });

    return {
      target: {
        airgap: {
          ready: (callback: (airgap: typeof instance) => void) =>
            callback(instance),
          getConsent: () => consent,
        },
      },
      listeners,
      change(next: typeof initial) {
        consent = next;
        for (const listener of [...listeners]) listener();
      },
    };
  }

  it("supports independent subscribers on the same Airgap instance", async () => {
    const airgap = createAirgap({ confirmed: true, purposes: { Analytics: true } });
    const first = { onInitialConsent: vi.fn(), onConsentChange: vi.fn() };
    const second = { onInitialConsent: vi.fn(), onConsentChange: vi.fn() };

    const cleanupFirst = subscribeToAirgap(airgap.target, first);
    subscribeToAirgap(airgap.target, second);

    await Promise.resolve();
    expect(first.onInitialConsent).toHaveBeenCalledTimes(1);
    expect(second.onInitialConsent).toHaveBeenCalledTimes(1);

    airgap.change({ confirmed: true, purposes: { Analytics: false } });
    expect(first.onConsentChange).toHaveBeenCalledTimes(1);
    expect(second.onConsentChange).toHaveBeenCalledTimes(1);

    cleanupFirst();
    airgap.change({ confirmed: true, purposes: { Analytics: true } });
    expect(first.onConsentChange).toHaveBeenCalledTimes(1);
    expect(second.onConsentChange).toHaveBeenCalledTimes(2);
  });

  it("attaches once per subscription when ready fires its callback repeatedly", async () => {
    const addEventListener = vi.fn();
    const onInitialConsent = vi.fn();
    const instance = Object.freeze({
      getConsent: () => ({ purposes: {} }),
      addEventListener,
    });
    let readyCallback: ((airgap: typeof instance) => void) | undefined;

    subscribeToAirgap(
      {
        airgap: {
          ready: (callback: (airgap: typeof instance) => void) => {
            readyCallback = callback;
          },
          getConsent: () => ({ purposes: {} }),
        },
      },
      { onInitialConsent, onConsentChange: vi.fn() },
    );

    readyCallback?.(instance);
    readyCallback?.(instance);
    await Promise.resolve();

    expect(addEventListener).toHaveBeenCalledTimes(1);
    expect(onInitialConsent).toHaveBeenCalledTimes(1);
  });

  it("does not modify the Airgap instance", () => {
    // createAirgap freezes the instance; mutation would throw in strict mode.
    const airgap = createAirgap({ confirmed: true, purposes: {} });

    expect(() =>
      subscribeToAirgap(airgap.target, {
        onInitialConsent: vi.fn(),
        onConsentChange: vi.fn(),
      })(),
    ).not.toThrow();
  });

  it("does not duplicate subscriptions across remounts", async () => {
    const airgap = createAirgap({ confirmed: true, purposes: { Analytics: true } });
    const callbacks = { onInitialConsent: vi.fn(), onConsentChange: vi.fn() };

    // Mount, unmount, mount again (React Strict Mode shape).
    subscribeToAirgap(airgap.target, callbacks)();
    expect(airgap.listeners.size).toBe(0);

    subscribeToAirgap(airgap.target, callbacks);
    await Promise.resolve();

    expect(airgap.listeners.size).toBe(1);
    expect(callbacks.onInitialConsent).toHaveBeenCalledTimes(1);

    airgap.change({ confirmed: true, purposes: { Analytics: false } });
    expect(callbacks.onConsentChange).toHaveBeenCalledTimes(1);
  });

  it("ignores later changes from an Airgap without removeEventListener after cleanup", () => {
    let handler: (() => void) | undefined;
    const onConsentChange = vi.fn();

    const cleanup = subscribeToAirgap(
      {
        airgap: {
          ready: (callback: (airgap: any) => void) =>
            callback({
              getConsent: () => ({ purposes: {} }),
              addEventListener: (_event: string, h: () => void) => {
                handler = h;
              },
            }),
          getConsent: () => ({ purposes: {} }),
        },
      },
      { onInitialConsent: vi.fn(), onConsentChange },
    );

    cleanup();
    handler?.();

    expect(onConsentChange).not.toHaveBeenCalled();
  });

  it("reports when Airgap is unavailable and stays inert", () => {
    const onUnavailable = vi.fn();
    const callbacks = {
      onInitialConsent: vi.fn(),
      onConsentChange: vi.fn(),
      onUnavailable,
    };

    const cleanup = subscribeToAirgap({}, callbacks);

    expect(onUnavailable).toHaveBeenCalledTimes(1);
    expect(callbacks.onInitialConsent).not.toHaveBeenCalled();
    expect(() => cleanup()).not.toThrow();
  });

  it("does not throw when Airgap is unavailable and no handler is given", () => {
    expect(() =>
      subscribeToAirgap(
        {},
        { onInitialConsent: vi.fn(), onConsentChange: vi.fn() },
      ),
    ).not.toThrow();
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
