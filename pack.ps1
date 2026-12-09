# 打包脚本：clean_read_v<版本>.zip
# 用法：powershell -NoProfile -File pack.ps1 -Version 1.0.9
#
# 校验，防止再出现「包内缺文件」被 Chrome Web Store 拒审：
#   1. 打包前：解析 background.js 里引用的 lib/、styles/ 文件，逐一确认存在于源码目录
#   2. 打包后：回读 zip，确认引用文件齐全、且条目名全部为标准正斜杠路径
#      （.NET CreateFromDirectory 在部分机器上会写出反斜杠条目名，商店解析器可能识别不了）

param(
  [Parameter(Mandatory = $true)]
  [string]$Version
)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

# 扩展实际需要的文件/目录（不含演示页、测试、文档、历史 zip）
$payload = @("manifest.json", "background.js", "content.js", "grant.html", "grant.js", "icons", "lib", "styles", "_locales")

# ---- 校验一：background.js 引用的文件必须存在 ----
$bg = Get-Content (Join-Path $root "background.js") -Raw -Encoding UTF8
$refs = [regex]::Matches($bg, '"((?:lib|styles)/[^"]+)"') |
  ForEach-Object { $_.Groups[1].Value } | Select-Object -Unique
if (-not $refs) { throw "未能从 background.js 解析出任何 lib/styles 引用，请检查正则" }

$missing = @($refs | Where-Object {
  -not (Test-Path (Join-Path $root ($_ -replace '/', '\')))
})
if ($missing.Count -gt 0) {
  throw "background.js 引用了不存在的文件：`n  $($missing -join "`n  ")"
}

# ---- 校验：manifest 版本号与参数一致 ----
$manifest = Get-Content (Join-Path $root "manifest.json") -Raw -Encoding UTF8 | ConvertFrom-Json
if ($manifest.version -ne $Version) {
  throw "manifest.json 版本号 ($($manifest.version)) 与参数 -$Version 不一致，请先同步"
}

# ---- 打包：先复制到临时目录，再逐条目写入 zip，条目名强制正斜杠 ----
$zipPath = Join-Path $root ("clean_read_v{0}.zip" -f $Version)
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }

$tmp = Join-Path $env:TEMP ("cleanread_pack_" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
  foreach ($p in $payload) {
    Copy-Item (Join-Path $root $p) (Join-Path $tmp $p) -Recurse -Force
  }
  $relFiles = Get-ChildItem $tmp -Recurse -File |
    ForEach-Object { $_.FullName.Substring($tmp.Length + 1) }

  Add-Type -AssemblyName System.IO.Compression
  $fs = [System.IO.File]::Open($zipPath, [System.IO.FileMode]::Create)
  $archive = New-Object System.IO.Compression.ZipArchive($fs, [System.IO.Compression.ZipArchiveMode]::Create)
  try {
    foreach ($f in $relFiles) {
      $entry = $archive.CreateEntry(($f -replace '\\', '/'), [System.IO.Compression.CompressionLevel]::Optimal)
      $stream = $entry.Open()
      $bytes = [System.IO.File]::ReadAllBytes((Join-Path $tmp $f))
      $stream.Write($bytes, 0, $bytes.Length)
      $stream.Dispose()
    }
  } finally {
    $archive.Dispose()
    $fs.Dispose()
  }
} finally {
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

# ---- 校验二：回读 zip，确认引用文件齐全、条目名为标准正斜杠路径 ----
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
try {
  $entries = @($archive.Entries | ForEach-Object { $_.FullName })
  $backslash = @($entries | Where-Object { $_ -like '*\*' })
  if ($backslash.Count -gt 0) {
    throw "zip 条目名含反斜杠（非标准）：`n  $($backslash -join "`n  ")"
  }
  $stillMissing = @($refs | Where-Object { $entries -notcontains $_ })
  if ($stillMissing.Count -gt 0) {
    throw "zip 包内缺少文件：`n  $($stillMissing -join "`n  ")"
  }
  # 语言包必须齐全：manifest 用 __MSG__ 引用，缺一个商店就会解析失败
  $localeFiles = @("_locales/zh_CN/messages.json", "_locales/en/messages.json")
  $localeMissing = @($localeFiles | Where-Object { $entries -notcontains $_ })
  if ($localeMissing.Count -gt 0) {
    throw "zip 包内缺少语言包：`n  $($localeMissing -join "`n  ")"
  }
  Write-Host ("OK: {0} 个条目，background.js 引用的 {1} 个文件全部在包内，中英语言包齐全，路径均为标准正斜杠" -f $entries.Count, $refs.Count)
} finally {
  $archive.Dispose()
}

Write-Host $zipPath

