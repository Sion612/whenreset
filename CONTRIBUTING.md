# Contributing to WhenReset

Keep the Codex content script offline. A useful change starts with a small reproducible
case. Run the checks in [the README](README.md#development) before sharing a patch.

## Minimal adapter sample

Use a text editor to **reconstruct** the smallest relevant fragment. A single
usage window and one separate alert are enough to start. Include a second
window only to demonstrate grouping or a conflict. This invented example
illustrates the level of detail needed.

```html
<section data-testid="codex-usage-panel">
  <div data-window="five" data-cycle="a">
    <h3>5-hour limit</h3>
    <p>Resets at <time datetime="2026-07-01T23:30:00Z">23:30</time></p>
  </div>
</section>
<aside role="alert" data-testid="codex-limit-alert">
  <p>Resets in 2h 15m</p>
</aside>
```

- Preserve the actual hierarchy, static roles and non-identifying selector
  attributes, exact phrase, time format, offset syntax and timezone source.
- Substitute fictitious dates, usage values and cycle keys consistently. For
  a countdown, include a second synthetic row, elapsed time and whether the
  same node remained, changed or was replaced. Mention page language and
  expected display zone. State whether a clock was explicitly labeled local.
- Remove account and workspace details, all identifiers tied to a user,
  unrelated attributes, URLs, cookies, tokens, chat messages, real page
  dumps, browser profiles, screenshots of accounts, traces and HAR files.
  If a value might identify someone, replace it or omit the sample.

中文示例说明见 [最小脱敏样本](README.zh-CN.md#最小脱敏样本)。

## Scope and tests

1. Put reconstructed examples in `tests/fixtures/`. Add a failing regression
   that exercises the exact shape. Include a matching negative case in a
   conversation, editor or code block.
2. Keep all page-specific recognition in `src/adapters/codex.ts`. Never add
   a page-wide text search, guess a time zone or grant broader host access
   to compensate for missing markup.
3. Keep parsers deterministic. Exercise incomplete input, both DST transitions,
   same-cycle redraws and removal of stale markers. For a UI change, check
   the packaged extension and the local file preview.
4. Keep public reads in the calculator's client. Never forward pasted
   URLs, share parameters, or prose. A single supported Tibo permalink
   supplies only the validated numeric ID for the fixed public endpoint.
   Exercise author, ID and date disagreement, clipping, cancellation, local
   reuse, and rate limits. Display remote text through `textContent` only.
   Use invented API fixtures and leave source dates blank when unknown.
   Verify one status GET on open, the separate 20-record refresh and the
   explicit 100-record History request. Never include the draft or search
   terms in a request. Use synthetic IDs to test both local timestamp
   hints and intercepted public responses. Do not use account screenshots.
   Keep event dates optional until chosen and label any trial. Check late
   responses, local expiry, history returns and personal timers. Only request
   optional permissions on a user gesture. Check for an existing grant on open.
   Exercise the no-permission path and both HTML builds without live requests.
5. Inspect both ZIPs, manifests and third-party notices. Submit source and
   synthetic fixtures only. Generated output, dependency directories and
   browser profiles stay out of version control.

## Updating the local publication index

The build uses `src/tool/post-dates.json` as a static source file. It is never
refreshed during installation, testing, or use. To rebuild it deliberately,
save the public Codex Resets status and 100-record archive responses and
any complete Tibo X oEmbed responses outside the project. Run the following
command with the paths to the local JSON files.

```sh
npm run index:posts -- ../archive.json ../status.json ../post.json
```

This replaces the local snapshot with entries from the supplied files.
The script checks public IDs and publication dates using the same adapters
as the calculator. It excludes short bodies, clipped X responses and records
with unverified timestamps. An ambiguous digest gets a null marker. Keep the
input files outside the project and review the new index before packaging.
Only the digest and public ID belong in the index. The event date and local
time are always computed by the calculator. The public example linked in
the README also has a regression check in the browser suite.

CI saves tested builds and checksums for successful pushes to `main`.
It does not create tags, publish releases or submit to a browser store.
