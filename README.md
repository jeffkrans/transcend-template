# Transcend Consent Template

A lightweight, client-agnostic and provider-agnostic starting point for integrating Transcend consent management. It complements Airgap; it is not a consent framework of its own.

**Version:** 2.0.0-rc.0 (breaking changes from 1.0.0-rc.0; see [Migrating from 1.0.0-rc.0](#migrating-from-100-rc0)).

## Design principles

- **Native-first.** Airgap's native enforcement is the default. Add application-level orchestration only when a documented requirement justifies it.
- **TrackingManager is optional.** Airgap installed synchronously with native enforcement generally does not need it.
- **Native Google Consent Mode preferred.** The manual path is retained for deployments with a requirement native integration does not satisfy.
- **Client-agnostic, provider-agnostic, purpose-agnostic.** The core hardcodes no client, provider or purpose names.
- **Fail-closed.** Application-gated providers stay disabled when required consent cannot be resolved.
- **Lightweight.** No provider registry, no barrel file, no dependencies beyond React.

## Two implementation patterns

| | Native-first (start here) | Enhanced |
|---|---|---|
| Airgap | Installed synchronously | Installed synchronously |
| Consent enforcement | Airgap and native integrations | Airgap, plus application-level gating |
| Providers | Standard installation | Consent-aware loaders |
| TrackingManager | Not used | Optional |
| Example | [examples/nextjs-layout.tsx](examples/nextjs-layout.tsx) | [examples/global-x-enhanced.tsx](examples/global-x-enhanced.tsx) |

**Asynchronous Airgap installation is not fully supported by the enhanced pattern.** The enhanced components (`TrackingManager`, `SegmentLoader`) subscribe to Airgap once, when they mount. If Airgap is not available at that moment they stay disabled and do not recover automatically when Airgap becomes available later. Install Airgap synchronously so it is available before they mount. See [Known issues](#known-issues).

Use the enhanced pattern only when you need something native enforcement does not provide:

| Requirement | TrackingManager / loaders |
|---|---|
| Standard synchronous Airgap installation | Generally unnecessary |
| Native Airgap enforcement | Generally unnecessary |
| Native Google Consent Mode | Generally unnecessary |
| Consent-aware SDK initialization | Useful |
| Coordination of asynchronously loaded trackers (with Airgap installed synchronously) | Useful |
| Application-specific runtime consent handling | Useful |
| Custom consent reporting | Useful |
| Provider-specific middleware coordination | Useful |

The Global X implementation follows the enhanced pattern. [examples/global-x-enhanced.tsx](examples/global-x-enhanced.tsx) reproduces its configuration and [tests/global-x-enhanced.test.tsx](tests/global-x-enhanced.test.tsx) is its regression reference.

## Structure

- `consent/consent.ts`: framework-independent purpose resolution (`resolveTrackingConsent`, `isPurposeGranted`)
- `consent/airgap.ts`: Airgap subscription and listener lifecycle
- `consent/google-consent-mode.ts`: optional Google Consent Mode defaults and manual updates
- `tracking/tracking-manager.tsx`: optional, provider-agnostic consent state (render prop)
- `tracking/gtm-loader.tsx`: optional GTM loader
- `tracking/segment-loader.tsx`: optional Segment loader (subscribes to Airgap itself)
- `tracking/segment-middleware.ts`: Segment consent-gating middleware
- `optional/segment-signals.ts`: optional Segment Signals
- `optional/consent-reporting.ts`: optional custom consent reporting
- `examples/`: native-first layout and the Global X enhanced configuration
- `tests/`: unit tests

Keep these boundaries, but keep the implementation direct: add abstractions only when they remove real duplication or support a concrete second integration.

## Environment variables

- `NEXT_PUBLIC_TRANSCEND_AIRGAP_URL`: public Transcend `airgap.js` URL
- `NEXT_PUBLIC_GOOGLE_CONSENT_MODE_DEFAULTS`: set to `true` only if the application should emit Google Consent Mode defaults (see [Google Consent Mode](#google-consent-mode))
- `GTM_ID`: Google Tag Manager container ID; only when using GTM
- `GTM_PREVIEW_ID` and `GTM_AUTH_TOKEN`: optional GTM preview credentials; set together, only for preview/debug
- `SEGMENT_WRITE_KEY`: Segment source write key; only when using Segment
- `NEXT_PUBLIC_SEGMENT_SIGNALS_URL`: optional approved/pinned URL for the Segment Signals UMD plugin

Provider variables are optional unless that provider is enabled. Copy `.env.example` as a starting point; never commit real credentials.

## Setup

### Native-first

1. Configure and verify the Transcend `airgap.js` URL.
2. Decide whether the client uses Google technologies and which Consent Mode approach is approved (see below).
3. If the application emits Google defaults, load them **before** Airgap.
4. Load `airgap.js` synchronously in the document head, before any provider script.
5. Install providers with their standard installation, after Airgap.
6. Verify network activity and consent-change behavior in a browser.

### Enhanced (additionally)

7. Confirm the client's Airgap purpose names.
8. Mount `SegmentLoader` and/or `TrackingManager` only when Airgap is already available, which means installing it synchronously (step 4). Asynchronous Airgap installation is not fully supported: components mounted before Airgap is available do not recover automatically (see [Known issues](#known-issues)).
9. Choose each provider's required purposes explicitly.

## Consent model

`resolveTrackingConsent(airgapConsent, autoConsentPolicy)` returns:

```ts
type TrackingConsentState = {
  confirmed: boolean;
  purposes: Record<string, boolean>; // every purpose Airgap reported, resolved
  raw: AirgapConsent | undefined;    // the original Airgap consent, incl. "Auto"
};
```

`isPurposeGranted(state, "Analytics")` works for any purpose name; no core change is needed for different purposes.

- Explicit `true` grants; explicit `false` denies.
- Purposes Airgap did not report are denied. Unavailable consent denies everything.
- Transcend `"Auto"` is **denied by default**. `autoConsentPolicy="grant"` is an approved, client-specific decision.

**Auto is an application policy, not Airgap's regional behavior.** The template does not reinterpret Airgap's regional consent rules. Its denied-by-default `"Auto"` handling applies only to application-gated providers, and in some regions it can be stricter than what Airgap itself enforces. Validate it against each client's Airgap configuration before relying on it.

## TrackingManager (optional)

A thin Airgap subscription that exposes resolved consent through a render prop. It knows nothing about providers.

```tsx
<TrackingManager requiredPurposes={["Advertising"]}>
  {(consent) => (
    <GtmLoader enabled={isPurposeGranted(consent, "Advertising")} gtmId={gtmId} />
  )}
</TrackingManager>
```

- Consent is denied until Airgap reports it. If Airgap is unavailable when `TrackingManager` mounts, consent stays denied and a warning is logged; there is no automatic recovery if Airgap becomes available later (see [Known issues](#known-issues)).
- `onConsent(state, { isLiveChange })` is optional and runs **synchronously** from Airgap's callback, before React re-renders. Use it for work that must not wait for rendering. A throwing hook is logged and does not prevent consent from being applied.
- `autoConsentPolicy` and `requiredPurposes` are startup configuration: the Airgap subscription is registered once on mount and uses the initial values.
- Do not put consent-critical enforcement in a render function or React effect: they run after rendering.

## Airgap subscription

`subscribeToAirgap` is independent per call: several consumers and React remounts can subscribe safely, and it never modifies the Airgap instance. Each subscription attaches once even if `ready` invokes its callback more than once. If `window.airgap` is unavailable it calls `onUnavailable` and does nothing else. It does not poll for a late Airgap and does not retry: recovery after a late Airgap is not implemented, and asynchronous Airgap installation is not fully supported (see [Known issues](#known-issues)).

## Segment

`SegmentLoader` is the standard owner of the Analytics.js **v1** integration; other Segment SDKs are not supported by this loader.

```tsx
<SegmentLoader
  writeKey={writeKey}
  requiredPurposes={["Analytics"]}   // all must be granted; required, no default
  signalsUrl={signalsUrl}            // optional
  autoConsentPolicy={policy}         // optional
  consentReporting={undefined}       // optional, see below
/>
```

- It subscribes to Airgap itself and owns its consent reference. It works with or without TrackingManager.
- The reference is updated synchronously in Airgap's callback, so withdrawing consent blocks events immediately. Segment middleware cannot be detached, so the reference outlives remounts and is reset to denied on unmount.
- The consent-gating middleware is attached to any `window.analytics` instance present on mount, even before consent, whoever created it. It does not poll for an instance that appears later; do not initialize Segment from multiple owners.
- Segment initializes in the same tick consent is granted. If consent is withdrawn while Signals or Analytics.js is loading, the load is deferred until consent returns.
- Props are startup configuration, read once on mount.

## Google Consent Mode

**Prefer Airgap's native Google Consent Mode integration.** Everything in `consent/google-consent-mode.ts` is for applications that emit defaults themselves or have a documented requirement that native integration does not satisfy.

Ownership:

| Function | Recommended owner |
|---|---|
| Initial Google consent defaults | Application initialization, per documented installation guidance (verify whether Airgap also emits its own defaults) |
| Consent purpose mapping | Native Airgap configuration where supported |
| Runtime Google consent updates | Airgap by default |
| Custom Google consent updates | Optional application integration (`updateGoogleConsentMode`) |

Do not let Airgap and application code both update the same signals. The template cannot detect this; verify in a browser by watching `dataLayer` for `consent` commands.

- `createGoogleConsentDefaultScript({ developerId?, defaults? })`: all seven signals default to `denied`; `defaults` overrides individual signals. Anything other than an explicit `"granted"` is emitted as `denied`.
- `updateGoogleConsentMode(window, state, mapping)`: the mapping is explicit and required (Google signal to Airgap purpose). Signals not listed are never updated, and a mapped purpose Airgap did not report is denied. `ANALYTICS_ADVERTISING_SIGNAL_MAPPING` reproduces the original Global X mapping.
- **`functionality_storage`, `personalization_storage` and `security_storage` stay at their default (denied) for the whole session unless you map them.** Review whether each should be mapped or defaulted differently for the client.

**Basic versus Advanced Consent Mode** is a deployment decision, made together with GTM installation, and is documented in the example rather than coded:

- Basic: Google tags do not load until consent is granted (gate `GtmLoader`).
- Advanced: Google tags load immediately with defaults denied, and Consent Mode gates them.

## GTM

`GtmLoader` initializes GTM when `enabled`. The consuming application decides the policy; the loader does not assume Advertising consent (a GTM container may hold functional, analytics and advertising tags, and gating the whole container on Advertising can block permitted functionality).

- GTM IDs must use the `GTM-XXXXXX` format; preview ID and auth token must be supplied together (and are URL-encoded).
- Duplicate initialization is prevented with a marker in the document, including across remounts.
- A script load failure is logged.
- **Disabling the loader does not unload an initialized container.** Ongoing enforcement depends on Airgap, Google Consent Mode and tag-level consent checks.

## Optional consent reporting

Disabled by default. The `consent_level` identify trait, its values (`implicit`, `explicit_both`, `explicit_analytics_only`, `explicit_marketing_only`, `consent_removed`) and the `preferences_updated` event are **custom reporting conventions**, not Transcend or Segment requirements. Confirm the reporting is approved before enabling it.

Enable it with `consentReporting={{}}` on `SegmentLoader` (or `{ purposeMapping: { analytics, advertising } }` for other purpose names; reporting classifies consent using exactly these two purposes). Invalid mappings disable reporting, not enforcement.

- Only the exact report events are exempt from blocking after analytics consent is withdrawn: an `identify` whose only trait is a known `consent_level`, and a property-less `preferences_updated` `track`. The exemption is a policy passed to `segmentConsentMiddleware(ref, allowEvent)`; by default there is none.
- A middleware exception does not make Airgap or downstream Segment destinations permit the transmission. Verify those independently.
- Reporting needs Segment initialized. If analytics consent is denied from the first page load, Segment never initializes and no report is sent. Order within a consent change is: consent reference updated, Segment initialized, `identify`, then `track` (for live, confirmed changes).

## Failure behavior to be aware of

- **Native-first fails open if `airgap.js` fails to load.** Loading Airgap synchronously does not by itself guarantee that later scripts stay blocked if the script request fails. Decide and document how each client handles this.
- **Application-gated providers fail closed.** If Airgap is unavailable when `TrackingManager` and `SegmentLoader` mount, they keep their providers disabled.
- **They do not recover on their own.** If Airgap becomes available after they mounted (for example asynchronous installation), gated providers stay disabled until the components are mounted again. This is a documented limitation, not supported behavior.

## Migrating from 1.0.0-rc.0

| 1.0.0-rc.0 | 2.0.0-rc.0 |
|---|---|
| `AnalyticsConsent` | `AirgapConsent` |
| `TrackingConsentState { consentLevel, analyticsGranted, advertisingGranted }` | `{ confirmed, purposes, raw }`; use `isPurposeGranted(state, purpose)` |
| `resolveTrackingConsent(consent, mapping, autoPolicy)` | `resolveTrackingConsent(consent, autoPolicy)` |
| `isAnalyticsConsentGranted`, `isAdvertisingConsentGranted` | `isPurposeGranted` |
| `ConsentPurposeMapping`, `getConsentLevel`, `ConsentLevel` (in `consent.ts`) | moved to `optional/consent-reporting.ts` |
| `getConsentIdentifyTraits(state)` | `getConsentIdentifyTraits(consent, mapping?)` |
| `createGoogleConsentDefaultScript(developerId)` | `createGoogleConsentDefaultScript({ developerId, defaults })` |
| `updateGoogleConsentMode(window, state)` (always called by TrackingManager) | `updateGoogleConsentMode(window, state, mapping)`, opt-in via `TrackingManager`'s `onConsent` |
| `TrackingManager` props `gtmId`, `segmentWriteKey`, `consentPurposeMapping`, `enableConsentReporting`, ... | `TrackingManager` takes a render prop, `autoConsentPolicy`, `requiredPurposes`, `onConsent`; mount loaders yourself |
| `SegmentLoader enabled consentRef allowConsentReporting` | `SegmentLoader requiredPurposes autoConsentPolicy consentReporting` (subscribes to Airgap itself) |
| `segmentConsentMiddleware(ref, allowConsentReporting)` | `segmentConsentMiddleware(ref, allowEvent?)` |
| `airgap.__consentTrackingAttached` flag | removed; subscriptions are independent |

Behavior changes to review: an invalid reporting mapping now disables reporting instead of disabling every provider; Segment now initializes directly from the Airgap callback (no `flushSync`); a failing GTM script load is logged.

## Testing

```
npm ci
npm test
npm run typecheck
```

Unit coverage maps to the validation scenarios as follows. Items marked *browser* cannot be proven by unit tests and need a Transcend Test environment.

| Scenario | Unit tests | Browser |
|---|---|---|
| Native-first installation works without TrackingManager | `segment-loader` and `global-x-enhanced` tests run without it where applicable | Required: Airgap's own enforcement |
| Airgap unavailable keeps gated tracking disabled | `airgap`, `tracking-manager`, `segment-loader`, `global-x-enhanced` | Required for fail-open native-first behavior |
| Initial consent and live changes | `airgap`, `tracking-manager`, `segment-loader`, `global-x-enhanced` | Required |
| Withdrawal stops tracking; re-grant resumes without duplicate init | `segment-loader` (synchronous block, deferred loads), `gtm-loader` | Required |
| Component remount: no duplicate scripts, subscriptions or middleware | `airgap`, `tracking-manager`, `segment-loader`, `gtm-loader`, `global-x-enhanced` | Required (including React Strict Mode) |
| Async SDK loading rechecks consent | `segment-loader` (Signals and fallback paths) | Required |
| Native Google Consent Mode: no conflicting updates | Manual path only (`google-consent-mode`) | **Required**: only a browser shows what Airgap emits |
| Reporting disabled: no report events | `segment-loader`, `global-x-enhanced` | Required |
| Reporting enabled: only authorized events permitted | `segment-middleware`, `consent-reporting`, `segment-loader` | Required against Airgap and destinations |
| Different purposes / providers need no core change | `consent`, `tracking-manager`, `segment-loader` | n/a |

## Browser rollout checklist

This is the short pre-release list. The detailed, scenario-by-scenario procedures, with prerequisites, steps, DevTools checks and pass/fail criteria, are in [Browser validation checklist](#browser-validation-checklist).

- Confirm `airgap.js` loads and `window.airgap.ready()` resolves.
- Confirm purpose names match the Transcend configuration.
- Confirm what Google Consent Mode commands Airgap emits natively, and that application code does not duplicate or conflict with them (especially for `"Auto"`).
- Verify granted and denied Google Consent Mode commands for the approved Basic or Advanced strategy.
- Verify Segment does not receive ordinary events after analytics opt-out.
- Verify consent reports remain blocked unless reporting is enabled and approved.
- Verify Segment Signals registers before Analytics.js loads, falls back if Signals fails, and that withdrawing analytics consent while Signals is loading holds Analytics.js until consent returns.
- Verify GTM and provider scripts do not initialize before consent is resolved.
- Verify already-loaded GTM tags continue to honor consent after a live change.
- Verify Segment is not initialized by multiple owners.
- Verify scripts initialize once under React Strict Mode.
- Verify behavior when `airgap.js` is blocked or fails to load.
- Inspect network requests in production-like environments.

## Client configuration responsibilities

The template does not replace these. Each is a client-specific decision that needs explicit approval; do not treat the defaults as a compliance determination.

- Airgap script placement, regional consent behavior, and network enforcement
- Transcend Data Flow and Cookie classifications
- The `"Auto"` policy for application-gated providers
- Whether custom consent reporting, and any middleware exception, is permitted
- The Google Consent Mode strategy (Basic or Advanced) and signal mappings
- GTM tag-level consent checks and Segment destination consent controls
- Test and Production configuration publishing

## Framework compatibility

A framework-independent consent core (`consent/`) with a React reference implementation. The React pieces (`tracking/`, `optional/`) are portable across React applications such as Salesforce PWA Kit, but installing Airgap synchronously and emitting Google defaults ahead of it depend on the framework's head/document control and need an adaptation per framework. This is intended portability, not a claim that non-Next.js integrations are implemented or validated here. Non-React applications can reuse `consent/` and adapt provider initialization to their own lifecycle.

## Known issues

- **"Segment snippet included twice." warning on remount.** If `SegmentLoader` remounts while Analytics.js has been started but has not finished loading (`analytics.invoked` is set, `analytics.initialize` is not), `initSegment` logs this warning and returns. This behavior is carried over unchanged from 1.0.0-rc.0. It is cosmetic: the in-flight load continues, the consent middleware is attached once, and nothing is initialized twice. The unit tests cover the warning path. Revisit only if it is observed to cause a functional problem in a browser (for example, a stalled load after a remount).

- **Asynchronous Airgap installation is not fully supported by the enhanced pattern.** `TrackingManager` and `SegmentLoader` subscribe to Airgap once, on mount, through `subscribeToAirgap`. If `window.airgap.ready` is not available at that moment, each logs `[Consent template] Airgap is unavailable; ...`, keeps its providers disabled (fail closed), and never subscribes later, because automatic recovery is not implemented. Mounting the components again after Airgap is ready would subscribe them in principle, but that path is neither implemented as a feature nor validated, and it is not a supported recovery path. How Airgap's own asynchronous installation behaves, and whether it exposes a usable `ready` before the full script loads, has not been verified; confirm against Transcend's current "Installing Airgap" documentation. The supported configuration is synchronous installation in `<head>` ahead of every provider script and ahead of the components. Behavior under asynchronous installation is recorded as scenario F3 and is deferred beyond phase 1. Any change would be a separate decision, made after browser validation shows it is needed.

## Open validation items

The 2.0.0-rc.0 version stays in place until these are complete. They require a Transcend Test environment and cannot be closed by unit tests. This README is the source of truth for their status.

**No item may be marked complete until every scenario under it has been run in a browser against an actual Transcend configuration and passed.** Unit tests, code review and documentation do not count. A scenario that cannot be run, or that fails, leaves its item "Not validated".

| # | Item | Scenarios | Status |
|---|---|---|---|
| 1 | Native Airgap enforcement | [A1 to A7](#item-1-native-airgap-enforcement) | Not validated |
| 2 | Google Consent Mode ownership and behavior | [G1 to G7](#item-2-google-consent-mode-ownership-and-behavior) | Not validated |
| 3 | Segment and GTM runtime behavior, including fail-closed behavior of application-gated providers | [S1 to S13](#item-3-segment-and-gtm-runtime-behavior) | Not validated |
| 4 | Airgap script failure strategy | [F1 to F3](#item-4-airgap-script-failure-strategy-open-decision) | **Decision needed** (client-specific) |

### Validation phases

**Phase 1 (current): Airgap installed synchronously.** Every Phase 1 scenario runs with Airgap loaded synchronously in `<head>` ahead of all provider scripts and ahead of the template components (prerequisite P4). In scope:

| Area | Scenarios |
|---|---|
| Synchronous Airgap initialization | A1, A6 |
| Native consent enforcement | A1 to A7 |
| Native Google Consent Mode ownership | G1 to G7 |
| Segment and GTM runtime behavior | S1 to S12 |
| Fail-closed behavior of application-gated providers | S13 |

**Deferred, not in Phase 1:** asynchronous Airgap installation (F3, an unsupported configuration, see [Known issues](#known-issues)) and the Airgap script failure strategy decision (item 4). F1 and F2 may be observed during Phase 1 but are not pass or fail until the client decides.

Suggested order: A1 first, because every later scenario depends on the ordering it confirms; then A2 to A4, A6, A5, A7; then G1 to G7; then S1 to S13.

**Handling findings.** Record what actually happens in the [Validation results log](#validation-results-log). Functional issues found during testing are addressed as they are found, each as its own recorded, reviewed change. No speculative changes are made ahead of evidence.

## Browser validation checklist

Scope: validation only. Running this checklist must not change template source. If a scenario fails, record the defect and bring it back as a separate decision rather than editing the template ad hoc.

Behavior of Airgap, Google Consent Mode, Segment, GTM and browser DevTools changes over time. Where this checklist names a Transcend, Google or Segment behavior, treat it as a hypothesis to confirm against that vendor's current documentation and the client's actual configuration, not as established fact. Where a scenario says "record", the observed behavior is an input to a client decision; it is not itself pass or fail.

### How to read a scenario

- **Applies to:** *Native-first* (Airgap only, no template components mounted), *Enhanced* (Airgap plus `TrackingManager` / loaders from this template), or *Both*.
- **Pass** and **Fail** are evaluated strictly. A scenario passes only if every Pass criterion holds. Any Fail condition, or any unmet Pass criterion, fails it.
- "Blocked tracker domains" means the hostnames of the client's trackers that Transcend's Data Flows are configured to block pending consent. Agree this list with the client before testing.
- Where a purpose name appears (`Analytics`, `Advertising`), substitute the client's actual Airgap purpose names.

### Common prerequisites

| ID | Prerequisite |
|---|---|
| P1 | A Transcend **Test** configuration (not Production) with the client's purposes, regimes, Data Flows and Cookie classifications published to Test. Record its version or publish date. |
| P2 | A consent UI (banner or Preference Center) that can grant all, grant individual purposes, and withdraw. |
| P3 | Two builds of a test page, loaded from the same Transcend Test bundle: a **native-first** build (follows [examples/nextjs-layout.tsx](examples/nextjs-layout.tsx); no `TrackingManager` or template loaders) and an **enhanced** build (follows [examples/global-x-enhanced.tsx](examples/global-x-enhanced.tsx) or the client's equivalent). Use a production-like build for pass/fail runs; also run any scenario marked *Strict Mode* in a development build. |
| P4 | The Airgap script loaded **synchronously** in `<head>`, ahead of every provider script, in both builds. |
| P5 | A clean browser state for each scenario: new Incognito/private window (or new profile), extensions and ad/tracker blockers disabled, and all site storage and cookies cleared. |
| P6 | Chrome (or Chromium-based) DevTools open before the page loads, with: **Network**: *Preserve log* on, *Disable cache* on, and a filter on the blocked tracker domains; **Console**: *Preserve log* on. Also test in at least Safari and Firefox where the client supports them. |
| P7 | For regional scenarios, a Transcend-supported way to exercise each configured regime. Use the method in Transcend's documentation; do not assume one. |
| P8 | Segment and GTM test workspaces/containers for the client, with the Segment debugger or source debugger and GTM Preview (Tag Assistant) available. Never test against production data. |

### DevTools reference

Console helpers (read-only unless stated; these use only the Airgap surface the template itself uses: `ready`, `getConsent`, `addEventListener`):

```js
// Current Airgap consent
airgap.ready((a) => console.log(JSON.stringify(a.getConsent(), null, 2)));

// Log every consent change
airgap.ready((a) =>
  a.addEventListener("consent-change", () =>
    console.log(new Date().toISOString(), JSON.stringify(a.getConsent())),
  ),
);

// Google consent commands recorded in dataLayer so far
dataLayer
  .map((e) => Array.prototype.slice.call(e))
  .filter((a) => a[0] === "consent");

// Segment (enhanced): send a test event, and check the loaded state
analytics.track("qa_test");
[analytics.invoked, Boolean(analytics.initialize)];
```

Use the consent UI to change consent in every scenario. Airgap also exposes programmatic consent methods; if you use them, take the method names from the current Airgap API Reference, not from memory.

**Test-only instrumentation: who issues Google consent commands.** To attribute `consent` commands to Airgap or to application code, temporarily add this as the *first* script in `<head>` of a throwaway test build. Do not commit it and do not ship it:

```html
<script>
  (function () {
    window.dataLayer = window.dataLayer || [];
    var push = window.dataLayer.push;
    window.dataLayer.push = function () {
      Array.prototype.forEach.call(arguments, function (entry) {
        var a = Array.prototype.slice.call(entry);
        if (a[0] === "consent") {
          console.log(
            "[consent]",
            Math.round(performance.now()) + "ms",
            JSON.stringify(a),
            new Error().stack.split("\n").slice(2, 6).join("\n"),
          );
        }
      });
      return push.apply(this, arguments);
    };
  })();
</script>
```

The logged stack shows which script (Airgap bundle, application bundle, GTM) issued each command. GTM may replace `dataLayer.push` after it loads, so commands issued after GTM initializes may not be logged; cross-check those with Tag Assistant's consent view (G7).

Other DevTools features used below:

- **Network**: *Waterfall* and *Initiator* for ordering and who requested what; *Request blocking* (command menu, "Show Network request blocking") to simulate a failed script; *Offline* and *Throttling* for slow or absent networks; export a HAR as evidence.
- **Application**: *Cookies* and *Local/Session storage* for storage written by trackers.
- **Console**: messages prefixed `[Consent template]` are the template's own warnings and errors.

### Recording results

Record one row per scenario run in the [Validation results log](#validation-results-log) at the end of this checklist, using the columns below. Keep the evidence (HAR, console log, screenshots) with the row.

| Scenario | Date | Tester | Browser and version | Transcend config version / regime | Template version and test-app build | Pass / Fail | Evidence | Notes |
|---|---|---|---|---|---|---|---|---|

An item moves from "Not validated" to "Validated" only when every one of its scenarios has a passing row from a run against an actual Transcend configuration. Record failures and unresolved questions here; do not edit the status column to anything other than what the evidence supports.

---

### Item 1: Native Airgap enforcement

Goal: establish that Airgap's own enforcement, installed synchronously and without any template component, meets the client's requirements. These scenarios run primarily on the **native-first** build; A7 covers the enhanced layering.

#### A1. Pre-consent blocking and installation order

- **Applies to:** Both (core run on native-first).
- **Prerequisites:** P1 to P6. Region/regime that requires prior consent for the tested trackers.
- **Steps:**
  1. Open the page in a clean state (P5) with DevTools recording from the start.
  2. Do not interact with the consent UI.
  3. Let the page finish loading and idle for at least 30 seconds.
- **Expected behavior:** The Airgap script loads and executes before any provider script. No blocked tracker is contacted. The consent UI is presented as configured.
- **DevTools validation:**
  - Network waterfall: the Airgap request starts and completes before the first provider request, and its `<script>` is synchronous (no `async` or `defer`) and earlier in the document than provider scripts (Elements panel).
  - Network filter on blocked tracker domains: no requests.
  - Application: no cookies or storage written by blocked trackers.
  - Console: `airgap.ready(...)` resolves; `getConsent()` shows the pre-consent state with `confirmed` false (or the value the regime defines).
- **Pass:** Zero requests to blocked tracker domains and no blocked-tracker cookies before consent; Airgap precedes all provider requests.
- **Fail:** Any blocked-tracker request or cookie before consent, or any provider request that precedes Airgap.

#### A2. Granting consent starts blocked trackers

- **Applies to:** Both.
- **Prerequisites:** A1 state.
- **Steps:** Grant all purposes in the consent UI. Observe for 30 seconds. Optionally reload.
- **Expected behavior:** Trackers previously blocked now load and operate for the granted purposes. A `consent-change` event fires.
- **DevTools validation:** Network shows tracker requests beginning after the grant; the consent-change logger prints once per action; `getConsent()` shows all purposes `true` and `confirmed` true.
- **Pass:** Tracker requests begin only after the grant, each tracker initializes once, and `getConsent()` matches the choice made.
- **Fail:** Trackers remain blocked after grant, start before it, or initialize more than once.

#### A3. Per-purpose consent

- **Applies to:** Both.
- **Prerequisites:** P2 supports granting purposes individually; Data Flows classified by purpose.
- **Steps:** From a clean state, grant only `Analytics`. Repeat granting only `Advertising`, then only each other configured purpose.
- **Expected behavior:** Only trackers classified under a granted purpose run.
- **DevTools validation:** Network requests per tracker domain vs. purpose classification; `getConsent().purposes` shows exactly the chosen purposes `true`.
- **Pass:** For every purpose combination tested, trackers for denied purposes make no requests and trackers for granted purposes do.
- **Fail:** A tracker for a denied purpose is contacted, or a tracker for a granted purpose is blocked.

#### A4. Withdrawal

- **Applies to:** Both.
- **Prerequisites:** Consent granted (A2).
- **Steps:** Withdraw consent (all, then separately a single purpose) in the consent UI without reloading. Interact with the page (navigate, click) for 60 seconds.
- **Expected behavior:** Enforcement follows the Transcend configuration. No new tracking traffic is sent for withdrawn purposes.
- **DevTools validation:** After the withdrawal timestamp, Network shows no new requests (including beacons and pixels) to tracker domains of the withdrawn purposes; `getConsent()` reflects the change; Application shows which cookies and storage were removed or retained. **Record** what Airgap removes and what remains, and whether already-loaded SDKs stay resident in memory.
- **Pass:** No new request to a withdrawn purpose's tracker domains after withdrawal, until consent is granted again; observed cookie and storage behavior is recorded and accepted by the client.
- **Fail:** Any new tracker request for a withdrawn purpose.

#### A5. Regional behavior and `"Auto"`

- **Applies to:** Both.
- **Prerequisites:** P7, and regimes configured with at least one that resolves purposes to `"Auto"` (for example an opt-out regime) if the client has one.
- **Steps:** For each configured regime, load the page in a clean state without interacting, then record behavior; then grant, deny and withdraw. Record `getConsent().purposes` values (in particular any `"Auto"`) at each step.
- **Expected behavior:** Airgap applies the regime's policy. This scenario *records* it.
- **DevTools validation:** For each regime: purposes returned by `getConsent()`, and which tracker domains are contacted pre-interaction.
- **Pass:** Behavior in every regime matches the client's documented consent requirements, **and** a table is recorded that compares, per regime, Airgap's effective behavior with the template's application-gated behavior (denies `"Auto"` unless `autoConsentPolicy="grant"`). Any divergence has an explicit, approved client decision.
- **Fail:** A regime's behavior contradicts the client's requirements, or a divergence between native and application-gated behavior is found with no approved decision.

#### A6. Persistence across reloads and navigation

- **Applies to:** Both.
- **Prerequisites:** A2 completed.
- **Steps:** Reload the page; navigate to another page on the site; open a new tab on the site; return after closing and reopening the browser (same profile).
- **Expected behavior:** Stored consent is honored. There is no window in which trackers act before the stored consent is applied.
- **DevTools validation:** Waterfall at each load: for a returning visitor who granted only `Analytics`, no `Advertising` tracker request appears at any point; `getConsent()` returns the stored choices immediately after `ready`.
- **Pass:** Stored consent is applied on every load with no tracker for a denied purpose contacted, including during page load.
- **Fail:** Any momentary request for a denied purpose, or stored consent not restored.

#### A7. Layering in the enhanced pattern

- **Applies to:** Enhanced.
- **Prerequisites:** The enhanced build; A1 to A4 passed on native-first.
- **Steps:** Repeat A1, A2 and A4 on the enhanced build for the providers loaded by the template loaders.
- **Expected behavior:** Template gating and Airgap enforcement agree: a provider is blocked pre-consent and starts once after consent, with no double initialization and no provider left blocked after grant.
- **DevTools validation:** Network (one script request per provider), Console (no unexpected `[Consent template]` errors), consent-change logger.
- **Pass:** Same outcomes as A1, A2 and A4, plus each loader-managed provider initializes exactly once.
- **Fail:** Any divergence from native-first behavior, a provider that never starts after grant, or duplicate initialization.

---

### Item 2: Google Consent Mode ownership and behavior

Goal: establish which commands Airgap emits natively, whether the template's manual path is needed, and the client's approved Basic or Advanced strategy. Keep the manual path until this item concludes it is unnecessary.

Reference: the template's manual mapping (`ANALYTICS_ADVERTISING_SIGNAL_MAPPING`) maps `analytics_storage` to Analytics and `ad_storage`, `ad_user_data`, `ad_personalization` to Advertising; the other three signals are only changed if you map them. All seven default to `denied` in the template's default script.

#### G1. Native command inventory (no application code)

- **Applies to:** Native-first.
- **Prerequisites:** P1 with Airgap's native Google Consent Mode integration enabled as the client intends (record exactly how it is configured); the application default script **disabled** (`NEXT_PUBLIC_GOOGLE_CONSENT_MODE_DEFAULTS` unset); the test-only instrumentation from the DevTools reference; GTM or gtag installed per the client's approach.
- **Steps:** Clean state; load the page and do not interact; then grant all; withdraw; grant only `Analytics`; grant only `Advertising`.
- **Expected behavior:** Record whether Airgap emits `consent default` itself, when, with which values, and which `consent update` commands follow each action.
- **DevTools validation:** Instrumentation log with timestamps, values and stack (the issuing script should be the Airgap bundle); `dataLayer` filter helper.
- **Pass:** A complete table of every `consent` command (command, signals, values, timestamp, issuing script) is recorded for each step, and it is consistent with the client's consent choices.
- **Fail:** Missing or contradictory commands, a signal that does not follow its purpose, or inability to attribute commands to a source.

#### G2. Application default script present: duplicate or conflict check

- **Applies to:** Both.
- **Prerequisites:** G1 recorded. Application default script **enabled** (`NEXT_PUBLIC_GOOGLE_CONSENT_MODE_DEFAULTS=true`), loaded before Airgap, as in [examples/nextjs-layout.tsx](examples/nextjs-layout.tsx).
- **Steps:** Repeat G1's steps with the default script on.
- **Expected behavior:** Determine whether Airgap also emits defaults, and whether the two sets conflict or duplicate.
- **DevTools validation:** Instrumentation log; compare with G1.
- **Pass:** One of: (a) Airgap emits no defaults and the application's script is the sole source of defaults, in the right order; or (b) Airgap emits equivalent defaults and the application's script is documented as redundant and **removed** from the client's build. In both cases no conflicting `default` values and no `default` after an `update` for the same signal.
- **Fail:** Duplicate or conflicting defaults, a `default` issued after an `update`, or an undecided keep/remove outcome. Record the decision in this README.

#### G3. Signal values per consent state

- **Applies to:** Both.
- **Prerequisites:** G1 or G2 configuration chosen.
- **Steps:** For each consent state (none, all granted, all withdrawn, only `Analytics`, only `Advertising`, and each other configured purpose), read the resulting state of all seven signals.
- **Expected behavior:** Each signal's state is consistent with the client's approved mapping of purpose to signal.
- **DevTools validation:** Last `consent` command per signal in the log; Tag Assistant consent view (G7).
- **Pass:** Every signal matches the approved mapping in every state, including the three signals the manual path does not update by default (`functionality_storage`, `personalization_storage`, `security_storage`): their observed state and its owner are recorded, and any signal stuck at `denied` that should follow a purpose is addressed by a recorded decision.
- **Fail:** Any signal contradicts the approved mapping, or a signal's owner is unknown.

#### G4. Basic versus Advanced Consent Mode

- **Applies to:** Both.
- **Prerequisites:** The client's approved strategy (record it). The GTM installation matches it.
- **Steps:** Clean state; load without interacting; then grant; then withdraw.
- **Expected behavior:** *Basic*: no Google tag loads before consent. *Advanced*: Google tags load immediately with defaults denied, and Consent Mode gates their behavior.
- **DevTools validation:** Network: presence/absence of `googletagmanager.com/gtm.js` and of Google collection requests before consent; for Advanced, inspect the Google consent-state parameters on Google requests (the `gcs`/`gcd` parameters are commonly used for this; confirm current names in Google's documentation) and verify the state is denied pre-consent; Tag Assistant.
- **Pass:** Pre-consent network behavior matches the approved strategy exactly, and post-grant and post-withdrawal behavior follows consent.
- **Fail:** Any Google tag request pre-consent under Basic, any Google request under Advanced that carries a granted state pre-consent, or a strategy that was never explicitly approved.

#### G5. Timing for returning visitors

- **Applies to:** Both.
- **Prerequisites:** Stored consent from a prior session (A6).
- **Steps:** Reload as a returning visitor who granted only `Analytics`; observe command order and tag firing at load.
- **Expected behavior:** Google tags do not act on a stale default when stored consent exists, or the client accepts and documents any brief denied-then-granted sequence. The template does not set `wait_for_update`.
- **DevTools validation:** Instrumentation timestamps relative to the first GTM tag firing (Tag Assistant timeline) and to Google requests.
- **Pass:** Order of `default`, `update` and first tag firing is recorded, and tags either fire with the correct stored state or the denied-then-update behavior is explicitly accepted by the client.
- **Fail:** A tag for a denied purpose fires with a granted state, or a tag for a granted purpose is permanently suppressed because of ordering.

#### G6. Manual update path versus native

- **Applies to:** Enhanced.
- **Prerequisites:** The enhanced build with `onConsent` wired to `updateGoogleConsentMode` (as in [examples/global-x-enhanced.tsx](examples/global-x-enhanced.tsx)).
- **Steps:** Run G3's states twice: (1) Airgap native Google Consent Mode **off**, manual path on; (2) both **on**. Include a state with `"Auto"` if the client has one (A5).
- **Expected behavior:** (1) Manual updates alone produce the approved signal states. (2) Reveals any duplication, conflict or divergence (for example `"Auto"`, which the manual path denies by default).
- **DevTools validation:** Instrumentation log per run; compare final signal states and the count of `update` commands per action.
- **Pass:** Run (1) matches the approved states; for run (2) either the manual path is shown unnecessary and the decision to remove it is recorded, or it is shown necessary with the reason recorded; in no recommended configuration do two sources update the same signal.
- **Fail:** Two sources updating the same signal in the configuration the client intends to ship, or an unexplained divergence.

#### G7. Cross-check of consent state

- **Applies to:** Both.
- **Prerequisites:** GTM loaded in Preview; Tag Assistant connected.
- **Steps:** At each state in G3, compare the `dataLayer` commands, the Tag Assistant consent view, and (optionally) Google's in-page consent state.
- **Expected behavior:** All sources agree.
- **DevTools validation:** Tag Assistant consent tab; `dataLayer` helper; optionally inspect `google_tag_data.ics` in the Console (an internal structure; confirm in Google's documentation before relying on it).
- **Pass:** All sources agree at every state tested.
- **Fail:** Any disagreement; record which source is authoritative and why.

---

### Item 3: Segment and GTM runtime behavior

Goal: establish runtime behavior of the template's loaders in a real browser. S1 to S9, S12 and S13 apply to the **enhanced** build; S10 and S11 apply to both patterns. In the native-first pattern, Segment installed with its standard snippet is covered by A1 to A4.

Hostnames below (`cdn.segment.com` for Analytics.js, `googletagmanager.com` for GTM) come from the template code; confirm Segment's tracking-API hostnames for the client's workspace region, which can differ by region.

#### S1. Segment is not started before consent

- **Applies to:** Enhanced.
- **Prerequisites:** P1 to P6, P8; `SegmentLoader` mounted with `requiredPurposes=["Analytics"]` (or the client's purposes).
- **Steps:** Clean state; load; do not interact; idle for 30 seconds. Repeat with Analytics denied explicitly.
- **Expected behavior:** Segment is not loaded.
- **DevTools validation:** No request to `cdn.segment.com` or Segment's tracking API; Console `analytics` is undefined (or, if another script created it, no events are sent).
- **Pass:** No Segment requests, no `analytics.invoked`.
- **Fail:** Any Segment request or initialization before consent.

#### S2. Initialization on grant

- **Applies to:** Enhanced.
- **Steps:** Grant the required purposes. Observe.
- **Expected behavior:** Segment initializes exactly once, in the same tick as the grant; the consent middleware is attached before any event.
- **DevTools validation:** Network: one `analytics.min.js` request; Console: `analytics.invoked` true, `analytics.initialize` true after load; one `page` call in Segment's debugger; with Signals off, `signalsPluginReady` undefined.
- **Pass:** Single load, single initial page call, events appear in the Segment debugger.
- **Fail:** Zero or multiple loads, or a missing initial page call.

#### S3. Synchronous withdrawal

- **Applies to:** Enhanced.
- **Prerequisites:** S2 state.
- **Steps:** (1) Withdraw Analytics in the consent UI, then immediately run `analytics.track("qa_test")` in the Console. (2) Trigger user actions that normally send events. (3) Repeat while an event is being sent during the withdrawal.
- **Expected behavior:** The event is blocked at the source middleware immediately, without waiting for any React re-render.
- **DevTools validation:** No outbound Segment tracking request carrying `qa_test` after the withdrawal timestamp; Segment debugger does not show it; consent-change logger shows the change first.
- **Pass:** No Segment event leaves the browser after withdrawal.
- **Fail:** Any event delivered after withdrawal.
- **Note:** a source-middleware block does not prove downstream destinations received nothing before withdrawal; destination-level controls are validated separately (see S8 and the client responsibilities).

#### S4. Re-grant resumes without duplicate initialization

- **Applies to:** Enhanced.
- **Steps:** After S3, grant Analytics again; send events; withdraw and re-grant several times.
- **Expected behavior:** Events resume. No second `analytics.js` load, no duplicate middleware, no duplicated events.
- **DevTools validation:** Network (script requested once); Segment debugger shows each action's event once; Console warnings reviewed.
- **Pass:** Events resume after each re-grant, each is delivered once, still a single `analytics.js` load.
- **Fail:** Duplicate events, duplicate loads, or events that do not resume.

#### S5. Remount, Strict Mode and navigation

- **Applies to:** Enhanced.
- **Prerequisites:** A development build with React Strict Mode for the *Strict Mode* run; a production build with client-side navigation for the other run.
- **Steps:** Load with consent granted; navigate between routes that mount and unmount the loaders; also run the same with consent granted mid-session.
- **Expected behavior:** No duplicate scripts, subscriptions or middleware.
- **DevTools validation:** Network (one Segment script, one GTM script); Console. A known, documented warning ("Segment snippet included twice.") may appear on a remount during an in-flight load (see Known issues).
- **Pass:** Single script per provider, events delivered once, and the load is never left stalled. The known warning is acceptable.
- **Fail:** Duplicate scripts or events, or a stalled load. A stalled load after a remount re-opens the Known issue as a functional problem.

#### S6. Segment Signals (only if the client uses Signals)

- **Applies to:** Enhanced.
- **Prerequisites:** `signalsUrl` set to the approved, pinned URL.
- **Steps:** (1) Grant and observe load order. (2) Withdraw Analytics while the Signals script is still loading (use throttling to widen the window). (3) Block the Signals script URL with Request blocking.
- **Expected behavior:** The Signals plugin registers before Analytics.js loads; withdrawal during loading holds Analytics.js until consent returns; a Signals failure is logged and Analytics.js loads without it.
- **DevTools validation:** Network order (Signals, then `analytics.min.js`); no Signals or Analytics.js collection after withdrawal; Console error `[Consent template] Failed to load Segment Signals ...` in (3).
- **Pass:** All three behaviors observed, and no Signals-originated collection before consent or after withdrawal.
- **Fail:** Analytics.js loading after withdrawal, Signals collecting without consent, or an unhandled failure.

#### S7. Consent reporting disabled (default)

- **Applies to:** Enhanced.
- **Prerequisites:** `consentReporting` not set.
- **Steps:** Grant, change purposes, withdraw.
- **Expected behavior:** No consent reporting events.
- **DevTools validation:** Network and Segment debugger: no `identify` with `consent_level` and no `preferences_updated` track at any point.
- **Pass:** None observed.
- **Fail:** Any consent report event.

#### S8. Consent reporting enabled (only if approved)

- **Applies to:** Enhanced.
- **Prerequisites:** Written client approval for custom reporting and for the post-withdrawal exception; `consentReporting={{}}` (or the client's mapping); Segment destination consent controls configured as the client intends.
- **Steps:** From a clean state grant all, then change to analytics-only, advertising-only, then withdraw all. Also load once as a returning visitor.
- **Expected behavior:** An `identify` with exactly `{ consent_level }` is sent on load and on each change; `preferences_updated` is sent after `identify` only for live, confirmed changes. After analytics is withdrawn, only these two events pass the source middleware.
- **DevTools validation:** Segment debugger and Network: event names, trait contents, order (identify before track); after withdrawal, other events blocked; check whether the Segment *destinations* and Airgap permit or block the delivery of these events.
- **Pass:** Only the expected two event shapes appear, in order, with no extra traits or properties; no other event leaves after withdrawal; the destination-level result is recorded and accepted.
- **Fail:** Any other event passes, any extra trait or property is sent, or delivery conflicts with Airgap or destination enforcement.

#### S9. Analytics denied from the first load, with reporting enabled

- **Applies to:** Enhanced.
- **Steps:** Clean state, deny Analytics from the start, with reporting enabled.
- **Expected behavior:** Segment never initializes, so no report is sent (documented limitation).
- **DevTools validation:** No Segment traffic.
- **Pass:** No traffic, matching the documented limitation (the client acknowledges the gap in reporting).
- **Fail:** Segment traffic despite denied consent.

#### S10. GTM: initialization and strategy

- **Applies to:** Both (native-first uses the client's standard installation; enhanced uses `GtmLoader`).
- **Prerequisites:** The approved Basic or Advanced strategy (G4) and, for enhanced, the client's `enabled` policy.
- **Steps:** Clean state; load without interacting; grant; reload; remount routes.
- **Expected behavior:** GTM initializes per the approved strategy, once.
- **DevTools validation:** Network: one `gtm.js` request; `dataLayer` has a single `gtm.js` event; for `GtmLoader`, a script element with `data-consent-template-gtm-id`; `gtm_auth`/`gtm_preview` parameters appear only in preview runs and never in the production build.
- **Pass:** Matches the approved strategy; one container load; preview parameters absent in production.
- **Fail:** Multiple loads, early load under Basic, or preview credentials present in a production build.

#### S11. GTM: withdrawal and tag-level enforcement

- **Applies to:** Both.
- **Prerequisites:** GTM tags with consent checks configured as the client intends; Tag Assistant.
- **Steps:** With GTM loaded and consent granted, withdraw `Advertising` (and separately `Analytics`) and exercise the page.
- **Expected behavior:** The container stays loaded (it cannot be unloaded by disabling the loader), and enforcement comes from Airgap, Consent Mode and tag-level checks.
- **DevTools validation:** Tag Assistant: which tags fire or are blocked after withdrawal; Network: requests from tags for the withdrawn purpose.
- **Pass:** No tag for the withdrawn purpose sends data after withdrawal.
- **Fail:** Any such request. The fix belongs in Airgap or GTM tag configuration, not in the template; record it as a client configuration defect.

#### S12. GTM load failure

- **Applies to:** Enhanced.
- **Steps:** Block `googletagmanager.com/gtm.js` with Request blocking, then grant consent.
- **Expected behavior:** The failure is logged and the page keeps working.
- **DevTools validation:** Console: `[Consent template] Failed to load GTM container ...`; no uncaught exception.
- **Pass:** The error is logged and the page remains functional.
- **Fail:** An uncaught exception or a broken page.

#### S13. Application-gated providers fail closed when Airgap is unavailable

- **Applies to:** Enhanced.
- **Prerequisites:** The enhanced build with `SegmentLoader` and `TrackingManager` gating `GtmLoader`; Airgap loaded as in P4; no template changes. If the application default script is enabled, the test-only instrumentation from the DevTools reference.
- **Steps:**
  1. In Request blocking, block the Airgap script URL.
  2. Load the page in a clean state, do not interact, and idle for 30 seconds.
  3. Remove the block, reload in a clean state, and confirm the page behaves normally for each consent state (A2, A4).
- **Expected behavior:** With Airgap unavailable, `SegmentLoader` and the `GtmLoader` managed by `TrackingManager` never start. Each logs its warning once. The template issues no Google consent update. With Airgap available again, providers follow consent as in Phase 1.
- **DevTools validation:**
  - Network: no request to `cdn.segment.com`, Segment's tracking API or `googletagmanager.com/gtm.js` from the template-managed loaders; no `data-consent-template-gtm-id` script element (Elements).
  - Console: `[Consent template] Airgap is unavailable; Segment remains disabled.` and `[Consent template] Airgap is unavailable; application-gated providers remain disabled.`, each once, and no uncaught exception. `analytics.invoked` is not set by the template.
  - `dataLayer`: no `consent update` command issued by the template (only defaults, if the application default script is on).
- **Pass:** Neither gated provider starts while Airgap is unavailable, both warnings appear, no granted Google consent update is issued, and after the block is removed the providers start normally per consent.
- **Fail:** Any gated provider starts or sends data without Airgap, a missing warning, an uncaught exception, or normal behavior not restored after unblocking.
- **Scope note:** only providers started through the template components are covered. Providers loaded any other way are outside this scenario and are what F2 observes. Airgap becoming available *after* the components mount is not tested here (see F3).

---

### Item 4: Airgap script failure strategy (open decision)

**Status: decision needed. This section does not select a policy.** The failure strategy is a client-specific risk and compliance decision for the client's consent and compliance owners. The template documents what it does and does not do; it does not make the decision.

What the template does today (verified from the code):

- `TrackingManager` and `SegmentLoader` subscribe to Airgap **once, on mount**. If `window.airgap` is not available at that moment, each logs a warning (`[Consent template] Airgap is unavailable; ...`), keeps its providers disabled, and **never subscribes later**, even if Airgap loads afterwards. Automatic recovery is not implemented, so asynchronous Airgap installation is not fully supported by the enhanced pattern (see [Known issues](#known-issues)).
- Providers installed with their standard installation (native-first) are not controlled by the template at all.

Available implementation patterns and their limitations (none is recommended over another here):

| Pattern | What it gives | Limitations |
|---|---|---|
| **P-A. Accept the native-first failure mode** | Simplest; relies entirely on Airgap. | If `airgap.js` fails to load, nothing in the template stops provider scripts, so tracking can run without consent management. The client accepts and documents this risk. |
| **P-B. Gate selected providers with the enhanced pattern** | Template-loaded providers (`SegmentLoader`, `GtmLoader` via `TrackingManager`) stay disabled when Airgap is unavailable (fail closed). | Covers only providers started through these components. It does not cover hardcoded script tags, scripts injected by tags inside GTM, or third-party scripts. Because subscription happens once on mount, a late (asynchronous) Airgap leaves gated providers disabled, with no automatic recovery. Under Basic Consent Mode this blocks Google tags; under Advanced it does not by itself. |
| **P-C. Mechanisms outside the template** (Transcend or hosting configuration, content security policy, tag manager configuration, monitoring) | May provide protection the template cannot. | Not evaluated or verified here. Whether a given mechanism exists, is supported, and is appropriate must be confirmed with Transcend's current documentation or support and the client's platform owners. |
| **P-D. Detect and report the failure** | Visibility into how often it happens. | Not provided by the template. The only signal today is the console warnings above. Any monitoring is a separate implementation. |

Patterns can be combined. When the client decides, record the decision, its owner and its date here, and turn the matching observation scenario below into a pass/fail test with the client's agreed criteria.

#### F1. Airgap blocked, native-first

- **Applies to:** Native-first.
- **Steps:** In Request blocking, block the Airgap script URL. Load the page in a clean state; do not interact.
- **Record:** Which providers load and send data; whether any consent UI appears; Console errors.
- **DevTools validation:** Network (provider requests), Application (cookies), Console.
- **Result:** *Observation only.* Pass or fail is evaluated against the client's decision (for example P-A accepts that providers load).

#### F2. Airgap blocked, enhanced

- **Applies to:** Enhanced.
- **Steps:** As F1.
- **Record:** Gated providers do not start and the `[Consent template] Airgap is unavailable; ...` warnings appear once each; providers that are **not** template-gated (hardcoded scripts, GTM-internal tags) are listed with whether they load and send data.
- **Result:** *Observation only.* Evaluate against the client's decision; the list of ungated providers shows what pattern P-B leaves uncovered.

#### F3. Airgap late or slow

- **Applies to:** Enhanced (and native-first if the client uses asynchronous installation). **Deferred beyond Phase 1.**
- **Status:** Asynchronous Airgap installation is a documented, unsupported configuration for the enhanced pattern (see [Known issues](#known-issues)). This scenario records actual behavior to inform a later decision; it is not a pass or fail test of supported behavior.
- **Steps:** Install Airgap asynchronously per Transcend's current documentation, or throttle or delay the Airgap response, so Airgap becomes ready after the template components mount; then complete a grant.
- **Record:** Whether `window.airgap.ready` exists before the full script loads; whether gated providers start after Airgap becomes ready; whether a remount changes that; what native-first providers do while Airgap is delayed.
- **Result:** *Observation only.* The expected outcome from the code is that gated providers stay disabled (fail closed) with no automatic recovery. Any change to support asynchronous installation would be a separate decision after this evidence exists; none is made as part of this checklist.

---

## Validation results log

Record actual browser results here as scenarios are completed, one row per run. The columns are those in [Recording results](#recording-results). Evidence (HAR, console log, screenshots) is kept with the run and referenced in the Evidence column. **Do not enter a Pass without evidence from a real Transcend configuration.** An empty log means nothing has been validated.

| Scenario | Date | Tester | Browser and version | Transcend config version / regime | Template version and test-app build | Pass / Fail | Evidence | Notes |
|---|---|---|---|---|---|---|---|---|
| *(no results recorded yet)* | | | | | | | | |

### Defects and decisions log

Record anything found during validation that is a functional issue, an unexpected behavior, or a decision the client must make. Each functional issue is addressed as its own reviewed change after it is recorded here; nothing is changed speculatively.

| ID | Date | Scenario | Description | Evidence | Disposition (fix, decision, accepted) | Owner | Status |
|---|---|---|---|---|---|---|---|
| *(none recorded yet)* | | | | | | | |

---

## Release status

**Version:** 2.0.0-rc.0 (retained until the open validation items above are complete)

**Validation status:** Phase 1 (synchronous Airgap installation) is the current scope; nothing has been validated in a browser yet. The [Validation results log](#validation-results-log) is the record. Asynchronous Airgap installation is a documented limitation of the enhanced pattern and is deferred.

Code-level validation: 156 unit tests across 10 test files pass, and TypeScript validation passes.

**Not yet done:** no live browser integration test has been run against a Transcend configuration, so no browser behavior is verified. The unit tests mock Airgap, Segment and GTM. Behavior described here about Airgap's native enforcement and native Google Consent Mode comes from Transcend's documentation and has not been confirmed against a live configuration; Transcend and Google documentation change, so recheck it before production use.

Relevant Transcend documentation to verify against: Consent Management Overview; Installing Airgap (synchronous and asynchronous installation, tracker coordination); Google Consent Mode; Airgap API Reference; and the guidance on individual tracking for consent.

Before production deployment, validate consent resolution, provider initialization, live consent changes, Google Consent Mode, and downstream tracking enforcement against the client's approved consent configuration, and have the client's consent and compliance owners sign off.
