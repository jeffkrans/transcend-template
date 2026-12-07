import { PREFERENCES_UPDATED_EVENT } from "../consent/consent-reporting";

type SegmentEventObj = {
  type: string;
  event?: string;
  traits?: Record<string, unknown>;
};

export type SourceMiddlewareContext = {
  payload: { obj: SegmentEventObj };
  next: (payload: unknown) => void;
};

// The identify+track pair ReactTrackingManager sends to report the user's
// current consent_level -- including "consent_removed" -- must reach
// Segment even when consentRef.current is false; otherwise reporting that
// consent was just revoked would block its own delivery.
function isConsentReportEvent(obj: SegmentEventObj): boolean {
  if (obj.type === "identify") {
    return typeof obj.traits?.consent_level === "string";
  }

  return obj.type === "track" && obj.event === PREFERENCES_UPDATED_EVENT;
}

export function segmentConsentMiddleware(consentRef: React.RefObject<boolean>) {
  return ({ payload, next }: SourceMiddlewareContext) => {
    if (!consentRef.current && !isConsentReportEvent(payload.obj)) {
      return;
    }

    next(payload);
  };
}
