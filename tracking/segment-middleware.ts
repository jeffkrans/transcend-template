export type SegmentEventObj = {
  type: string;
  event?: string;
  traits?: Record<string, unknown>;
  properties?: Record<string, unknown>;
};

export type SourceMiddlewareContext = {
  payload: { obj: SegmentEventObj };
  next: (payload: unknown) => void;
};

// Blocks every event while consent is denied. `allowEvent` is an optional
// exception policy: it is consulted only while consent is denied, and an event
// is delivered only if it returns true. There is no exception by default.
//
// An exception here only stops this middleware from blocking the event. It does
// not make Airgap or downstream destinations permit the transmission; verify
// those independently.
export function segmentConsentMiddleware(
  consentRef: { current: boolean },
  allowEvent?: (obj: SegmentEventObj) => boolean,
) {
  return ({ payload, next }: SourceMiddlewareContext) => {
    if (!consentRef.current && !allowEvent?.(payload.obj)) {
      return;
    }

    next(payload);
  };
}
