# Changelog

## 0.2.0-preview.7

- Stop the announcement timer at the earlier of two published expiry times.
  If an explicit expiry is malformed, keep the original message visible and
  wait for a valid refresh.
- Reset a relative estimate when a reused card changes its nested quota
  heading. Preserve the timer when the same window is redrawn.
- Add a bilingual download and compatibility checklist for the two editions.

## 0.2.0-preview.6

- Ask for clarification when a notice gives a time range or alternative
  times, including 3–4pm and 下午3到4点. Do not start a countdown for one end.
- Read spaced UTC and GMT offsets such as UTC + 8. Ask the user to check
  incomplete offsets instead of converting them as UTC.
- When a public schedule expires, show the current time until the user
  selects a saved personal timer or a new schedule arrives.
- Refresh extension labels at the exact reset time, even between minute ticks.

## 0.2.0-preview.5

- Match complete public post text locally in both editions. Use a small
  index of normalized digests and public IDs plus recent verified posts in
  the open tab. Leave unresolved dates blank when several posts match.
- Show the posting time in the original zone beside an editable posting-day
  trial. Keep livestreams separate from personal quota windows.
- Refresh the original text when a matched body is replaced with its X
  permalink. Ignore results for superseded drafts.
- Display the build version beside the logo so older open tabs are easy to spot.

## 0.2.0-preview.4

- Paste a standalone Tibo X link to retrieve the public post, publication
  time and local conversion. A second pasted Tibo link can replace the first.
- Verify the author, ID and date in public X oEmbed responses. Check the
  original excerpt against full text from FxEmbed only for clipped posts.
  Use fixed request paths, omit credentials and never embed remote markup.
- Show a labeled trial for a clock-only post on its source publishing day.
  Keep ambiguous time ranges, past publication times and eligibility cutoffs
  distinct from personal resets. Allow the source details to be expanded.
- Cancel obsolete requests and avoid automatic retries. Keep normal text,
  history searches and both offline builds independent of link requests.
  The extension requires no new Chrome host grants.

## 0.2.0-preview.3

- Add searchable Tibo history. Load up to 100 records on demand and keep
  the list in memory. View local record times and elapsed time separately
  from the active announcement and from personal windows.
- Let a draft survive a visit to History or the latest post. Return with
  its date, time zone and timer target intact.
- Recognize single-clock event and livestream notices in the calculator.
  Show a fixed-offset UTC reference and local date trials. Never silently
  assign today's date to an undated event.
- Use supported X permalink IDs as local posting time hints. Handle
  yesterday, today and tomorrow on the source calendar. No X requests.
- Test multilingual layouts, crossing midnight, long posts, consent,
  rate limiting, saved event edits and offline use.

## 0.2.0-preview.2

- Show the local public schedule and a second-by-second countdown on open.
  Keep the input available and preserve the original posting day and zone.
- Request one status snapshot from Codex Resets in the connected HTML file.
  Use TIBO directly in the extension calculator after the optional grant.
  Manual refresh includes history. Both offline builds remain available.
- Cross-check the schedule against the post. Mark older local snapshots,
  respect explicit source expiry and stop at the deadline or on withdrawal.
- Exercise automatic startup, late responses, rate limits, missing schedules,
  source conflicts, language and time zone changes in isolated browser tests.

## 0.2.0-preview.1

Local evaluation build. Live Codex usage markup still needs validation.

- Add a bilingual portable calculator with paste and countdown modes, automatic
  time zone detection, inline completion and three independent personal timers.
- Show remaining time beside Codex usage notices and recognize additional
  single-window layouts on the dedicated usage paths.
- Resolve relative announcement days using a verified source timestamp or
  an explicit date. Distinguish a deadline from the time of publication.
- Add manual public lookup through TIBO in the extension or its upstream
  Codex Resets in the portable file. Pause stale public countdowns and keep
  community notices separate from personal timers.
- Provide a second ZIP and standalone HTML without the network module.

## 0.1.0-preview.1

Local preview for evaluation with synthetic markup. Live Codex selectors are
unverified. This entry describes the build and does not announce a release.

- Add local date, time, IANA zone and UTC offset beside supported English and
  Chinese personal usage notices. Keep the original page text intact.
- Reject conflicting times, source DST gaps and folds. Track each relative
  countdown in memory and wait for confirmation upon expiry.
- Add a bilingual browser popup, local HTML demonstration, automated tests,
  CI checks and a ZIP with licenses and a SHA-256 sidecar.
- Keep extra reset offers and third-party announcements outside this preview.
