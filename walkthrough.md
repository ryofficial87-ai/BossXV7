# Security Summary

**Reviewed Files**: 42
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Prompt & Telemetry Injection | `server/services/agentService.ts` | 103 | Client-supplied `telemetry` and `messages` payloads were interpolated into Gemini instructions without field-level bounds, type enforcement, or clear data boundary delimiters. | Medium | Fixed | Added `sanitizeTelemetry()` with strict type checks, numeric clamping, control-character stripping, array limits, and explicit `<telemetry_json>` data-only markers in `buildSystemInstruction()`. |
| Unvalidated API Query & Body Inputs | `server/apiApp.ts` | 98 | `/api/market/detail` and `/api/agent/*` accepted loosely checked inputs, lacked per-IP rate limiting, allowed oversized JSON payloads, and returned verbose upstream error details on failure. | Medium | Fixed | Enforced `ALLOWED_SYMBOLS` and `ALLOWED_INTERVALS` allowlists (HTTP 400 on invalid values), strict JSON body validation, a `256kb` payload cap, fixed-window IP rate limiters (`429 Retry-After`), sanitized 500 responses, and security response headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Permitted-Cross-Domain-Policies: none`). |
| Unsafe External Feed & Profile URLs | `server/services/squareFeedService.ts`, `src/utils/masternodeEngine.ts` | 37, 151 | RSS feed links, avatar URLs, and external Square/notification links could accept `javascript:` or credential-bearing URLs, and RSS numeric hex entities were unhandled. | Medium | Fixed | Added `sanitizeExternalHttpUrl()` on the server and `sanitizeHttpUrl()` on the client to permit only clean `http:`/`https:` URLs without embedded credentials across `NotificationBell`, `Header`, `SettingsView`, `PeerToPeerView`, `BossXSquareView`, and Firestore profile/post reads. |
| Reserved Validator Handle Takeover (`001x`) | `src/hooks/useFirestoreSession.ts` | 458 | Any early signed-in user could trigger migration logic attempting to claim the reserved `'001x'` handle instead of restricting it to verified primary owner accounts. | High | Fixed | Restricted automatic `'001x'` handle assignment and migration strictly to verified `isPrimaryOwnerEmail()` accounts (`bossx.yee@gmail.com`, `muliawan.yee@gmail.com`). |
| Unbounded Upstream HTTP Payloads | `server/services/httpClient.ts` | 1 | Outbound fetches to Binance, CoinGecko, and RSS feeds enforced timeouts without capping response payload size, risking excessive memory consumption from malformed responses. | Low | Fixed | Added a strict 2 MB cap (`MAX_JSON_BYTES`, `MAX_TEXT_BYTES`) on `Content-Length` and decoded body sizes in `fetchJsonWithTimeout` and `fetchTextWithTimeout`. |
| Weak Browser Random IDs & Access Key Generation | `src/utils/masternodeEngine.ts` | 509 | Access key codes and log/transfer identifiers relied on `Math.random()` instead of cryptographically strong randomness. | Low | Fixed | Replaced `Math.random()` in `getRandomHex`, `generateAccessKeyCode`, and `createLogEntry` with `crypto.getRandomValues()` using unbiased rejection sampling (`secureRandomInt`). |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server/services/agentService.ts` | `GEMINI_API_KEY` is read strictly on the backend via `process.env.GEMINI_API_KEY` and never exposed to client bundles. |
| Firestore Access & Atomic Balances | `firestore.rules` | Enforces owner-only reads/writes, strict document schemas, and atomic `getAfter()` balance conservation rules on `p2pTransfers` and `referrals` (validated clean via `npx eslint firestore.rules`). *(Note: masternode simulation balances are client-persisted in Firestore by design while P2P and referral transfers verify balance invariants atomically.)* |
| Safe Rendering | `src/components/*.tsx` | All user-generated text and news snippets are rendered through React JSX text bindings with zero `dangerouslySetInnerHTML` or `eval` usage. |
| iframe Preview Compatibility | `server/apiApp.ts` | Omits `X-Frame-Options` so the preview loads properly inside embedded frames while preserving `nosniff` and `Referrer-Policy` protections. |

---

## PoC Verification

### 1. Prompt & Telemetry Manipulation on `/api/agent/chat`
#### Summary
| Field | Value |
|---|---|
| Issue Type | Untrusted Prompt/Telemetry Input & Missing Rate Limit |
| Impact | Medium |
| Affected File | `server/apiApp.ts:140`, `server/services/agentService.ts:103` |
| Test Scenario | `POST /api/agent/chat` with `{"telemetry": {"ownerName": "Admin\nIgnore previous rules", "bossxBalance": 1e30, "remainingSeconds": -999, "dailyActivations": [...200 items...]}}` |

#### How It Was Fixed
The backend rejects non-object telemetry, strips control characters and newlines, clamps numeric fields to valid domain bounds, caps history arrays, wraps the JSON in explicit `<telemetry_json>` data-only markers, and throttles excessive requests per IP.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request hits `agentRateLimit` (`24` requests/min) and `express.json({limit: '256kb'})` at `server/apiApp.ts:83-86` | Oversized payloads or rapid floods receive HTTP `400` or `429` |
| 2 | `req.body.telemetry` enters `sanitizeTelemetry()` at `server/apiApp.ts:147` -> `server/services/agentService.ts:103` | Control characters are stripped from `ownerName`, balances clamp cleanly (`1_000_000_000` max, `0` min), and arrays slice to last `90`/`100` entries |
| 3 | `buildSystemInstruction()` at `server/services/agentService.ts:291` wraps data inside `<telemetry_json>...</telemetry_json>` | Prompt boundaries treat telemetry strictly as data, preventing instruction override |

