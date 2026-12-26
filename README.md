# WhenReset

[简体中文](README.zh-CN.md) · [Privacy](PRIVACY.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

**[Open the calculator](https://sion612.github.io/whenreset/)** ·
[Manual calculator without public lookups](https://sion612.github.io/whenreset/offline/) ·
[Download the preview](https://github.com/Sion612/whenreset/releases/tag/v0.2.0-preview.7)

**v0.2.0-preview.7** · Open `WhenReset.html` to
see the latest public Tibo announcement. When a current schedule can be verified,
the clock shows your local date, time, UTC offset and a countdown in seconds.
No paste or button press is needed. WhenReset also ships as a Chrome MV3 extension
that adds a date, local time, IANA zone, UTC offset and remaining time beside
supported Codex usage notices. The original text stays in place. No server,
API key or additional sign-in is required.

All DOM examples are synthetic. Chromium tests exercise the packaged extension
on intercepted fixture pages. **The selectors have not been verified against
live Codex markup and may match nothing on the site.** The calculator works
independently of the page adapter. The offline calculator `WhenReset-offline.html`
and offline extension omit the lookup code and optional site permission.

**Get the files without signing in.** Choose one file, then follow the
[extension setup](#load-the-extension) if you downloaded a ZIP.

| Edition | Single HTML file | Chrome extension |
| --- | --- | --- |
| Public announcements and manual entry | [Download HTML](https://github.com/Sion612/whenreset/releases/download/v0.2.0-preview.7/WhenReset.html) | [Download ZIP](https://github.com/Sion612/whenreset/releases/download/v0.2.0-preview.7/whenreset-0.2.0-preview.7.zip) |
| Offline, manual entry only | [Download HTML](https://github.com/Sion612/whenreset/releases/download/v0.2.0-preview.7/WhenReset-offline.html) | [Download ZIP](https://github.com/Sion612/whenreset/releases/download/v0.2.0-preview.7/whenreset-0.2.0-preview.7-offline.zip) |

[Verify the downloads](https://github.com/Sion612/whenreset/releases/download/v0.2.0-preview.7/SHA256SUMS.txt)
or [build from source](#development). The hosted manual edition still needs a
page request to GitHub Pages. Save its HTML file for use without a connection.

[Check a single download in PowerShell and verify a time label](docs/check-download.md)

![A synthetic public announcement displayed in Beijing time](docs/announcement-en.png)

## Try it without an account

Double-click `WhenReset.html`. Choose English or 中文 in the header. The display
zone follows your browser until you select another region. Changing the language
or display zone leaves the target instant unchanged.

**Latest Tibo post** shows the original wording, posting time, source link
and local schedule. The dial shows the converted time. The gold countdown
uses hours, minutes and seconds, with a separate day count when needed.
If there is no pending schedule, the page explains why. Predictions and
historical records cannot start a countdown. Reload an already open copy
once after updating. A full page reload clears saved timers.

The input stays free for your own notices. Even a slow response leaves the
draft and any personal timers intact.

- **Paste notice** accepts a single reset line, a duration such as `2h 15m`,
  a timestamp such as `2026-12-19T20:00Z` or a supported announcement. The dial
  previews the result immediately. A partial clock such as `9 PM` opens only the
  fields needed to complete the time. Save personal targets independently for
  the five-hour, weekly and code review windows.
- **Countdown** accepts days, hours and minutes. Select the window and press
  **Start countdown**. At expiry the timer waits for confirmation.

Pasting a complete post or permalink checks the posting date against the
data already in the tab. Clear the draft to return to the clock. If a
personal timer is selected, expand the Tibo section and choose **Show the
announcement clock**. **Refresh** checks the public schedule and fetches
history without clearing the form. Closing or reloading the tab clears records.

### Paste just a Tibo post link

In a connected calculator, paste one `https://x.com/thsottiaux/status/ID`
permalink in **Paste notice**. The post, publication time and local result
appear automatically. There is no need to load history or save a timer first.
Pasting another supported link into a field containing just the first link
replaces it. The earlier lookup cannot overwrite a newer draft.

- Relative day words are resolved on the posting calendar in the source
  time zone. You can expand the source details to check the interpretation.
- When a fetched post states only a time like `11am PST`, the result is an
  editable **posting-day trial**. The event date is unconfirmed. Ambiguous
  zones, unsupported calendar references and DST gaps or overlaps require
  clarification.
- When no unique target is available or only an excerpt is available, the
  clock can show the publication time. Eligibility deadlines are labeled
  separately from reset times. Personal timers stay unchanged.
- The lookup accepts standalone X or Twitter permalinks with the
  `thsottiaux` handle, including mobile hosts and links with share parameters.
  Removed, restricted or unverifiable posts may be unavailable.

![Synthetic X link, automatic publication time and local countdown](docs/link-en.png)

The calculator checks public records already in this tab first. When needed
it sends a canonical post address without share parameters to
[X oEmbed](https://docs.x.com/x-for-websites/oembed-api). This endpoint
provides public text and a date. The time is derived from the
[X ID](https://docs.x.com/fundamentals/x-ids) and checked against that date.
Only if the verified post appears clipped does it send the public numeric
ID to [FxEmbed](https://docs.fxembed.com/api/twitter/operations/2statusid/)
for full text. The author, ID, timestamp and visible beginning must match.
The calculator displays plain text and never runs embed scripts.

### Check a past announcement or try an event

Open **History** to search up to 100 recent reset records by wording, date
in the display zone (e.g. `2026-12-12`) or original link. Select a row to see
the original post, local record time and elapsed time. The source indexes
resets only. It does not include every post by an author. A historical
timestamp may indicate publication or first observation. It cannot establish
when your own quota changed. Use **Return to calculator** to resume the
draft, or **Latest post** to check the current schedule while editing.

Check the version next to the logo if you still have an older tab open.
Open the new file in a separate tab to keep the previous tab's timers.
In either edition, paste this complete text from [Tibo's public livestream post](https://x.com/thsottiaux/status/2132542840286879982).

```text
Livestream at 11am PST. Something fast.
```

The original was posted at 10:26 PST on December 14, 2026, or 18:26 in
London. It did not state a date for the livestream. The **posting-day trial**
converts 11:00 PST to **December 14 at 19:00 in London** and **December 15
at 03:00 in Beijing**. Use **Edit date and zone** to adjust the trial.
Your personal timer remains separate.

Both editions include an index of 66 public posts from the December 19, 2026
[Codex Resets archive](https://codex-resets.com/api/v1/resets?limit=100),
[status snapshot](https://codex-resets.com/api/v1/status) and the linked X post.
This index contains public post IDs and SHA-256 digests of normalized text.
Recent full posts in the tab can also be matched. Pasting text alone sends
no request. Use the complete post. Case, whitespace and trailing t.co
links are ignored. To check an unlisted or ambiguous post, clear the field
and paste only the original Tibo link in the connected calculator.

An unlisted example like `Livestream at 11am PST. A quick demo.` shows
**11:00 PST → 19:00 UTC** with a blank date. Choose the event date or
try yesterday or today in the source zone. Past events show elapsed time.
Event recognition is limited to the calculator.

If you already have the post text, paste it with the link on a separate
line. This looks for a local match or derives a time from the ID without
contacting X. The ID alone cannot authenticate pasted text. A clock
without a day then requires a date or an explicit **Post day** trial. In
offline builds a link by itself only shows the time encoded in the ID.

### How a relative date is anchored

Try this two-line input offline.

```text
Published 2026-12-19T05:41:43Z
Reset landing tomorrow by 4pm PST.
```

At publication the clock in North American PST still read December 18, 21:41.
The next day at 16:00 PST maps to **December 20 at 00:00 in London** and
**08:00 in Beijing**. The word `by` gives an upper bound. The reset may happen
earlier. The original notice cannot establish an individual account's status.

Without a usable posting time or link hint, the posting date stays blank. Enter it in the post's
time zone, or paste an explicit ISO instant marked `Posted` or `Published`.
PST and PDT are editable fixed UTC−8 and UTC−7 interpretations. PT uses
`America/Los_Angeles` and its rules on the event date. Other named IANA zones
and explicit offsets such as `UTC+05:45` are supported. An ambiguous abbreviation
such as CST requires a choice. The parser handles a limited set of English and
Chinese patterns. It declines conflicting times and ambiguous ranges. Manually
entered times work across providers. The public feed covers Codex only.

### Public data and freshness

The standalone file reads [Codex Resets](https://codex-resets.com/), the upstream
source for [TIBO](https://tibo.cc/). TIBO limits browser cross-origin access.
The extension calculator checks for existing `https://tibo.cc/*` permission
on open. **Allow TIBO** or a history request can ask Chrome for that grant.
If a first approval comes through History, a successful history read also
finishes the deferred status check. Future opens read TIBO directly. Without
that grant, the extension sends no requests to TIBO. Single-post lookups
are independent and use public cross-origin responses.
You can revoke access in Chrome and continue converting manually. Opening
the toolbar settings or a ChatGPT page never checks the public feed.

Each open requests `GET /api/v1/status` once. Only a manual refresh follows a
successful status check with `GET /api/v1/resets?limit=20`. **History** on
first use and **Refresh history** use `GET /api/v1/resets?limit=100`.
Reopening a loaded list uses this tab’s cache. There is no polling.
Ordinary text input, history searches, changes of language or zone and
resuming a tab do not trigger network requests.
The manual parser accepts up to 2,000 characters. History displays posts of
up to 32,000 characters. The list skips oversized or invalid entries.
No pasted content, time zone, cookies, authorization headers or personal usage
data accompany community feed requests. Matching is local against a complete post or its
permalink. Case, whitespace and trailing t.co links are normalized. A current
Chinese translation from TIBO can also identify the original post.

The automatic home screen timer requires a valid `scheduled_reset.scheduled_for` and uses
`announced_at` to derive the posting day. It checks a recognizable time from
the original text against the feed. A schedule alone is labeled as a reference.
Conflicting timestamps suspend the clock.
Publication, historical observations, and regular or banked resets retain
distinct labels. Source refresh times, predictions and watch expiries cannot
replace a missing posting date. The expandable panel lists the source links
and data time. Community data can be delayed or wrong. It carries no official
commitment or guarantee of individual availability.

Only a fresh response can start the clock. Five minutes after the data
timestamp, the main view displays the last check time and keeps counting
down locally to that snapshot. Use **Refresh** to check for changes. An
explicit source expiry, a failed refresh or a withdrawn schedule stops the
clock. If the feed and its time assessment specify different expiry times,
the earlier one applies. An invalid expiry leaves the post visible and pauses
the clock until a valid refresh.
Reaching the target prompts confirmation. Separately saved online posts
require a fresh lookup after expiry. Each request has an eight-second timeout.
Rate limits respect `Retry-After`. There is no automatic retry.
See [TIBO's API and attribution guidance](https://tibo.cc/guide/api) and
review the providers' redistribution terms before publishing.

For a strict offline copy open `WhenReset-offline.html` or extract
`artifacts/whenreset-0.2.0-preview.7-offline.zip`.

## Synthetic examples

Open `preview/index.html` in a browser with its neighboring files intact. If
working from source, [build first](#development). The bilingual demo
uses the same adapter, conversion and rendering modules as the extension.
Change the target region, compare midnight and both DST transitions, or
turn the labels off to see the original text. The dial shows the five-hour
window's local reset time. The row labeled **距今** shows the remaining or
elapsed time, which stays the same across zones. Select **即将重置** to try
a synthetic reset 2 hours and 15 minutes after opening the page. At expiry
it waits for confirmation. Usage bars are synthetic and the demo has no access
to extension settings.

![Local demonstration of a reset crossing midnight in London](docs/demo.png)

For example, `Resets at 2026-07-01T23:30:00Z` gains the label
**2026-07-02 00:30 · Europe/London (UTC+1)** in London.

## Load the extension

1. Use Chrome 116 or later. Choose the built `dist/` directory, or extract
   `artifacts/whenreset-0.2.0-preview.7.zip` and check that `manifest.json`
   is at its root. A SHA-256 sidecar sits next to the archive.
2. Open `chrome://extensions/`, enable **Developer mode**, select **Load
   unpacked** and point it at that directory.
3. Reload existing ChatGPT tabs. Open the Codex usage panel. Only a matching
   card or quota alert in the top frame on `https://chatgpt.com/*` can
   receive a label.
4. Open WhenReset from the toolbar or the extension options page. By default
   it follows the device. To override, turn off **Follow device time zone**,
   enter an IANA name such as `Europe/London` or `Asia/Shanghai`, and save.
   Open pages update immediately. Saving automatic mode clears the preference.
   The device zone is checked again when a tab becomes visible. Use
   **Open reset calculator** to see the announcement clock and manual tools.
5. After disabling or removing WhenReset, reload existing tabs to clear
   previously inserted labels.

<img src="docs/options.png" width="375" alt="The options page with a manual time zone">

## Supported input on the Codex page

| Example | Behavior |
| --- | --- |
| `Resets at …`, `额度将于…重置`, `重置时间：…` | Match a standalone line inside an eligible component. Prefer a single associated `time[datetime]` in that line. Conflicting evidence suspends conversion. |
| `2026-07-01T23:30Z`, `2026-07-02T00:30:00+01:00` | Resolve the instant, then apply the target zone's rules on that date. Display to the minute and include the new date across midnight. |
| `2026-07-02 00:30 Europe/London` | A full calendar date and 24-hour clock require an explicit source zone, a bracketed zone or an adapter-recognized `data-time-zone`. Reject DST gaps and folds. |
| `tomorrow 9 PM Asia/Tokyo`, `明天 08:00` | Resolve tomorrow by calendar date at the source. Require an explicit source region. |
| `Resets in 2h 15m`, `额度将在 2小时 15分钟后重置` | Anchor 135 minutes to first observation and mark the estimate with ≈ or 约. Ordered, whole days, hours, minutes and seconds are supported. |
| `9 PM`, `CST`, `03/04`, unknown-source tomorrow, Unix digits alone | Preserve the notice and indicate missing information. Skip notices explicitly labeled as local time. |

Countdowns live in page memory per window and cycle. A minute-granularity
display allows a minute of rounding. Redrawing a known countdown cannot
postpone its target. When it expires, the extension waits for confirmation
from a new cycle or a valid replacement time. A uniquely identifiable
remount in the same mutation batch can retain the estimate. Removing the
component clears its state. A reload or unidentifiable remount can lead to a
fresh estimate. There is no background alarm or claim that quota has returned.

Both 01:30 wall times in London on March 29 and October 25, 2026 require
special handling. The first does not exist and the second occurs twice.
Without an explicit offset, both are rejected.

| UTC | Europe/London |
| --- | --- |
| 2026-03-29 00:30Z | 00:30 UTC+0 |
| 2026-03-29 01:30Z | 02:30 UTC+1 |
| 2026-10-25 00:30Z | 01:30 UTC+1 |
| 2026-10-25 01:30Z | 01:30 UTC+0 |

## Privacy and DOM boundaries

- The only required permission is `storage`. Only the optional
  `timeZone` string is stored in `chrome.storage.local`. The content script
  uses no tokens, private APIs, chat text, telemetry, remote code or network calls.
  Added labels are ordinary page DOM, visible to page scripts. See [Privacy](PRIVACY.md).
- Provisional roots are the `codex-usage-panel` and `codex-usage-card`
  test IDs, `codex-limit-alert` with `role="alert"`, and a region labeled
  `Codex usage` or `Codex 用量`. On `/codex/usage` and `/codex/settings/usage`,
  a single-window container in the main area may also qualify if it has a known
  quota heading plus a meter or a `time[datetime]` element. A generic alert,
  heading or URL is insufficient.
- After a structural lookup, a `MutationObserver` batches affected components.
  The adapter skips conversations, code, editable surfaces, inputs and its
  own nodes. It inserts sibling labels via `textContent`. Frames, shadow roots,
  canvas and screenshots are unsupported.
- A page notice alone cannot establish actual account eligibility, backend
  delays or the timing of extra reset offers.

## Development

Use Node.js 24 and npm. Installing dependencies and downloading Chromium
require access to development packages. Local conversion works offline.

```sh
npm ci
npm run typecheck
npm test
npm run build
npx playwright install chromium --no-shell
npm run test:e2e
```

Vite bundles the TypeScript entries and local dependencies. The build produces
`dist/`, both portable HTML files, `preview/` and `artifacts/`. Packaging checks permissions, file names,
license inclusion and a ZIP round trip. Rebuild before running browser tests
after source changes. `npm run demo` also builds the local demonstration.

Vitest uses a frozen clock and synthetic DOM. Playwright extracts the ZIP,
compares every file with `dist/` and loads it in a temporary Chromium profile.
It intercepts the target origin and serves [local HTML](tests/fixtures/usage.html).
Other web requests are blocked. The suite also checks a baseline browser
without the extension. No real ChatGPT login or live request is needed, and
no test host is added to the manifest. Public API tests use synthetic responses.
A separate temporary test manifest models a granted optional TIBO host
permission for headless Chromium. The delivered ZIP is unchanged. Successful pushes
to `main` also save the tested builds as a temporary Actions artifact.

| Area | Files |
| --- | --- |
| Recognition, excluded subtrees, window association | `src/adapters/codex.ts` |
| Pure parsing, time zones, Temporal and timers | `src/core/` |
| DOM lifecycle and text labels | `src/content/` |
| Popup and options page | `src/options/` |
| Calculator, publication dates and public clock | `src/tool/` |
| Offline demonstration and fixture tests | `demo/`, `tests/` |
| Local bundles and archive verification | `vite.config.ts`, `scripts/package.mjs` |

## Live validation still needed

Please use [a minimal reconstructed snippet](CONTRIBUTING.md#minimal-adapter-sample).
The useful parts are the card or alert wrapper, static selectors, window heading,
exact reset wording and the associated time element. Invent timestamps and
identifiers. For a timer, include one update and the time between observations.
Never include account data, private messages, raw sessions, requests or tokens.

Before removing the preview label, check real layout and association for each
supported language, independent windows, zone switching, DST regression cases,
and a clean page after disabling and reloading.

## License

[MIT](LICENSE). Bundles include `@js-temporal/polyfill` (ISC) and `jsbi`
(Apache-2.0). Full dependency licenses ship in `THIRD_PARTY_NOTICES.txt`.
WhenReset is independent and unaffiliated with OpenAI.
