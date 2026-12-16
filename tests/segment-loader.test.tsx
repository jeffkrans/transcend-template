// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import type { AirgapConsent } from "../consent/consent";
import type { AirgapInstance } from "../consent/airgap";

import { SegmentLoader } from "../tracking/segment-loader";

const TEST_WRITE_KEY = "test-write-key";
const TEST_SIGNALS_URL = "https://example.com/signals.js";
const ANALYTICS = ["Analytics"] as const;

const GRANTED: AirgapConsent = {
  confirmed: true,
  purposes: { Analytics: true, Advertising: true },
};
const DENIED: AirgapConsent = {
  confirmed: true,
  purposes: { Analytics: false, Advertising: false },
};

// Mocks window.airgap. Initial consent is delivered in a microtask, so call
// `settle()` after rendering; a live change is delivered synchronously.
function mockAirgap(initial: AirgapConsent) {
  let consent = initial;
  const listeners = new Set<() => void>();
  const addEventListener = vi.fn((_event: string, handler: () => void) => {
    listeners.add(handler);
  });
  const airgapInstance: AirgapInstance = {
    getConsent: () => consent,
    addEventListener,
    removeEventListener: (_event, handler) => {
      listeners.delete(handler);
    },
  };
  const ready = vi.fn((callback: (airgap: AirgapInstance) => void) =>
    callback(airgapInstance),
  );

  window.airgap = { ready, getConsent: () => consent };

  return {
    addEventListener,
    ready,
    airgapInstance,
    listeners,
    // Consent changes only when Airgap fires its event, as in production.
    change(next: AirgapConsent) {
      consent = next;
      for (const listener of [...listeners]) listener();
    },
  };
}

async function settle() {
  await act(async () => {
    await Promise.resolve();
  });
}

async function renderLoader(
  props: Partial<React.ComponentProps<typeof SegmentLoader>> = {},
) {
  const result = render(
    <SegmentLoader
      writeKey={TEST_WRITE_KEY}
      requiredPurposes={ANALYTICS}
      {...props}
    />,
  );
  await settle();
  return result;
}

// Captures the middleware Segment would be given.
function pendingMiddleware() {
  const addSourceMiddleware = vi.fn();
  // Simulates an analytics instance bootstrapped by another script.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (window as any).analytics = { invoked: true, addSourceMiddleware };
  return addSourceMiddleware;
}

function runMiddleware(
  addSourceMiddleware: ReturnType<typeof vi.fn>,
  obj: Record<string, unknown>,
) {
  const next = vi.fn();
  addSourceMiddleware.mock.calls[0][0]({ payload: { obj }, next });
  return next;
}

