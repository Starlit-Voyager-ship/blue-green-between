# 冒烟测试：headless Chrome 打开 index.html → 截图 → 抓控制台
# 依据：AGENTS.md·§2 怎么跑 = 「跑测试 <待填：至少要有冒烟脚本>」→ 本脚本就是那个脚本
# 依据：docs/team/实现.md·B 类第 2 条 = 必须用 Start-Process -Wait -NoNewWindow -RedirectStandardError，
#        且加 --enable-logging=stderr --v=0（直接调用 + 管道捕获会丢日志）
# 判定：控制台日志里出现 SEVERE|Uncaught|TypeError|CORS → exit 1；否则 exit 0

param(
    [string]$Query = '',
    [string]$Shot = 'docs/shots/smoke.png',
    [int]$Width = 1440,
    [int]$Height = 900,
    [int]$BudgetMs = 9000,
    # 量真实耗时的自检（?selftest=1）不能开虚拟时钟，否则 performance.now() 被冻住、耗时全是 0
    [switch]$NoVirtualTime
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$indexPath = Join-Path $root 'index.html'
if (-not (Test-Path $indexPath)) { Write-Error "找不到 $indexPath"; exit 1 }

$bundle = Join-Path $root 'dist\bundle.js'
if (-not (Test-Path $bundle)) { Write-Error "找不到 dist/bundle.js：先跑 tools/build.ps1"; exit 1 }

$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
if (-not (Test-Path $chrome)) {
    $chrome = 'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe'
}
if (-not (Test-Path $chrome)) { Write-Error '找不到 Chrome：请安装 Chrome 或改脚本里的路径'; exit 1 }

$shotPath = Join-Path $root $Shot
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $shotPath) | Out-Null
if (Test-Path $shotPath) { Remove-Item $shotPath -Force }

$uri = ([System.Uri]$indexPath).AbsoluteUri
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$errLog = Join-Path $root "docs/shots/chrome-console-$stamp.log"
$outLog = Join-Path $root "docs/shots/chrome-stdout-$stamp.log"

$chromeArgs = @(
    '--headless=new',
    '--disable-gpu',
    '--enable-unsafe-swiftshader',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    "--window-size=$Width,$Height",
    '--enable-logging=stderr',
    '--v=0',
    "--screenshot=$shotPath"
)
if (-not $NoVirtualTime) { $chromeArgs += "--virtual-time-budget=$BudgetMs" }
$chromeArgs += "$uri$Query"

Write-Host "[smoke] chrome $($chromeArgs -join ' ')"
$p = Start-Process -FilePath $chrome -ArgumentList $chromeArgs -Wait -PassThru -NoNewWindow `
    -RedirectStandardError $errLog -RedirectStandardOutput $outLog
Write-Host "[smoke] chrome exit = $($p.ExitCode)"

if (-not (Test-Path $shotPath)) {
    Write-Host '[smoke] FAIL 没有生成截图（页面可能没渲染出来）'
    Get-Content $errLog -Tail 40 -ErrorAction SilentlyContinue
    exit 1
}
$shotSize = (Get-Item $shotPath).Length
Write-Host "[smoke] 截图 $Shot = $([math]::Round($shotSize / 1KB, 1)) KB"

$bad = Select-String -Path $errLog, $outLog -Pattern 'SEVERE|Uncaught|TypeError|CORS' -AllMatches -ErrorAction SilentlyContinue
if ($bad) {
    Write-Host "[smoke] FAIL 控制台命中 $(@($bad).Count) 行："
    $bad | ForEach-Object { Write-Host ("  " + $_.Line) }
    exit 1
}

Write-Host '[smoke] 控制台断言通过：SEVERE|Uncaught|TypeError|CORS 零匹配'
Select-String -Path $errLog -Pattern '\[app\] ready|\[metrics\]' | ForEach-Object { Write-Host ("  " + $_.Line) }
Write-Host "[smoke] PASS  exit 0"
exit 0