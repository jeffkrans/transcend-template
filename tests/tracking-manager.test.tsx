// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import type { AnalyticsConsent } from "../consent/consent";
import type { AirgapInstance } from "../consent/airgap";

const segmentLoaderMockState = vi.hoisted(() => ({
  refs: [] as Array<{ current: boolean }>,
}));

vi.mock("../tracking/segment-loader", () => ({
  SegmentLoader: ({
    enabled,
    consentRef,
  }: {
    enabled: boolean;
    consentRef: { current: boolean };
  }) => {
    segmentLoaderMockState.refs.push(consentRef);
    return <div data-testid="segment-loader">{String(enabled)}</div>;
  },
}));

vi.mock("../tracking/gtm-loader", () => ({
  GtmLoader: ({ enabled }: { enabled: boolean }) => (
    <div data-testid="gtm-loader">{String(enabled)}</div>
  ),
}));

import { TrackingManager as CoreTrackingManager } from "../tracking/tracking-manager";

function TrackingManager() {
  return <CoreTrackingManager enableConsentReporting />;
}

beforeEach(() => {
  segmentLoaderMockState.refs.length = 0;
  window.gtag = undefined;
  window.analytics = {
    // Mirrors the real analytics.js behavior verified in the browser
    // console: identify's third argument is a callback fired once the
    // call is sent.
    identify: vi.fn((_traits, _options, callback) => callback?.()),
    track: vi.fn(),
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("TrackingManager", () => {
  function mockAirgap(consent: AnalyticsConsent) {
    const addEventListener = vi.fn();
    const airgapInstance: AirgapInstance = {
      getConsent: () => consent,
      addEventListener,
    };
    const ready = vi.fn((callback: (airgap: AirgapInstance) => void) =>
      callback(airgapInstance),
    );

    window.airgap = { ready, getConsent: () => consent };

    return { addEventListener, ready, airgapInstance };
  }

  it("enables Segment and GTM when consent is granted", async () => {
    mockAirgap({
      purposes: {
        Analytics: true,
        Advertising: true,
      },
    });

    render(<TrackingManager />);

    await waitFor(() => {
      expect(screen.getByTestId("segment-loader").textContent).toBe("true");
      expect(screen.getByTestId("gtm-loader").textContent).toBe("true");
    });
  });

  it("disables Segment when analytics consent is false", async () => {
    mockAirgap({
      purposes: {
        Analytics: false,
        Advertising: true,
      },
    });

    render(<TrackingManager />);

    await waitFor(() => {
      expect(screen.getByTestId("segment-loader").textContent).toBe("false");
      expect(screen.getByTestId("gtm-loader").textContent).toBe("true");
    });
  });

  it("disables GTM when advertising consent is false", async () => {
    mockAirgap({
      purposes: {
        Analytics: true,
        Advertising: false,
      },
    });

    render(<TrackingManager />);

    await waitFor(() => {
      expect(screen.getByTestId("segment-loader").textContent).toBe("true");
      expect(screen.getByTestId("gtm-loader").textContent).toBe("false");
    });
  });

  it("disables providers when consent purposes are missing", async () => {
    mockAirgap({
      purposes: {},
    });

    render(<TrackingManager />);

    await waitFor(() => {
      expect(screen.getByTestId("segment-loader").textContent).toBe("false");
      expect(screen.getByTestId("gtm-loader").textContent).toBe("false");
    });
  });

  it("fails closed for only the provider whose consent purpose is missing", async () => {
    mockAirgap({
      confirmed: true,
      purposes: { Analytics: true },
    });

    render(<TrackingManager />);

    await waitFor(() => {
      expect(screen.getByTestId("segment-loader").textContent).toBe("true");
      expect(screen.getByTestId("gtm-loader").textContent).toBe("false");
    });
  });

  it("applies the configured Auto consent policy", async () => {
    mockAirgap({
      confirmed: true,
      purposes: { Analytics: "Auto", Advertising: "Auto" },
    });

    render(<CoreTrackingManager autoConsentPolicy="grant" />);

    await waitFor(() => {
      expect(screen.getByTestId("segment-loader").textContent).toBe("true");
      expect(screen.getByTestId("gtm-loader").textContent).toBe("true");
    });
  });

  it("denies Auto in Google Consent Mode by default", async () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    mockAirgap({
      confirmed: true,
      purposes: { Analytics: "Auto", Advertising: "Auto" },
    });

    render(<CoreTrackingManager />);

    await waitFor(() => {
      expect(gtag).toHaveBeenCalledWith("consent", "update", {
        analytics_storage: "denied",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
      });
    });
  });

  it("shares the consent reference across manager remounts", async () => {
    mockAirgap({
      confirmed: true,
      purposes: { Analytics: true, Advertising: true },
    });

    const firstRender = render(<CoreTrackingManager />);
    await waitFor(() => {
      expect(segmentLoaderMockState.refs.length).toBeGreaterThan(0);
    });
    const initialRef = segmentLoaderMockState.refs[0];

    firstRender.unmount();
    expect(initialRef.current).toBe(false);
    render(<CoreTrackingManager />);

    await waitFor(() => {
      expect(segmentLoaderMockState.refs.length).toBeGreaterThan(1);
    });
    expect(segmentLoaderMockState.refs.at(-1)).toBe(initialRef);
  });

  it("fails closed when the configured purposes are invalid", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { ready } = mockAirgap({
      confirmed: true,
      purposes: { Analytics: true, Advertising: true },
    });

    render(
      <CoreTrackingManager
        consentPurposeMapping={{
          analytics: "same",
          advertising: "same",
        }}
      />,
    );

    expect(ready).not.toHaveBeenCalled();
    expect(screen.getByTestId("segment-loader").textContent).toBe("false");
    expect(screen.getByTestId("gtm-loader").textContent).toBe("false");
    expect(errorSpy).toHaveBeenCalledWith(
      "[Consent template] Analytics and advertising purpose mappings must be distinct.",
    );

    errorSpy.mockRestore();
  });

  it("does not report consent unless reporting is opted in", async () => {
    mockAirgap({
      confirmed: true,
      purposes: { Analytics: true, Advertising: true },
    });

    render(<CoreTrackingManager />);

    await waitFor(() => {
      expect(screen.getByTestId("segment-loader").textContent).toBe("true");
    });

    expect(window.analytics?.identify).not.toHaveBeenCalled();
    expect(window.analytics?.track).not.toHaveBeenCalled();
  });

  it("registers a consent-change listener", () => {
    const { addEventListener } = mockAirgap({
      purposes: {},
    });

    render(<TrackingManager />);

    expect(addEventListener).toHaveBeenCalledWith(
      "consent-change",
      expect.any(Function),
    );
  });

  it("updates tracking permissions when consent changes", async () => {
    let consent = {
      purposes: {
        Analytics: true,
        Advertising: true,
      },
    };

    let consentChangeHandler: (() => void) | undefined;

    window.airgap = {
      ready: (callback) =>
        callback({
          getConsent: () => consent,
          addEventListener: (_event, handler) => {
            consentChangeHandler = handler;
          },
        }),
      getConsent: () => consent,
    };

    render(<TrackingManager />);

    await waitFor(() => {
      expect(screen.getByTestId("segment-loader").textContent).toBe("true");

      expect(screen.getByTestId("gtm-loader").textContent).toBe("true");
    });

    consent = {
      purposes: {
        Analytics: false,
        Advertising: true,
      },
    };

    consentChangeHandler?.();

    await waitFor(() => {
      expect(screen.getByTestId("segment-loader").textContent).toBe("false");

      expect(screen.getByTestId("gtm-loader").textContent).toBe("true");
    });
  });
  it("updates Google Consent Mode on initialization", async () => {
    const gtag = vi.fn();

    window.gtag = gtag;

    mockAirgap({
      purposes: {
        Analytics: true,
        Advertising: false,
      },
    });

    render(<TrackingManager />);

    await waitFor(() => {
      expect(gtag).toHaveBeenCalledWith("consent", "update", {
        analytics_storage: "granted",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
      });
    });
  });
  it("updates Google Consent Mode when consent changes", async () => {
    const gtag = vi.fn();

    window.gtag = gtag;

    let consent = {
      purposes: {
        Analytics: true,
        Advertising: true,
      },
    };

    let consentChangeHandler: (() => void) | undefined;

    window.airgap = {
      ready: (callback) =>
        callback({
          getConsent: () => consent,
          addEventListener: (_event, handler) => {
            consentChangeHandler = handler;
          },
        }),
      getConsent: () => consent,
    };

    render(<TrackingManager />);

    await waitFor(() => {
      expect(gtag).toHaveBeenCalled();
    });

    gtag.mockClear();

    consent = {
      purposes: {
        Analytics: false,
        Advertising: false,
      },
    };

    consentChangeHandler?.();

    await waitFor(() => {
      expect(gtag).toHaveBeenCalledWith("consent", "update", {
        analytics_storage: "denied",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
      });
    });
  });

  describe("consent-level tracking", () => {
    it("identifies as 'implicit' and does not track when consent is unconfirmed", async () => {
      mockAirgap({
        purposes: {},
      });

      render(<TrackingManager />);

      await waitFor(() => {
        expect(window.analytics?.identify).toHaveBeenCalledWith(
          { consent_level: "implicit" },
          {},
          expect.any(Function),
        );
      });

      expect(window.analytics?.track).not.toHaveBeenCalled();
    });

    it("identifies as 'explicit_both' on load but does not track, even though consent is confirmed", async () => {
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: true, Advertising: true },
      });

      render(<TrackingManager />);

      await waitFor(() => {
        expect(window.analytics?.identify).toHaveBeenCalledWith(
          { consent_level: "explicit_both" },
          {},
          expect.any(Function),
        );
      });

      expect(window.analytics?.track).not.toHaveBeenCalled();
    });

    it("identifies as 'explicit_analytics_only' on load but does not track", async () => {
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: true, Advertising: false },
      });

      render(<TrackingManager />);

      await waitFor(() => {
        expect(window.analytics?.identify).toHaveBeenCalledWith(
          { consent_level: "explicit_analytics_only" },
          {},
          expect.any(Function),
        );
      });

      expect(window.analytics?.track).not.toHaveBeenCalled();
    });

    it("identifies as 'explicit_marketing_only' on load but does not track", async () => {
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: false, Advertising: true },
      });

      render(<TrackingManager />);

      await waitFor(() => {
        expect(window.analytics?.identify).toHaveBeenCalledWith(
          { consent_level: "explicit_marketing_only" },
          {},
          expect.any(Function),
        );
      });

      expect(window.analytics?.track).not.toHaveBeenCalled();
    });

    it("identifies as 'consent_removed' on load but does not track", async () => {
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: false, Advertising: false },
      });

      render(<TrackingManager />);

      await waitFor(() => {
        expect(window.analytics?.identify).toHaveBeenCalledWith(
          { consent_level: "consent_removed" },
          {},
          expect.any(Function),
        );
      });

      expect(window.analytics?.track).not.toHaveBeenCalled();
    });

    // Track only ever fires from a live consent-change (banner/Preference
    // Center action), never just from discovering consent on page load --
    // per spec, even pre-existing confirmed consent doesn't need it on the
    // first load of a session.
    describe("on a live consent-change", () => {
      function mockLiveConsentChange(initial: AnalyticsConsent) {
        let consent = initial;
        let consentChangeHandler: (() => void) | undefined;

        window.airgap = {
          ready: (callback) =>
            callback({
              getConsent: () => consent,
              addEventListener: (_event, handler) => {
                consentChangeHandler = handler;
              },
            }),
          getConsent: () => consent,
        };

        return {
          setConsent: (next: AnalyticsConsent) => {
            consent = next;
          },
          fireChange: () => consentChangeHandler?.(),
        };
      }

      it("fires identify and track for explicit_both", async () => {
        const { setConsent, fireChange } = mockLiveConsentChange({
          purposes: {},
        });

        render(<TrackingManager />);

        await waitFor(() => {
          expect(window.analytics?.identify).toHaveBeenCalledWith(
            { consent_level: "implicit" },
            {},
            expect.any(Function),
          );
        });

        expect(window.analytics?.track).not.toHaveBeenCalled();

        setConsent({
          confirmed: true,
          purposes: { Analytics: true, Advertising: true },
        });
        fireChange();

        await waitFor(() => {
          expect(window.analytics?.identify).toHaveBeenCalledWith(
            { consent_level: "explicit_both" },
            {},
            expect.any(Function),
          );
        });

        expect(window.analytics?.track).toHaveBeenCalledWith(
          "preferences_updated",
        );
      });

      it("fires identify and track for explicit_analytics_only", async () => {
        const { setConsent, fireChange } = mockLiveConsentChange({
          purposes: {},
        });

        render(<TrackingManager />);

        await waitFor(() => {
          expect(window.analytics?.identify).toHaveBeenCalled();
        });

        setConsent({
          confirmed: true,
          purposes: { Analytics: true, Advertising: false },
        });
        fireChange();

        await waitFor(() => {
          expect(window.analytics?.identify).toHaveBeenCalledWith(
            { consent_level: "explicit_analytics_only" },
            {},
            expect.any(Function),
          );
        });

        expect(window.analytics?.track).toHaveBeenCalledWith(
          "preferences_updated",
        );
      });

      it("fires identify and track for explicit_marketing_only", async () => {
        const { setConsent, fireChange } = mockLiveConsentChange({
          purposes: {},
        });

        render(<TrackingManager />);

        await waitFor(() => {
          expect(window.analytics?.identify).toHaveBeenCalled();
        });

        setConsent({
          confirmed: true,
          purposes: { Analytics: false, Advertising: true },
        });
        fireChange();

        await waitFor(() => {
          expect(window.analytics?.identify).toHaveBeenCalledWith(
            { consent_level: "explicit_marketing_only" },
            {},
            expect.any(Function),
          );
        });

        expect(window.analytics?.track).toHaveBeenCalledWith(
          "preferences_updated",
        );
      });

      it("fires identify and track for consent_removed", async () => {
        const { setConsent, fireChange } = mockLiveConsentChange({
          confirmed: true,
          purposes: { Analytics: true, Advertising: true },
        });

        render(<TrackingManager />);

        await waitFor(() => {
          expect(window.analytics?.identify).toHaveBeenCalled();
        });

        setConsent({
          confirmed: true,
          purposes: { Analytics: false, Advertising: false },
        });
        fireChange();

        await waitFor(() => {
          expect(window.analytics?.identify).toHaveBeenCalledWith(
            { consent_level: "consent_removed" },
            {},
            expect.any(Function),
          );
        });

        expect(window.analytics?.track).toHaveBeenCalledWith(
          "preferences_updated",
        );
      });

      it("fires identify before track", async () => {
        const { setConsent, fireChange } = mockLiveConsentChange({
          purposes: {},
        });

        render(<TrackingManager />);

        await waitFor(() => {
          expect(window.analytics?.identify).toHaveBeenCalled();
        });

        setConsent({
          confirmed: true,
          purposes: { Analytics: true, Advertising: true },
        });
        fireChange();

        await waitFor(() => {
          expect(window.analytics?.track).toHaveBeenCalled();
        });

        const identifyOrders = (
          window.analytics?.identify as ReturnType<typeof vi.fn>
        ).mock.invocationCallOrder;
        const trackOrder = (window.analytics?.track as ReturnType<typeof vi.fn>)
          .mock.invocationCallOrder[0];

        expect(identifyOrders[identifyOrders.length - 1]).toBeLessThan(
          trackOrder,
        );
      });
    });

    it("does not double-register the consent-change listener when the ready callback fires more than once", async () => {
      const { addEventListener, ready, airgapInstance } = mockAirgap({
        confirmed: true,
        purposes: { Analytics: true, Advertising: true },
      });

      render(<TrackingManager />);

      await waitFor(() => {
        expect(window.analytics?.identify).toHaveBeenCalledTimes(1);
      });

      // Simulates React Strict Mode's dev-only double-invoke (or Transcend
      // calling `ready` more than once) re-firing the same callback against
      // the same airgap instance.
      const readyCallback = ready.mock.calls[0][0];
      readyCallback(airgapInstance);

      expect(addEventListener).toHaveBeenCalledTimes(1);
      expect(window.analytics?.identify).toHaveBeenCalledTimes(1);
    });
  });

  it("fails closed when consent is missing or unconfirmed", async () => {
    mockAirgap({
      purposes: {},
    });

    render(<TrackingManager />);

    await waitFor(() => {
      expect(screen.getByTestId("segment-loader").textContent).toBe("false");

      expect(screen.getByTestId("gtm-loader").textContent).toBe("false");
    });
  });
});
