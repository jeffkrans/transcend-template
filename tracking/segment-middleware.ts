import { PREFERENCES_UPDATED_EVENT } from "../optional/consent-reporting";

type SegmentEventObj = {
  type: string;
  event?: string;
  traits?: Record<string, unknown>;
  properties?: Record<string, unknown>;
};

export type SourceMiddlewareContext = {
  payload: { obj: SegmentEventObj };
  next: (payload: unknown) => void;
};

// The optional identify+track pair TrackingManager sends to report the user's
// current consent_level -- including "consent_removed" -- must reach
// Segment even when consentRef.current is false; otherwise reporting that
// consent was just revoked would block its own delivery.
function isConsentReportEvent(obj: SegmentEventObj): boolean {
  if (obj.type === "identify") {
    const keys = Object.keys(obj.traits ?? {});
    const consentLevel = obj.traits?.consent_level;
    const allowedConsentLevels = new Set([
      "implicit",
      "explicit_both",
      "explicit_analytics_only",
      "explicit_marketing_only",
      "consent_removed",
    ]);

    return (
      keys.length === 1 &&
      keys[0] === "consent_level" &&
      typeof consentLevel === "string" &&
      allowedConsentLevels.has(consentLevel)
    );
  }

  return (
    obj.type === "track" &&
    obj.event === PREFERENCES_UPDATED_EVENT &&
    Object.keys(obj.properties ?? {}).length === 0
  );
}

export function segmentConsentMiddleware(
  consentRef: { current: boolean },
  allowConsentReporting = false,
) {
  return ({ payload, next }: SourceMiddlewareContext) => {
    if (
      !consentRef.current &&
      (!allowConsentReporting || !isConsentReportEvent(payload.obj))
    ) {
      return;
    }

    next(payload);
  };
}
