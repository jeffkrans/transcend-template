// @vitest-environment jsdom

// Regression reference: the original Global X behavior (Segment gated on
// Analytics, GTM gated on Advertising, manual Google Consent Mode updates,
// optional consent reporting), exercised through the reusable building blocks
// with the real loaders.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import type { AirgapConsent } from "../consent/consent";
import type { AirgapInstance } from "../consent/airgap";
import { GlobalXTracking } from "../examples/global-x-enhanced";

const SEGMENT_KEY = "test-write-key";
const GTM_ID = "GTM-TEST";

function mockAirgap(initial: AirgapConsent) {
  let consent = initial;
  const listeners = new Set<() => void>();
  const airgapInstance: AirgapInstance = {
    getConsent: () => consent,
    addEventListener: (_event, handler) => {
      listeners.add(handler);
    },
    removeEventListener: (_event, handler) => {
      listeners.delete(handler);
    },
  };

  window.airgap = {
    ready: (callback) => callback(airgapInstance),
    getConsent: () => consent,
  };

  return {
    listeners,
    change(next: AirgapConsent) {
      consent = next;
      for (const listener of [...listeners]) listener();
    },
  };
}

async function renderGlobalX(
  props: Partial<React.ComponentProps<typeof GlobalXTracking>> = {},
) {
  const result = render(
    <GlobalXTracking
      segmentWriteKey={SEGMENT_KEY}
      gtmId={GTM_ID}
      {...props}
    />,
  );
  await act(async () => {
    await Promise.resolve();
  });
  return result;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const win = window as any;

function segmentStarted() {
  return Boolean(win.analytics?.invoked);
}

function gtmStarted() {
  return Boolean(
    document.querySelector(`script[data-consent-template-gtm-id="${GTM_ID}"]`),
  );
}

beforeEach(() => {
  delete win.analytics;
  delete win.gtag;
  delete win.airgap;
  win.dataLayer = [];
  document.head.appendChild(document.createElement("script"));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

describe("Global X enhanced configuration", () => {
  describe("provider gating", () => {
    it("starts Segment and GTM when both purposes are granted", async () => {
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: true, Advertising: true },
      });

      await renderGlobalX();

      expect(segmentStarted()).toBe(true);
      expect(gtmStarted()).toBe(true);
    });

    it("keeps Segment off when analytics consent is false", async () => {
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: false, Advertising: true },
      });

      await renderGlobalX();

      expect(segmentStarted()).toBe(false);
      expect(gtmStarted()).toBe(true);
    });

    it("keeps GTM off when advertising consent is false", async () => {
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: true, Advertising: false },
      });

      await renderGlobalX();

      expect(segmentStarted()).toBe(true);
      expect(gtmStarted()).toBe(false);
    });

    it("keeps both off when consent purposes are missing", async () => {
      mockAirgap({ purposes: {} });

      await renderGlobalX();

      expect(segmentStarted()).toBe(false);
      expect(gtmStarted()).toBe(false);
    });

    it("fails closed for only the provider whose purpose is missing", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      mockAirgap({ confirmed: true, purposes: { Analytics: true } });

      await renderGlobalX();

      expect(segmentStarted()).toBe(true);
      expect(gtmStarted()).toBe(false);
    });

    it("keeps both off when Airgap is unavailable", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});

      await renderGlobalX();

      expect(segmentStarted()).toBe(false);
      expect(gtmStarted()).toBe(false);
    });

    it("denies Auto by default", async () => {
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: "Auto", Advertising: "Auto" },
      });

      await renderGlobalX();

      expect(segmentStarted()).toBe(false);
      expect(gtmStarted()).toBe(false);
    });

    it("grants Auto only under the configured policy", async () => {
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: "Auto", Advertising: "Auto" },
      });

      await renderGlobalX({ autoConsentPolicy: "grant" });

      expect(segmentStarted()).toBe(true);
      expect(gtmStarted()).toBe(true);
    });

    it("starts a provider when consent is granted later, once", async () => {
      const airgap = mockAirgap({
        confirmed: true,
        purposes: { Analytics: false, Advertising: false },
      });
      await renderGlobalX();
      expect(segmentStarted()).toBe(false);

      act(() =>
        airgap.change({
          confirmed: true,
          purposes: { Analytics: true, Advertising: true },
        }),
      );

      expect(segmentStarted()).toBe(true);
      expect(gtmStarted()).toBe(true);

      act(() =>
        airgap.change({
          confirmed: true,
          purposes: { Analytics: true, Advertising: true },
        }),
      );

      expect(
        document.querySelectorAll("script[src*='googletagmanager.com']"),
      ).toHaveLength(1);
      expect(
        document.querySelectorAll("script[src*='cdn.segment.com']"),
      ).toHaveLength(1);
    });

    it("does not duplicate scripts or subscriptions across remounts", async () => {
      const airgap = mockAirgap({
        confirmed: true,
        purposes: { Analytics: true, Advertising: true },
      });

      const first = await renderGlobalX();
      expect(airgap.listeners.size).toBe(2); // SegmentLoader + TrackingManager
      first.unmount();
      expect(airgap.listeners.size).toBe(0);

      vi.spyOn(console, "warn").mockImplementation(() => {});
      await renderGlobalX();

      expect(airgap.listeners.size).toBe(2);
      expect(
        document.querySelectorAll("script[src*='googletagmanager.com']"),
      ).toHaveLength(1);
    });
  });

  describe("manual Google Consent Mode", () => {
    it("updates on initialization", async () => {
      const gtag = vi.fn();
      win.gtag = gtag;
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: true, Advertising: false },
      });

      await renderGlobalX();

      expect(gtag).toHaveBeenCalledWith("consent", "update", {
        analytics_storage: "granted",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
      });
    });

    it("updates when consent changes", async () => {
      const gtag = vi.fn();
      win.gtag = gtag;
      const airgap = mockAirgap({
        confirmed: true,
        purposes: { Analytics: true, Advertising: true },
      });
      await renderGlobalX();
      gtag.mockClear();

      act(() =>
        airgap.change({
          confirmed: true,
          purposes: { Analytics: false, Advertising: false },
        }),
      );

      expect(gtag).toHaveBeenCalledWith("consent", "update", {
        analytics_storage: "denied",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
      });
    });

    it("denies Auto by default", async () => {
      const gtag = vi.fn();
      win.gtag = gtag;
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: "Auto", Advertising: "Auto" },
      });

      await renderGlobalX();

      expect(gtag).toHaveBeenCalledWith("consent", "update", {
        analytics_storage: "denied",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
      });
    });
  });

  describe("Segment enforcement", () => {
    it("blocks Segment events immediately when analytics consent is withdrawn", async () => {
      const airgap = mockAirgap({
        confirmed: true,
        purposes: { Analytics: true, Advertising: true },
      });
      await renderGlobalX();

      const addSourceMiddleware = vi.fn();
      // The real stub queues addSourceMiddleware calls made before analytics.js
      // loads; replay the queued middleware to inspect it.
      const queued = (win.analytics as unknown[][]).find(
        (entry) => entry[0] === "addSourceMiddleware",
      );
      expect(queued).toBeDefined();
      addSourceMiddleware(queued![1]);
      const middleware = addSourceMiddleware.mock.calls[0][0];

      const send = () => {
        const next = vi.fn();
        middleware({
          payload: { obj: { type: "track", event: "page_view" } },
          next,
        });
        return next;
      };

      expect(send()).toHaveBeenCalledTimes(1);

      airgap.change({
        confirmed: true,
        purposes: { Analytics: false, Advertising: true },
      });

      expect(send()).not.toHaveBeenCalled();
    });
  });

  describe("optional consent reporting", () => {
    function installAnalytics() {
      const identify = vi.fn((_traits, _options, callback) => callback?.());
      const track = vi.fn();
      win.analytics = {
        initialize: true,
        identify,
        track,
        addSourceMiddleware: vi.fn(),
      };
      return { identify, track };
    }

    it("is off by default", async () => {
      const { identify, track } = installAnalytics();
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: true, Advertising: true },
      });

      await renderGlobalX();

      expect(identify).not.toHaveBeenCalled();
      expect(track).not.toHaveBeenCalled();
    });

    it("identifies on load without tracking when enabled", async () => {
      const { identify, track } = installAnalytics();
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: true, Advertising: true },
      });

      await renderGlobalX({ enableConsentReporting: true });

      expect(identify).toHaveBeenCalledWith(
        { consent_level: "explicit_both" },
        {},
        expect.any(Function),
      );
      expect(track).not.toHaveBeenCalled();
    });

    it("identifies then tracks preferences_updated on a live change", async () => {
      const { identify, track } = installAnalytics();
      const airgap = mockAirgap({ purposes: {} });
      await renderGlobalX({ enableConsentReporting: true });

      act(() =>
        airgap.change({
          confirmed: true,
          purposes: { Analytics: false, Advertising: false },
        }),
      );

      expect(identify).toHaveBeenLastCalledWith(
        { consent_level: "consent_removed" },
        {},
        expect.any(Function),
      );
      expect(track).toHaveBeenCalledWith("preferences_updated");
      expect(
        identify.mock.invocationCallOrder[
          identify.mock.invocationCallOrder.length - 1
        ],
      ).toBeLessThan(track.mock.invocationCallOrder[0]);
    });
  });
});
