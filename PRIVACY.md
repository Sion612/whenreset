# WhenReset privacy · 隐私说明

## English

**Hosted versions.** GitHub Pages receives normal web request metadata when
you open either hosted calculator. The main page makes the public status
request described below. The `/offline/` page skips public lookups. Download
the offline HTML and open it locally to avoid a hosting request on each visit.

**Local conversion.** The extension's required permission is `storage`.
A static top-frame script runs only on `https://chatgpt.com/*`. It observes
changes and looks for eligible usage cards and quota alerts. Within a candidate
it reads short visible phrases, headings, time attributes and window or cycle
markers. Conversation containers, message authors, editable surfaces and code
are excluded before text extraction. These rules are provisional. Appended time
labels are ordinary page text visible to page scripts, including the zone and
offset you select.

The content script has no network client. It does not request cookies, history,
clipboard access, tab enumeration or private APIs. The extension stores only a
manual `timeZone` string in `chrome.storage.local`. Saving automatic mode removes
that key. Reload a page after disabling the extension to remove existing labels.

**Calculator.** You paste using the normal browser input control. Calculations
run on your device. The current draft, saved target times, language choice and
public data cache are kept in the tab's memory. Reloading clears those records.
The calculator does not read your other tabs. It uses no account identifier,
server, API key, remote script, analytics or telemetry.

