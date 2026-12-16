// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { isPurposeGranted, type AirgapConsent } from "../consent/consent";
import type { AirgapInstance } from "../consent/airgap";
import { TrackingManager } from "../tracking/tracking-manager";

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

// A stand-in for any provider: it only sees resolved consent.
function Probe({ purposes }: { purposes: string[] }) {
  return (
    <TrackingManager>
      {(consent) => (
        <>
          {purposes.map((purpose) => (
            <div key={purpose} data-testid={purpose}>
              {String(isPurposeGranted(consent, purpose))}
            </div>
          ))}
        </>
      )}
    </TrackingManager>
  );
}

function granted(purpose: string) {
  return screen.getByTestId(purpose).textContent;
}

beforeEach(() => {
  delete window.airgap;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("TrackingManager", () => {
  it("denies every purpose until Airgap reports consent", () => {
    mockAirgap({ confirmed: true, purposes: { Analytics: true } });

    render(<Probe purposes={["Analytics"]} />);

    // Initial consent is delivered in a microtask.
    expect(granted("Analytics")).toBe("false");
  });

  it("exposes each purpose Airgap reports", async () => {
    mockAirgap({
      confirmed: true,
      purposes: { Analytics: true, Advertising: false, Functional: true },
    });

    render(<Probe purposes={["Analytics", "Advertising", "Functional"]} />);
    await settle();

    expect(granted("Analytics")).toBe("true");
    expect(granted("Advertising")).toBe("false");
    expect(granted("Functional")).toBe("true");
  });

  it("supports arbitrary purposes without core changes", async () => {
    mockAirgap({ confirmed: true, purposes: { measurement: true } });

    render(<Probe purposes={["measurement", "promotion"]} />);
    await settle();

    expect(granted("measurement")).toBe("true");
    expect(granted("promotion")).toBe("false");
  });

  it("fails closed for only the purpose that is missing", async () => {
    mockAirgap({ confirmed: true, purposes: { Analytics: true } });

    render(<Probe purposes={["Analytics", "Advertising"]} />);
    await settle();

    expect(granted("Analytics")).toBe("true");
    expect(granted("Advertising")).toBe("false");
  });

  it("denies everything when consent purposes are empty", async () => {
    mockAirgap({ purposes: {} });

    render(<Probe purposes={["Analytics", "Advertising"]} />);
    await settle();

    expect(granted("Analytics")).toBe("false");
    expect(granted("Advertising")).toBe("false");
  });

  it("denies Auto by default and grants it only by explicit policy", async () => {
    mockAirgap({
      confirmed: true,
      purposes: { Analytics: "Auto", Advertising: "Auto" },
    });

    const denied = render(<Probe purposes={["Analytics"]} />);
    await settle();
    expect(granted("Analytics")).toBe("false");
    denied.unmount();

    render(
      <TrackingManager autoConsentPolicy="grant">
        {(consent) => (
          <div data-testid="Analytics">
            {String(isPurposeGranted(consent, "Analytics"))}
          </div>
        )}
      </TrackingManager>,
    );
    await settle();
    expect(granted("Analytics")).toBe("true");
  });

  it("exposes the original Airgap consent alongside the resolved state", async () => {
    const airgapConsent: AirgapConsent = {
      confirmed: false,
      purposes: { Analytics: "Auto" },
    };
    mockAirgap(airgapConsent);
    let seen: unknown;

    render(
      <TrackingManager>
        {(consent) => {
          seen = consent.raw;
          return null;
        }}
      </TrackingManager>,
    );
    await settle();

    expect(seen).toBe(airgapConsent);
  });

  it("registers a consent-change listener and updates on live changes", async () => {
    const airgap = mockAirgap({
      confirmed: true,
      purposes: { Analytics: true, Advertising: true },
    });

    render(<Probe purposes={["Analytics", "Advertising"]} />);
    await settle();

    expect(airgap.addEventListener).toHaveBeenCalledWith(
      "consent-change",
      expect.any(Function),
    );
    expect(granted("Analytics")).toBe("true");

    act(() =>
      airgap.change({
        confirmed: true,
        purposes: { Analytics: false, Advertising: true },
      }),
    );

    expect(granted("Analytics")).toBe("false");
    expect(granted("Advertising")).toBe("true");

    act(() =>
      airgap.change({
        confirmed: true,
        purposes: { Analytics: true, Advertising: true },
      }),
    );

    expect(granted("Analytics")).toBe("true");
  });

  it("does not double-register the listener when ready fires its callback more than once", async () => {
    const airgap = mockAirgap({ confirmed: true, purposes: { Analytics: true } });

    render(<Probe purposes={["Analytics"]} />);
    await settle();

    airgap.ready.mock.calls[0][0](airgap.airgapInstance);

    expect(airgap.addEventListener).toHaveBeenCalledTimes(1);
  });

  it("removes its subscription on unmount and does not duplicate it on remount", async () => {
    const airgap = mockAirgap({ confirmed: true, purposes: { Analytics: true } });

    const first = render(<Probe purposes={["Analytics"]} />);
    await settle();
    expect(airgap.listeners.size).toBe(1);

    first.unmount();
    expect(airgap.listeners.size).toBe(0);

    render(<Probe purposes={["Analytics"]} />);
    await settle();
    expect(airgap.listeners.size).toBe(1);
    expect(granted("Analytics")).toBe("true");
  });

  describe("when Airgap is unavailable", () => {
    it("keeps every purpose denied and warns", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      render(<Probe purposes={["Analytics", "Advertising"]} />);

      expect(granted("Analytics")).toBe("false");
      expect(granted("Advertising")).toBe("false");
      expect(warnSpy).toHaveBeenCalledWith(
        "[Consent template] Airgap is unavailable; application-gated providers remain disabled.",
      );
    });
  });

  describe("requiredPurposes", () => {
    it("logs purposes Airgap did not report and keeps them denied", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      mockAirgap({ confirmed: true, purposes: { Analytics: true } });

      render(
        <TrackingManager requiredPurposes={["Analytics", "Advertising"]}>
          {(consent) => (
            <div data-testid="Advertising">
              {String(isPurposeGranted(consent, "Advertising"))}
            </div>
          )}
        </TrackingManager>,
      );
      await settle();

      expect(errorSpy).toHaveBeenCalledWith(
        '[Consent template] Airgap purpose "Advertising" was not reported.',
      );
      expect(errorSpy).not.toHaveBeenCalledWith(
        '[Consent template] Airgap purpose "Analytics" was not reported.',
      );
      expect(granted("Advertising")).toBe("false");
    });
  });

  describe("onConsent", () => {
    it("is called synchronously with isLiveChange, before React re-renders", async () => {
      const airgap = mockAirgap({ confirmed: true, purposes: { Analytics: true } });
      const order: string[] = [];
      const onConsent = vi.fn((_consent, context) => {
        order.push(`onConsent:${context.isLiveChange}`);
      });

      render(
        <TrackingManager onConsent={onConsent}>
          {(consent) => {
            order.push(`render:${isPurposeGranted(consent, "Analytics")}`);
            return null;
          }}
        </TrackingManager>,
      );
      await settle();

      expect(onConsent).toHaveBeenCalledTimes(1);
      expect(onConsent.mock.calls[0][1]).toEqual({ isLiveChange: false });
      expect(order.indexOf("onConsent:false")).toBeLessThan(
        order.indexOf("render:true"),
      );

      order.length = 0;
      // Outside act(): the callback must run before any render is scheduled.
      airgap.change({ confirmed: true, purposes: { Analytics: false } });
      expect(order).toEqual(["onConsent:true"]);
      await settle();

      expect(onConsent.mock.calls[1][1]).toEqual({ isLiveChange: true });
    });

    it("receives the resolved state", async () => {
      mockAirgap({
        confirmed: true,
        purposes: { Analytics: true, Advertising: false },
      });
      const onConsent = vi.fn();

      render(
        <TrackingManager onConsent={onConsent}>{() => null}</TrackingManager>,
      );
      await settle();

      const state = onConsent.mock.calls[0][0];
      expect(isPurposeGranted(state, "Analytics")).toBe(true);
      expect(isPurposeGranted(state, "Advertising")).toBe(false);
    });

    it("still applies consent when the hook throws", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      mockAirgap({ confirmed: true, purposes: { Analytics: true } });

      render(
        <TrackingManager
          onConsent={() => {
            throw new Error("boom");
          }}
        >
          {(consent) => (
            <div data-testid="Analytics">
              {String(isPurposeGranted(consent, "Analytics"))}
            </div>
          )}
        </TrackingManager>,
      );
      await settle();

      expect(granted("Analytics")).toBe("true");
      expect(errorSpy).toHaveBeenCalledWith(
        "[Consent template] onConsent failed.",
        expect.any(Error),
      );
    });
  });
});