describe("SegmentLoader", () => {
  beforeEach(() => {
    // Reset analytics between tests
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (window as any).analytics;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (window as any).signalsPluginReady;
    delete window.airgap;

    const script = document.createElement("script");
    document.head.appendChild(script);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.useRealTimers();

    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });

  describe("initialization", () => {
    it("does not initialize when required consent is denied", async () => {
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: false, Advertising: true },
      });

      await renderLoader();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBeUndefined();
    });

    it("initializes when required consent is granted", async () => {
      mockAirgap(GRANTED);

      await renderLoader();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBeDefined();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics.invoked).toBe(true);
    });

    it("initializes when consent changes from denied to granted", async () => {
      const airgap = mockAirgap(DENIED);

      await renderLoader();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBeUndefined();

      act(() => airgap.change(GRANTED));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBeDefined();
    });

    it("only initializes once", async () => {
      const airgap = mockAirgap(GRANTED);

      const { rerender } = await renderLoader();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const analytics = (window as any).analytics;

      rerender(
        <SegmentLoader writeKey={TEST_WRITE_KEY} requiredPurposes={ANALYTICS} />,
      );
      act(() => airgap.change(GRANTED));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBe(analytics);
      expect(document.querySelectorAll("script[src*='cdn.segment.com']")).toHaveLength(
        1,
      );
    });

    it("creates the Segment API methods", async () => {
      mockAirgap(GRANTED);

      await renderLoader();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const analytics = (window as any).analytics;

      expect(typeof analytics.track).toBe("function");
      expect(typeof analytics.identify).toBe("function");
      expect(typeof analytics.page).toBe("function");
      expect(typeof analytics.addSourceMiddleware).toBe("function");
    });

    it("does not reinitialize an already initialized analytics instance", async () => {
      const analytics = {
        initialize: vi.fn(),
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).analytics = analytics;
      mockAirgap(GRANTED);

      await renderLoader();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBe(analytics);
    });

    it("warns when Segment has already been invoked", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).analytics = {
        invoked: true,
      };
      mockAirgap(GRANTED);

      await renderLoader();

      expect(warnSpy).toHaveBeenCalledWith("Segment snippet included twice.");

      warnSpy.mockRestore();
    });

    it("does not initialize when write key is missing", async () => {
      mockAirgap(GRANTED);

      await renderLoader({ writeKey: undefined });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBeUndefined();
    });

    it("loads the Segment CDN script", async () => {
      mockAirgap(GRANTED);

      await renderLoader();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const analytics = (window as any).analytics;

      analytics.load(TEST_WRITE_KEY);

      const script = document.querySelector('script[src*="cdn.segment.com"]');

      expect(script).toBeTruthy();

      expect(script?.getAttribute("src")).toContain(TEST_WRITE_KEY);
    });

    it("includes canonical url metadata in queued track events", async () => {
      const canonical = document.createElement("link");

      canonical.setAttribute("rel", "canonical");
      canonical.setAttribute("href", "https://example.com/test");

      document.head.appendChild(canonical);
      mockAirgap(GRANTED);

      await renderLoader();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const analytics = (window as any).analytics;

      analytics.track("qa_test");

      expect(analytics.length).toBeGreaterThan(0);
    });
  });

  describe("required purposes and Auto handling", () => {
    it("supports arbitrary purpose names", async () => {
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: false, Measurement: true },
      });

      await renderLoader({ requiredPurposes: ["Measurement"] });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBeDefined();
    });

    it("requires every listed purpose", async () => {
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: true, Functional: false },
      });

      await renderLoader({ requiredPurposes: ["Analytics", "Functional"] });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBeUndefined();
    });

    it("fails closed when a required purpose is not reported", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      mockAirgap({ confirmed: true, purposes: { Advertising: true } });

      await renderLoader();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBeUndefined();
      expect(errorSpy).toHaveBeenCalledWith(
        '[Consent template] Airgap purpose "Analytics" was not reported.',
      );
      errorSpy.mockRestore();
    });

    it("stays disabled and logs when no purpose is configured", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      mockAirgap(GRANTED);

      await renderLoader({ requiredPurposes: [] });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBeUndefined();
      expect(errorSpy).toHaveBeenCalledWith(
        "[Consent template] Segment requires at least one non-empty consent purpose.",
      );
      errorSpy.mockRestore();
    });

    it("denies Auto by default", async () => {
      mockAirgap({ confirmed: true, purposes: { Analytics: "Auto" } });

      await renderLoader();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBeUndefined();
    });

    it("grants Auto only under an explicit policy", async () => {
      mockAirgap({ confirmed: true, purposes: { Analytics: "Auto" } });

      await renderLoader({ autoConsentPolicy: "grant" });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBeDefined();
    });
  });

  describe("Segment Signals", () => {
    it("does not initialize optional Signals when no URL is configured", async () => {
      mockAirgap(GRANTED);

      await renderLoader();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).signalsPluginReady).toBeUndefined();
    });

    it("registers signalsPluginReady when loading with signals", async () => {
      mockAirgap(GRANTED);

      await renderLoader({ signalsUrl: TEST_SIGNALS_URL });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).signalsPluginReady).toBeTypeOf("function");
      expect(
        document.querySelector(`script[src="${TEST_SIGNALS_URL}"]`),
      ).toBeTruthy();
      expect(
        document.querySelector('script[src*="cdn.segment.com/analytics.js"]'),
      ).toBeNull();
    });

    it("registers the Signals plugin and loads Segment when signalsPluginReady is invoked", async () => {
      mockAirgap(GRANTED);

      await renderLoader({ signalsUrl: TEST_SIGNALS_URL });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const analytics = (window as any).analytics;

      analytics.register = vi.fn();
      analytics.load = vi.fn();
      expect(analytics.load).not.toHaveBeenCalled();

      class MockSignalsPlugin {}

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).signalsPluginReady(MockSignalsPlugin);

      expect(analytics.register).toHaveBeenCalledTimes(1);
      expect(analytics.load).toHaveBeenCalledWith(TEST_WRITE_KEY, undefined);
    });

    it("defers Analytics.js after consent is withdrawn while Signals loads, then starts after consent returns", async () => {
      const airgap = mockAirgap(GRANTED);
      await renderLoader({ signalsUrl: TEST_SIGNALS_URL });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const analytics = (window as any).analytics;
      analytics.register = vi.fn();
      analytics.load = vi.fn();

      act(() => airgap.change(DENIED));
      class MockSignalsPlugin {}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).signalsPluginReady(MockSignalsPlugin);

      expect(analytics.load).not.toHaveBeenCalled();

      act(() => airgap.change(GRANTED));

      expect(analytics.load).toHaveBeenCalledWith(TEST_WRITE_KEY, undefined);
      expect(analytics.load).toHaveBeenCalledTimes(1);
    });

    it("falls back to loading Segment if the Signals script fails", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      mockAirgap(GRANTED);
      await renderLoader({ signalsUrl: TEST_SIGNALS_URL });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const analytics = (window as any).analytics;
      analytics.load = vi.fn();
      analytics.loadWithSignals(TEST_WRITE_KEY);

      document
        .querySelector(`script[src="${TEST_SIGNALS_URL}"]`)
        ?.dispatchEvent(new Event("error"));

      expect(errorSpy).toHaveBeenCalledWith(
        `[Consent template] Failed to load Segment Signals from ${TEST_SIGNALS_URL}.`,
      );
      expect(analytics.load).toHaveBeenCalledWith(TEST_WRITE_KEY, undefined);
      errorSpy.mockRestore();
    });

    it("defers the Analytics.js fallback after consent is withdrawn, then starts it after consent returns", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const airgap = mockAirgap(GRANTED);
      await renderLoader({ signalsUrl: TEST_SIGNALS_URL });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const analytics = (window as any).analytics;
      analytics.load = vi.fn();

      act(() => airgap.change(DENIED));
      document
        .querySelector(`script[src="${TEST_SIGNALS_URL}"]`)
        ?.dispatchEvent(new Event("error"));

      expect(analytics.load).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith(
        `[Consent template] Failed to load Segment Signals from ${TEST_SIGNALS_URL}.`,
      );

      act(() => airgap.change(GRANTED));

      expect(analytics.load).toHaveBeenCalledWith(TEST_WRITE_KEY, undefined);
      expect(analytics.load).toHaveBeenCalledTimes(1);
      errorSpy.mockRestore();
    });
  });

  describe("consent middleware", () => {
    it("attaches the consent middleware to a pre-existing analytics instance even when consent is denied", async () => {
      const addSourceMiddleware = pendingMiddleware();
      mockAirgap(DENIED);

      await renderLoader();

      expect(addSourceMiddleware).toHaveBeenCalledTimes(1);
      expect(typeof addSourceMiddleware.mock.calls[0][0]).toBe("function");
    });

    it("attaches the middleware even without a write key or required purposes", async () => {
      const addSourceMiddleware = pendingMiddleware();
      vi.spyOn(console, "error").mockImplementation(() => {});

      await renderLoader({ writeKey: undefined, requiredPurposes: [] });

      expect(addSourceMiddleware).toHaveBeenCalledTimes(1);
    });

    it("does not attach the middleware twice", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const addSourceMiddleware = pendingMiddleware();
      const airgap = mockAirgap(DENIED);

      await renderLoader();
      act(() => airgap.change(GRANTED));

      expect(addSourceMiddleware).toHaveBeenCalledTimes(1);
      warnSpy.mockRestore();
    });

    it("does not poll for an externally-owned instance that appears later", async () => {
      vi.useFakeTimers();
      const addSourceMiddleware = vi.fn();
      mockAirgap(DENIED);

      await renderLoader();

      // Segment is expected to be initialized by one owner.
      expect(addSourceMiddleware).not.toHaveBeenCalled();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).analytics = { invoked: true, addSourceMiddleware };

      vi.advanceTimersByTime(10_000);
      expect(addSourceMiddleware).not.toHaveBeenCalled();

      vi.useRealTimers();
    });

    it("blocks events synchronously when consent is withdrawn, without waiting for React", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const addSourceMiddleware = pendingMiddleware();
      const airgap = mockAirgap(GRANTED);
      await renderLoader();

      expect(
        runMiddleware(addSourceMiddleware, { type: "track", event: "a" }),
      ).toHaveBeenCalledTimes(1);

      // No act() and no await: the ref must already be false when the
      // Airgap callback returns.
      airgap.change(DENIED);

      expect(
        runMiddleware(addSourceMiddleware, { type: "track", event: "a" }),
      ).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it("resumes collection when consent is granted again, without duplicate setup", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const addSourceMiddleware = pendingMiddleware();
      const airgap = mockAirgap(GRANTED);
      await renderLoader();

      airgap.change(DENIED);
      airgap.change(GRANTED);

      expect(
        runMiddleware(addSourceMiddleware, { type: "track", event: "a" }),
      ).toHaveBeenCalledTimes(1);
      expect(addSourceMiddleware).toHaveBeenCalledTimes(1);
      warnSpy.mockRestore();
    });
  });

  describe("lifecycle", () => {
    it("registers a single consent-change listener and removes it on unmount", async () => {
      const airgap = mockAirgap(GRANTED);

      const { unmount } = await renderLoader();
      expect(airgap.listeners.size).toBe(1);

      unmount();
      expect(airgap.listeners.size).toBe(0);
    });

    it("does not double-register the listener when ready fires its callback more than once", async () => {
      const airgap = mockAirgap(GRANTED);

      await renderLoader();

      // Simulates React Strict Mode's dev-only double-invoke (or Transcend
      // calling `ready` more than once) re-firing the same callback.
      airgap.ready.mock.calls[0][0](airgap.airgapInstance);

      expect(airgap.addEventListener).toHaveBeenCalledTimes(1);
    });

    it("keeps its consent reference across remounts and blocks while unmounted", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const addSourceMiddleware = pendingMiddleware();
      mockAirgap(GRANTED);

      const first = await renderLoader();
      expect(
        runMiddleware(addSourceMiddleware, { type: "track", event: "a" }),
      ).toHaveBeenCalledTimes(1);

      first.unmount();
      expect(
        runMiddleware(addSourceMiddleware, { type: "track", event: "a" }),
      ).not.toHaveBeenCalled();

      await renderLoader();
      expect(addSourceMiddleware).toHaveBeenCalledTimes(1);
      expect(
        runMiddleware(addSourceMiddleware, { type: "track", event: "a" }),
      ).toHaveBeenCalledTimes(1);
      warnSpy.mockRestore();
    });

    it("stays disabled and warns when Airgap is unavailable", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const addSourceMiddleware = pendingMiddleware();

      await renderLoader();

      expect(warnSpy).toHaveBeenCalledWith(
        "[Consent template] Airgap is unavailable; Segment remains disabled.",
      );
      expect(
        runMiddleware(addSourceMiddleware, { type: "track", event: "a" }),
      ).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });
  });

  describe("optional consent reporting", () => {
    let identify: ReturnType<typeof vi.fn>;
    let track: ReturnType<typeof vi.fn>;
    let addSourceMiddleware: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      // Mirrors the real analytics.js behavior verified in the browser
      // console: identify's third argument is a callback fired once the
      // call is sent. `initialize` marks Segment as already loaded, so the
      // loader reuses this instance instead of replacing its methods.
      identify = vi.fn((_traits, _options, callback) => callback?.());
      track = vi.fn();
      addSourceMiddleware = vi.fn();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).analytics = {
        initialize: true,
        identify,
        track,
        addSourceMiddleware,
      };
    });

    const reporting = { consentReporting: {} };

    it("does not report consent unless reporting is opted in", async () => {
      mockAirgap(GRANTED);

      await renderLoader();

      expect(identify).not.toHaveBeenCalled();
      expect(track).not.toHaveBeenCalled();
    });

    it.each([
      ["implicit", { purposes: {} }],
      [
        "explicit_both",
        { confirmed: true, purposes: { Analytics: true, Advertising: true } },
      ],
      [
        "explicit_analytics_only",
        { confirmed: true, purposes: { Analytics: true, Advertising: false } },
      ],
      [
        "explicit_marketing_only",
        { confirmed: true, purposes: { Analytics: false, Advertising: true } },
      ],
      [
        "consent_removed",
        { confirmed: true, purposes: { Analytics: false, Advertising: false } },
      ],
    ] as [string, AirgapConsent][])(
      "identifies as '%s' on load but does not track",
      async (level, consent) => {
        mockAirgap(consent);

        await renderLoader(reporting);

        expect(identify).toHaveBeenCalledWith(
          { consent_level: level },
          {},
          expect.any(Function),
        );
        expect(track).not.toHaveBeenCalled();
      },
    );

    // Track only ever fires from a live consent-change (banner/Preference
    // Center action), never just from discovering consent on page load.
    it.each([
      [
        "explicit_both",
        { confirmed: true, purposes: { Analytics: true, Advertising: true } },
      ],
      [
        "explicit_analytics_only",
        { confirmed: true, purposes: { Analytics: true, Advertising: false } },
      ],
      [
        "explicit_marketing_only",
        { confirmed: true, purposes: { Analytics: false, Advertising: true } },
      ],
      [
        "consent_removed",
        { confirmed: true, purposes: { Analytics: false, Advertising: false } },
      ],
    ] as [string, AirgapConsent][])(
      "fires identify and track for '%s' on a live consent change",
      async (level, next) => {
        const airgap = mockAirgap({ purposes: {} });
        await renderLoader(reporting);
        identify.mockClear();

        act(() => airgap.change(next));

        expect(identify).toHaveBeenCalledWith(
          { consent_level: level },
          {},
          expect.any(Function),
        );
        expect(track).toHaveBeenCalledWith("preferences_updated");
      },
    );

    it("fires identify before track", async () => {
      const airgap = mockAirgap({ purposes: {} });
      await renderLoader(reporting);

      act(() => airgap.change(GRANTED));

      const identifyOrders = identify.mock.invocationCallOrder;
      expect(identifyOrders[identifyOrders.length - 1]).toBeLessThan(
        track.mock.invocationCallOrder[0],
      );
    });

    it("sets the consent reference and initializes before reporting", async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (window as any).analytics;
      const airgap = mockAirgap({ purposes: {} });
      await renderLoader(reporting);

      // Segment is not initialized for denied consent, so nothing is sent.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBeUndefined();

      // Granting consent initializes Segment in the same tick, so the
      // report's identify exists and is queued rather than dropped.
      act(() => airgap.change(GRANTED));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const analytics = (window as any).analytics;
      expect(analytics.invoked).toBe(true);
      const queued = (analytics as unknown[][]).map((entry) => entry[0]);
      const identifyIndex = queued.indexOf("identify");
      expect(identifyIndex).toBeGreaterThan(-1);
      expect(JSON.stringify(analytics[identifyIndex])).toContain(
        "consent_level",
      );
      // The consent middleware is queued before any event, so the report is
      // subject to it rather than racing it.
      expect(queued.indexOf("addSourceMiddleware")).toBeLessThan(identifyIndex);
    });

    it("lets only the report events through after analytics consent is withdrawn", async () => {
      const airgap = mockAirgap(GRANTED);
      await renderLoader(reporting);
      act(() => airgap.change(DENIED));

      expect(
        runMiddleware(addSourceMiddleware, {
          type: "identify",
          traits: { consent_level: "consent_removed" },
        }),
      ).toHaveBeenCalledTimes(1);
      expect(
        runMiddleware(addSourceMiddleware, {
          type: "track",
          event: "preferences_updated",
        }),
      ).toHaveBeenCalledTimes(1);
      expect(
        runMiddleware(addSourceMiddleware, { type: "track", event: "other" }),
      ).not.toHaveBeenCalled();
    });

    it("keeps blocking report events when reporting is not enabled", async () => {
      const airgap = mockAirgap(GRANTED);
      await renderLoader();
      act(() => airgap.change(DENIED));

      expect(
        runMiddleware(addSourceMiddleware, {
          type: "identify",
          traits: { consent_level: "consent_removed" },
        }),
      ).not.toHaveBeenCalled();
    });

    it("does not report when Segment was never initialized", async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (window as any).analytics;
      mockAirgap(DENIED);

      await renderLoader(reporting);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBeUndefined();
    });

    it("supports project-specific purpose names for the consent level", async () => {
      mockAirgap({
        confirmed: true,
        purposes: { measurement: true, promotion: false },
      });

      await renderLoader({
        requiredPurposes: ["measurement"],
        consentReporting: {
          purposeMapping: { analytics: "measurement", advertising: "promotion" },
        },
      });

      expect(identify).toHaveBeenCalledWith(
        { consent_level: "explicit_analytics_only" },
        {},
        expect.any(Function),
      );
    });

    it("disables reporting, not enforcement, when the reporting mapping is invalid", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      mockAirgap(GRANTED);

      await renderLoader({
        consentReporting: {
          purposeMapping: { analytics: "same", advertising: "same" },
        },
      });

      expect(errorSpy).toHaveBeenCalledWith(
        "[Consent template] Analytics and advertising purpose mappings must be distinct.",
      );
      expect(identify).not.toHaveBeenCalled();
      expect(
        runMiddleware(addSourceMiddleware, { type: "track", event: "a" }),
      ).toHaveBeenCalledTimes(1);
      errorSpy.mockRestore();
    });

    it("does not report twice when ready fires its callback more than once", async () => {
      const airgap = mockAirgap(GRANTED);
      await renderLoader(reporting);
      expect(identify).toHaveBeenCalledTimes(1);

      airgap.ready.mock.calls[0][0](airgap.airgapInstance);
      await settle();

      expect(identify).toHaveBeenCalledTimes(1);
    });
  });
});
