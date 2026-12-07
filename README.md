# Transcend Consent Template

This template separates consent logic from framework and provider integrations.

## Structure

- `consent/` — framework-independent consent resolution, Airgap subscription, and consent reporting
- `tracking/` — React and provider integration adapters
- `layout.tsx` — Next.js example for loading Airgap and bootstrapping Google Consent Mode

## Required environment variables

- `NEXT_PUBLIC_TRANSCEND_AIRGAP_URL` — public URL for the Transcend `airgap.js` script
- `GTM_ID` — Google Tag Manager container ID
- `GTM_PREVIEW_ID` — optional GTM preview ID
- `GTM_AUTH_TOKEN` — optional GTM preview auth token
- `SEGMENT_WRITE_KEY` — Segment source write key
- `NEXT_PUBLIC_SEGMENT_SIGNALS_URL` — optional, approved/pinned URL for the Segment Signals UMD plugin

GTM preview credentials must be supplied together. Production should use `GTM_ID` only.

## Setup sequence

1. Configure and verify the Transcend/airgap.js script URL.
2. Confirm the client-specific Airgap purpose names.
3. Configure purpose mapping with `consentPurposeMapping` when purpose names differ.
4. Configure provider credentials for Segment and GTM.
5. Load Google Consent Mode defaults before Airgap.
6. Load `airgap.js` synchronously in the document head.
7. Mount the framework adapter after the document and consent runtime are available.
8. Verify network activity and consent-change behavior.

## Consent behavior

The default template normalizes purpose values as follows:

- Analytics and advertising are granted for explicit `true` or Transcend `"Auto"` values.
- Explicit `false` denies the corresponding purpose.
- Missing purpose values and unavailable consent deny tracking.
- `"Auto"` remains an implicit consent level for reporting, distinct from explicit consent.

This default may not be appropriate in every jurisdiction or for every client configuration.

## Testing

Run the project test suite in the full application workspace. Minimum coverage:

- Initial Airgap consent
- Live consent changes
- Duplicate listener protection
- Analytics and advertising opt-out combinations
- Explicit, implicit, `"Auto"`, and missing consent
- Consent reporting identify traits
- `preferences_updated` reporting only for confirmed live changes
- Provider registry mappings
- GTM script and data-layer behavior
- Segment initialization, middleware, and external instances

## Browser rollout checklist

- Confirm `airgap.js` loads and `window.airgap.ready()` resolves.
- Confirm purpose names match the Transcend configuration.
- Verify granted and denied Google Consent Mode commands.
- Verify Segment does not receive ordinary events after analytics opt-out.
- Verify consent reports still reach Segment after opt-out.
- Verify GTM and provider scripts do not initialize before consent is resolved.
- Verify live consent changes stop and resume providers correctly.
- Verify scripts initialize once under React Strict Mode.
- Inspect network requests in production-like environments.

## Startup validation

- Purpose mappings must contain distinct, non-empty analytics and advertising names.
- Missing required purpose values fail closed and report implicit consent.
- GTM IDs must use the `GTM-XXXXXX` format.
- GTM preview ID and auth token must be supplied together.
