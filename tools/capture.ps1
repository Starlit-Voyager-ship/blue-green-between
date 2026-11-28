# 证据截图：一次跑 7 张（总平 / 剖面 / 人视 / 夜间 / 极值 / 1024×640 窄屏 / P05 拉满）
# 用法：powershell.exe -File tools\capture.ps1            ← 默认走真 GPU（D3D11，有阴影）
#       powershell.exe -File tools\capture.ps1 -Software  ← 没有显卡/显卡不可用的机器复现（SwiftShader，无阴影）
# 说明：截图参数走 URL 查询串（index.html 里由 main.js 的 readQuery/applyPreset 解析），不引入额外交互
# 依据：docs/team/实现.md·B 类 = headless 默认 --disable-gpu 走 SwiftShader，证据图会没有阴影，不代表真机没显卡

param(
    [switch]$Software
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$indexPath = Join-Path $root 'index.html'
$uri = ([System.Uri]$indexPath).AbsoluteUri
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
if (-not (Test-Path $chrome)) { $chrome = 'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe' }
if (-not (Test-Path $chrome)) { Write-Error '找不到 Chrome'; exit 1 }

$shots = @(
    @{ name = '01-plan.png';      query = '?view=plan';                         w = 1440; h = 900; desc = '总平俯视' },
    @{ name = '02-section.png';   query = '?view=section&labels=1';             w = 1440; h = 900; desc = '剖面剖切（三层标注）' },
    @{ name = '03-walk.png';      query = '?view=walk';                         w = 1440; h = 900; desc = '人视漫游' },
    @{ name = '04-night.png';     query = '?view=plan&set=clockHour:21.5';      w = 1440; h = 900; desc = '夜间' },
    @{ name = '05-extreme.png';   query = '?preset=extreme&view=plan';          w = 1440; h = 900; desc = '参数拉到极值' },
    @{ name = '06-compact.png';   query = '?view=plan';                         w = 1024; h = 640; desc = '1024×640 窄屏（抽屉式面板 + 面积不隐藏）' },
    @{ name = '07-p05max.png';    query = '?view=plan&set=treeDensity:10';      w = 1440; h = 900; desc = 'P05 拉满（降级态实例上限 300）' }
)

$outDir = Join-Path $root 'docs/shots'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

# 真 GPU 默认：--headless=new 下不加 --disable-gpu 才会走 D3D11，阴影/水面反射才正常（实测 RTX 4070，degraded=false）
$gpuArgs = @('--use-angle=d3d11')
if ($Software) { $gpuArgs = @('--disable-gpu', '--enable-unsafe-swiftshader') }
Write-Host ("[capture] 渲染模式：{0}" -f $(if ($Software) { '软件光栅（SwiftShader，无阴影）' } else { '真 GPU（--use-angle=d3d11）' }))

foreach ($s in $shots) {
    $shotPath = Join-Path $outDir $s.name
    if (Test-Path $shotPath) { Remove-Item $shotPath -Force }
    $errLog = Join-Path $outDir ("console-" + $s.name.Replace('.png', '') + '.log')
    $chromeArgs = @(
        '--headless=new', '--hide-scrollbars',
        '--no-first-run', '--no-default-browser-check',
        "--window-size=$($s.w),$($s.h)", '--virtual-time-budget=9000',
        '--enable-logging=stderr', '--v=0',
        "--screenshot=$shotPath", "$uri$($s.query)"
    ) + $gpuArgs
    Start-Process -FilePath $chrome -ArgumentList $chromeArgs -Wait -NoNewWindow `
        -RedirectStandardError $errLog -RedirectStandardOutput (Join-Path $outDir "stdout-$($s.name).txt") | Out-Null
    if (Test-Path $shotPath) {
        $kb = [math]::Round((Get-Item $shotPath).Length / 1KB, 1)
        Write-Host ("[shot] {0}  {1}  {2} KB  ({3})" -f $s.name, "$($s.w)x$($s.h)", $kb, $s.desc)
    } else {
        Write-Host ("[shot] {0}  失败：没有生成文件（看 {1}）" -f $s.name, $errLog)
    }
}
exit 0