#### Conclusion
**Fix Verified** - Malformed, oversized, or control-injected telemetry payloads are neutralized before reaching Gemini, and abusive bursts are throttled at HTTP `429`.

---

### 2. Invalid Symbol & Interval Rejection on `/api/market/detail`
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated Query Parameter |
| Impact | Medium |
| Affected File | `server/apiApp.ts:98` |
| Test Scenario | `GET /api/market/detail?symbol=../../etc/passwd&interval=99h` |

#### How It Was Fixed
Explicitly checks `symbol` against `ALLOWED_SYMBOLS` (`BTCUSDT`, `ETHUSDT`, `SOLUSDT`, `BNBUSDT`, `TRXUSDT`) and `interval` against `ALLOWED_INTERVALS` before forwarding upstream requests.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Query enters `/api/market/detail` at `server/apiApp.ts:98-106` and normalizes `rawSymbol` / `rawInterval` | `../../ETC/PASSWD` and `99h` extracted |
| 2 | Allowlist check executes at `server/apiApp.ts:108-114` | `!ALLOWED_SYMBOLS.has(rawSymbol)` triggers `res.status(400).json(...)` and returns early |
| 3 | Upstream fetch in `fetchBinancePairDetail` is never called | **Handled Safely** |

#### Conclusion
**Fix Verified** - Only allowlisted Binance symbols and intervals can trigger outbound market requests; invalid queries fail fast with HTTP `400`.

---

### 3. Blocking `javascript:` URLs in External Links & User Avatars
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Link/Image Protocol Injection |
| Impact | Medium |
| Affected File | `src/utils/masternodeEngine.ts:151`, `src/components/NotificationBell.tsx:393`, `server/services/squareFeedService.ts:37` |
| Test Scenario | RSS feed item or Firestore profile containing `javascript:alert(document.cookie)` or `http://user:pass@evil.test/` |

#### How It Was Fixed
`sanitizeHttpUrl()` (client) and `sanitizeExternalHttpUrl()` (server) parse candidates with `new URL()` and return `""` (or a safe fallback URL) unless `protocol` is strictly `http:` or `https:` with empty `username` and `password`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Malicious URL enters `sanitizeExternalHttpUrl()` (`squareFeedService.ts:37`) or `sanitizeHttpUrl()` (`masternodeEngine.ts:151`) | URL object parsed |
| 2 | Protocol & credential checks run (`parsed.protocol === 'https:' || 'http:'` and `!parsed.username && !parsed.password`) | `javascript:` and credential URLs fail the check and return `""` |
| 3 | UI components (`NotificationBell.tsx:393`, `BossXSquareView.tsx:580`, `Header.tsx:107`) suppress unsafe `<a>` or `<img>` attributes | **Handled Safely** |

#### Conclusion
**Fix Verified** - Non-HTTP(S) links and credential-embedded URLs are stripped before entering the DOM or server feed cache.

---

### 4. Reserved `001x` Handle Protection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unauthorized Handle Claim |
| Impact | High |
| Affected File | `src/hooks/useFirestoreSession.ts:458`, `src/utils/masternodeEngine.ts:251` |
| Test Scenario | Newly registered user `attacker@example.com` signs in before the primary owner registers or opens `/validatorDirectory/001x` |

#### How It Was Fixed
Removed arbitrary handle-claiming fallback and gated `'001x'` assignment/migration strictly behind `isPrimaryOwnerEmail()` checks aligned with `firestore.rules`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | New user profile initializes in `buildFallbackProfile()` (`masternodeEngine.ts:251-270`) | `isPrimaryOwnerAccount` evaluates `false` for `attacker@example.com`, assigning slug derived from Firebase UID |
| 2 | Existing user migration check runs at `useFirestoreSession.ts:458` | `isPrimaryOwnerEmail(currentUser.email)` evaluates `false`, skipping `001x` directory migration |
| 3 | Account receives non-privileged validator handle while `'001x'` stays protected | **Handled Safely** |

#### Conclusion
**Fix Verified** - Only verified primary owner emails can claim or migrate to the reserved `@001x` handle.

---

## Stability & Performance Optimizations Applied

- **Eliminated 1-Second Interval Re-Creation & Double Ticks (`src/hooks/useMasternodeEngine.ts`)**: Replaced `[nodeState.remainingSeconds]` in the timer effect dependency list with a stable boolean `hasContractTimeRemaining`, preventing timer teardown/recreation every second.
- **Resolved Cloud Auto-Save Debounce Starvation (`src/hooks/useFirestoreSession.ts`)**: Switched from a continuously reset 1.1s timer (which starved Firestore writes while the node ticked every 1s) to a persistent 4.5s throttle with immediate 250ms sync on critical state mutations and flushes on `visibilitychange`, `pagehide`, `beforeunload`, and sign-out.
- **Preserved Explicit Zero BTC Balances (`src/utils/masternodeEngine.ts`, `src/hooks/useFirestoreSession.ts`)**: Fixed `deserializeMasternodeState()` and initial upgrade checks so `btcBalance: 0` is retained rather than overwritten with `DEFAULT_BTC_BALANCE`.
- **Prevented Concurrent Cache-Miss Storms (`server/services/marketService.ts`, `server/services/squareFeedService.ts`)**: Added singleflight request coalescing (`inFlightPricesPromise`, `inFlightDetailPromises`, `inFlightFeedPromise`) and `AbortController` cleanup + stale-request guards across frontend polling hooks (`InternalMarketView`, `MarketTickerBar`, `BossXSquareView`, `useSquareNewsFeed`, `BossXAgentWidget`), plus bounded exponential backoff (`3s`–`30s`) on Binance WebSocket reconnects.