**Connected calculator.** Opening `WhenReset.html` automatically reads one
public status snapshot from `https://codex-resets.com`. This is the upstream
source named by [TIBO](https://tibo.cc/guide/api), whose cross-origin policy
restricts access by local pages. Use `WhenReset-offline.html` to skip all
network functionality.

The extension calculator automatically checks `https://tibo.cc` only if Chrome
has already granted the optional `https://tibo.cc/*` permission. On the first
visit, choosing **Allow TIBO** or requesting history can prompt for access.
If a first grant comes from History, a successful load also completes the
pending status check. Only a user action can request permission.
You can decline or revoke the grant in Chrome. The toolbar settings and the
Codex content script never check for announcements.

On open the calculator uses only `GET /api/v1/status`. A manual refresh
checks status again and can also read `GET /api/v1/resets?limit=20`.
Opening **History** without a loaded list or choosing **Refresh history**
reads `GET /api/v1/resets?limit=100`. Browsing a loaded list, searching,
pasting ordinary text, changing display settings and counting down do not
issue requests.

**Local text matching.** Both calculator editions contain a small index of
public post IDs and SHA-256 digests. Matching uses normalized complete text
locally. Neither the input text nor the digest is sent or saved. The index
supplies a publication time only. The connected calculator can also reuse
full posts already in its temporary cache. Opening the original post is
an explicit navigation to X.

**Single-post lookup.** A connected calculator recognizes a complete
standalone X or Twitter permalink under `thsottiaux/status/` in the notice
field. After a 250 ms pause, if the post is missing from the tab, it can
request `https://publish.x.com/oembed` with a reconstructed public
`https://x.com/thsottiaux/status/ID` address, `dnt=true`, `omit_script=1`
and `hide_thread=true`. It does not send the input string or share parameters.
When the public response confirms the author, identifier and date but the
text appears clipped, the public numeric post ID can be sent to the third-party
`https://api.fxtwitter.com/2/status/ID` endpoint to check the full text.
The returned content is shown only as text. There is no automatic navigation,
script, picture or video loading. A text draft with a link, another author's
URL, and the history search field do not trigger this lookup.

This request uses the public sites' cross-origin support independently of the
extension's optional TIBO permission. Current responses and parsed fields live
in this tab. Successful full post lookups are reusable for five minutes, up to
20 entries. The calculator cancels superseded lookups. A request may already
have reached the destination before it is canceled. Use an offline build
to avoid all such requests.

Requests omit credentials and the referrer and reject redirects. Pasted prose,
selected zone, personal timers and ChatGPT data are never sent.

As with other web requests, the destination can see network metadata such as
IP address, browser headers and the request time. Matching happens locally.
Community data may be delayed or inaccurate and cannot confirm personal quota.
The last response is kept only in memory. There is no periodic refresh.
Following a source link opens that site in your browser under its own policies.

**Offline builds.** `WhenReset-offline.html` and the `-offline.zip` extension
omit the network code. The latter requests no optional site permission.
Their page policies prohibit outbound connections. The synthetic demo also
runs offline. Use [reconstructed examples](CONTRIBUTING.md) for bug reports.

## 中文

**网页版。** 打开任一在线页面时，GitHub Pages 会收到常规网页请求信息。主页面会按下文所述查询公开公告，`/offline/` 页面跳过公告查询。下载离线 HTML 后在本地打开，即可免去每次访问托管站点的请求。

**本地换算。** 扩展必需权限只有 `storage`。静态脚本仅注入 `https://chatgpt.com/*`
顶层页面。它观察结构变化，在候选用量卡和告警中读取短提示、标题、时间属性、
窗口与周期标记。提取文字前跳过对话、消息、可编辑区和代码。识别规则仍待线上验证。
追加的时间标签属于普通页面文字，页面脚本可以看到所选地区及 UTC 偏移。

内容脚本不联网，不申请 Cookie、历史、剪贴板或标签页枚举权限，也不读取私有接口。
`chrome.storage.local` 只保存手选的 `timeZone` 字符串。恢复跟随系统并保存会移除该偏好。
停用扩展后刷新原页面可清除已有标签。

**换算器。** 通过普通输入框粘贴，所有计算在本机完成。输入草稿、手动记录、语言选择和
公告缓存仅保留在当前标签页内存中，刷新会清空。换算器不读取其他标签页，不需要账户标识、
服务器或 API Key，不加载远程脚本，不采集遥测。

**联网换算器。** 打开 `WhenReset.html` 时自动读取一次公开状态。由于 [TIBO](https://tibo.cc/guide/api)
限制普通网页跨域读取，单文件版直接访问它列出的公开上游 `https://codex-resets.com`。
不希望有网络功能时，请使用 `WhenReset-offline.html`。

扩展内的换算器先检查 Chrome 是否已授予 `https://tibo.cc/*` 可选权限。只有点击
「允许访问 TIBO」或主动请求历史时才会申请权限。若首次通过历史入口授权，成功读到历史后
会补查一次最新状态。授权后再打开换算器，将自动读取 tibo.cc 的公开状态。
可以拒绝或在扩展设置中撤销授权。工具栏设置和 Codex 页面内容脚本均不查询公告。

打开时只请求 `GET /api/v1/status`。手动刷新会再次读取状态，成功后再请求
`GET /api/v1/resets?limit=20`。没有已加载列表时打开「历史记录」或点击「更新历史」，
会请求 `GET /api/v1/resets?limit=100`。浏览已加载的列表、搜索、输入普通正文、
切换显示选项、倒计时和恢复标签页不触发查询。

**本地正文匹配。** 两个版本都附带一个由公开帖子编号和 SHA-256 摘要组成的小型索引。
换算器只在本机比对规范化后的完整正文，不外发或保存你的正文和摘要。
索引提供发帖时间线索，活动日期由原文和原时区确定。联网版还可复用本页短期缓存中的完整原帖。
主动点击「查看原帖」才会在浏览器打开 X。

**单帖查询。** 在联网换算器的提示输入框里单独输入一条带 `thsottiaux/status/` 路径
的 X 或 Twitter 公开帖子链接，停止输入约 250 毫秒后，若本页没有对应记录，
会通过 `https://publish.x.com/oembed` 获取原帖。参数包括重新构建的标准公开地址
`https://x.com/thsottiaux/status/编号`、`dnt=true`、`omit_script=1` 和 `hide_thread=true`。
不会转发原始输入或分享参数。若公开返回中的作者、编号和日期核对通过，但正文疑似被截断，
会向第三方 `https://api.fxtwitter.com/2/status/编号` 发送公开数字编号，尝试补全原文。
结果只作为文字展示，不自动打开原帖或加载其脚本、图片、视频。
正文与链接一起粘贴、其他作者的地址、在历史框内搜索都不会触发这项请求。

单帖查询使用公开跨域响应，独立于 TIBO 的可选站点权限。成功取得的完整原帖最多在
当前标签页复用 20 条，每条 5 分钟。新输入会取消上一次未完成的读取，已发出的请求可能
已到达目标网站。需要完全不联网时，请使用纯离线版。

请求省略凭据和来源页面地址，拒绝重定向。粘贴的正文、所选时区、个人计时和
ChatGPT 数据均不会发送。和其他网页请求一样，目标站点可以看到 IP 地址、浏览器请求头
和请求时间等网络信息。匹配在本地进行。社区数据可能延迟或有误，不能确认个人额度。
上次结果只缓存在本页内存，不会自动轮询。主动点击来源链接会在浏览器里打开第三方网站，
适用该站点的隐私政策。

**纯离线版。** `WhenReset-offline.html` 和 `-offline.zip` 扩展已移除公告请求代码，
扩展不申请额外站点权限，换算器的内容安全策略禁止对外连接。合成演示也可离线使用。
反馈问题时请只提供[手工重建的脱敏片段](CONTRIBUTING.md)。
