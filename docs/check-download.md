# Check your download and time labels

[简体中文](#核对下载和时间标签)

Choose one HTML file for the calculator or one ZIP for the Chrome extension.
The offline edition skips public announcement lookups. Download
`SHA256SUMS.txt` from the same [release](https://github.com/Sion612/whenreset/releases)
and put it beside the file before opening the HTML or extracting the ZIP.

## Check one file in PowerShell

Change the first line to the exact file name, then run this in your download
directory. A missing entry, duplicate entry or mismatch stops the check.
A match tells you the bytes agree with that release's list.

```powershell
$file = 'WhenReset-offline.html'
$pattern = '^[a-f0-9]{64}  ' + [regex]::Escape($file) + '$'
$matchesForFile = @(Get-Content -LiteralPath './SHA256SUMS.txt' -ErrorAction Stop |
  Where-Object { $_ -cmatch $pattern })
if ($matchesForFile.Count -ne 1) { throw 'Expected one checksum entry for this file.' }
$actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $file -ErrorAction Stop).Hash
if ($actual -ne $matchesForFile[0].Substring(0, 64)) { throw 'Checksum mismatch.' }
Write-Output "Verified $file"
```

## Check the extension on your own device

1. Follow the [installation steps](../README.md#load-the-extension). Check
   the version in Chrome's extensions page. Enable only one edition at a time.
2. Set the zone to `Asia/Shanghai`. In the calculator, a fictional UTC instant
   of `2027-01-09T16:08:07Z` falls on **January 10 at 00:08** in Shanghai.
   The calculator works independently of the page label.
3. On a supported usage card, look for one added label beside the original
   reset text. Reopening the same window should preserve a relative estimate.
   Switching to a different quota should use that quota's reset. An unlabeled
   card may use an unsupported layout. Check the original notice.
4. If reporting a mismatch, [reconstruct the minimal example](../CONTRIBUTING.md#minimal-adapter-sample)
   with fictional values. Use the [adapter form](https://github.com/Sion612/whenreset/issues/new?template=adapter.md).
   GitHub issues are public. Never paste account details, a page dump, a
   screenshot of your account or private messages.

## 核对下载和时间标签

单文件换算器选 HTML，Chrome 扩展选 ZIP。离线版跳过公开公告查询。
把同一个[发布版本](https://github.com/Sion612/whenreset/releases)中的
`SHA256SUMS.txt` 与下载文件放在一起。在打开 HTML 或解压 ZIP 之前，
将上方 PowerShell 第一行改成实际文件名，在下载目录执行整段命令。
缺少对应记录、同名记录重复或内容不一致都会报错。通过表示文件与该版本列出的校验值一致。

1. 按[安装步骤](../README.zh-CN.md#加载扩展)加载，在 Chrome 扩展管理页核实版本。同一时间只启用一个版本。
2. 把时区设成 `Asia/Shanghai`。用换算器试一下虚构时间 `2027-01-09T16:08:07Z`，
   上海时间应为 **1 月 10 日 00:08**。换算器可以独立运行。
3. 在支持的用量卡片上，原文旁应只增加一条标签。重新打开同一窗口时，
   相对倒计时应延续。切换额度类型后应按新额度重新计算。没有标签时可能是页面结构暂不支持，请以原文为准。
4. 需要反馈时，先用虚构数值[重建最小样本](../README.zh-CN.md#最小脱敏样本)，
   再使用[适配问题表单](https://github.com/Sion612/whenreset/issues/new?template=adapter.md)。
   提交后会公开，切勿贴出账号、原始页面、账户截图或私人消息。
