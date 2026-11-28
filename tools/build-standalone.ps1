# 单文件版：index.html + dist/bundle.js → dist/standalone.html（一个文件就能双击 / 发微信 / 传 GitHub Pages）
# 用法：powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools\build-standalone.ps1
#       ... -Verify     连同证据一起出（截图 + 控制台断言 + 拷到 %TEMP% 只有这一个文件时复跑）
#       ... -SkipBuild  复用现有 dist/bundle.js（bundle 已是最新时省时间）
# 依据：AGENTS.md·§2.1 = dist/bundle.js 必须随代码交付；本脚本只多出一种「单文件形态」，原形态一行不动
# 依据：docs/team/实现.md·B 类 = headless 抓日志必须 Start-Process -Wait -NoNewWindow -RedirectStandardError
#        + --enable-logging=stderr --v=0（直接调用 + 管道捕获会丢日志）

param(
    [switch]$Verify,
    [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    $indexPath = Join-Path $root 'index.html'
    $bundlePath = Join-Path $root 'dist\bundle.js'
    $outPath = Join-Path $root 'dist\standalone.html'

    # ① 先出 bundle（standalone 只是它的另一层外壳，不另做一套构建）
    if (-not $SkipBuild) {
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'tools\build.ps1')
        if ($LASTEXITCODE -ne 0) { throw "build.ps1 失败，退出码 $LASTEXITCODE" }
    }
    if (-not (Test-Path $bundlePath)) { throw "找不到 $bundlePath：先跑 tools/build.ps1" }

    # ② 读原文件：必须显式指定 UTF-8，PS 5.1 的 Get-Content 默认按 GBK 解码，中文会烂
    $html = [System.IO.File]::ReadAllText($indexPath, [System.Text.Encoding]::UTF8)
    $js = [System.IO.File]::ReadAllText($bundlePath, [System.Text.Encoding]::UTF8)
    $bundleKB = (Get-Item $bundlePath).Length / 1KB

    # ③ 内联转义（最关键的一步）：HTML 解析器在 script 数据里一遇到 </script 就当场闭合标签，
    #    它后面的 bundle 会掉到 body 里变成正文 → 白屏。JS 里 <\/ 与 </ 等价（字符串里 \/ 就是 /），
    #    所以替换是语义安全的。
    $jsInline = [regex]::Replace($js, '</script', '<\/script', 'IgnoreCase')
    $kmOpen = ([regex]::Matches($jsInline, '<!--')).Count
    if ($kmOpen -gt 0) {
        throw "bundle 里有 $kmOpen 处 <!--：内联进 <script> 会被当注释开头，需逐条确认后再处理（本脚本不猜）"
    }
    if ($jsInline.Length -lt $js.Length) { throw '内联转义把内容缩短了：转义逻辑异常，停止' }

    # ④ 拼文件：把那行外部引用换成内联脚本；样式沿用 index.html 里的内联 CSS
    $needle = '<script src="dist/bundle.js"></script>'
    $hits = ([regex]::Matches($html, [regex]::Escape($needle))).Count
    if ($hits -ne 1) {
        throw "index.html 里找到 $hits 处 <script src=`"dist/bundle.js`">（应为 1 处）：index.html 改过就同步改本脚本"
    }
    $stamp = Get-Date -Format 'yyyy-MM-dd HH:mm'
    $marker = "<!-- 单文件版：$stamp 由 tools/build-standalone.ps1 生成；bundle 已内联，不需要 dist/bundle.js -->"
    # 注释只能放在 <!DOCTYPE html> 之后：放它前面会让浏览器进怪异模式（quirks mode）
    $html = $html.Replace('<!DOCTYPE html>', "<!DOCTYPE html>`r`n$marker")
    $out = $html.Replace($needle, "<script>`r`n$jsInline`r`n</script>")

    # 不写 BOM：HTML 靠 <meta charset> 认编码，BOM 反而可能被某些解析器当正文
    [System.IO.File]::WriteAllText($outPath, $out, (New-Object System.Text.UTF8Encoding($false)))

    # ⑤ 自检：不能有外部脚本引用，不能有联网地址（注释里的许可声明、createElementNS 的命名空间常量除外）
    $final = [System.IO.File]::ReadAllText($outPath, [System.Text.Encoding]::UTF8)
    $outKB = (Get-Item $outPath).Length / 1KB

    $extSrc = ([regex]::Matches($final, '<script\s[^>]*\bsrc\s*=', 'IgnoreCase')).Count
    if ($extSrc -gt 0) { throw "自检失败：还有 $extSrc 处 <script ... src=> 外部脚本引用" }

    # 白名单：①three 的 MIT 许可横幅（必须留，AGENTS.md §2.1）；
    #         ②http://www.w3.org/1999/xhtml，是 three 里 document.createElementNS 的命名空间字面量，
    #           只当字符串用、不会发起任何请求（bundle 原样如此，不许为了自检好看去改 bundle）
    $allow = @(
        '^https://github\.com/mrdoob/three\.js/blob/dev/LICENSE$',
        '^http://www\.w3\.org/1999/xhtml$'
    )
    # 注释内判定：取匹配位置往前最近的 /* 和 */，前者更近就落在块注释里（JS 块注释不嵌套，够用）。
    # 不用「先删注释再数」那种写法：minified 代码里字符串/正则含 /* 时会把大段代码误删，数出来反而不准
    function Test-InBlockComment {
        param([string]$Text, [int]$Index)
        $open = $Text.LastIndexOf('/*', $Index)
        $close = $Text.LastIndexOf('*/', $Index)
        return ($open -ge 0 -and $open -gt $close)
    }

    $urls = [regex]::Matches($final, 'https?://[^\s"'')<>]*')
    $bad = @()
    $codeUrls = @()
    $urlReport = @()
    $idx = 0
    foreach ($m in $urls) {
        $idx += 1
        $okUrl = $false
        foreach ($p in $allow) { if ($m.Value -match $p) { $okUrl = $true } }
        if (-not $okUrl) { $bad += $m.Value }
        $isComment = Test-InBlockComment -Text $final -Index $m.Index
        if (-not $isComment) { $codeUrls += $m.Value }
        $ctxStart = [Math]::Max(0, $m.Index - 36)
        $ctx = ($final.Substring($ctxStart, [Math]::Min(84, $final.Length - $ctxStart)) -replace '\s+', ' ')
        $urlReport += ('    第 {0} 处（{1}）：…{2}…' -f $idx, $(if ($isComment) { '注释里' } else { '代码字符串' }), $ctx)
    }
    if ($bad.Count -gt 0) { throw ("自检失败：$($bad.Count) 处非白名单联网地址：" + (($bad | Select-Object -Unique) -join ' | ')) }
    # 「注释除外」的硬判据：既不在注释里、又不是白名单常量的，必须为 0
    $hardBad = @($codeUrls | Where-Object { $_ -notmatch '^http://www\.w3\.org/1999/xhtml$' })
    if ($hardBad.Count -gt 0) { throw ("自检失败：代码里有 $($hardBad.Count) 处联网地址：" + ($hardBad -join ' | ')) }

    'OK  dist/standalone.html = {0:N1} KB（内联的 bundle = {1:N1} KB）' -f $outKB, $bundleKB
    'OK  自检 <script src= 共 {0} 处（要求 0）；https?:// 共 {1} 处，注释外 {2} 处' -f $extSrc, $urls.Count, $codeUrls.Count
    $urlReport | ForEach-Object { $_ }
    if ($outKB -ge 900) { 'WARN 体积 {0:N1} KB 已超 900 KB 目标' -f $outKB }

    # ⑥ -Verify：真渲染一遍再交（只看“文件生成成功”不算数）
    if ($Verify) {
        $chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
        if (-not (Test-Path $chrome)) { $chrome = 'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe' }
        if (-not (Test-Path $chrome)) { throw '找不到 Chrome：请安装 Chrome 或改本脚本里的路径' }
        $shots = Join-Path $root 'docs\shots'
        New-Item -ItemType Directory -Force -Path $shots | Out-Null

        function Invoke-Shot {
            param([string]$File, [string]$ShotName, [string]$Query, [string[]]$ExtraArgs)
            $uri = ([System.Uri]$File).AbsoluteUri
            $shot = Join-Path $shots $ShotName
            $base = $ShotName.Replace('.png', '')
            $errLog = Join-Path $shots ($base + '-console.log')
            $outLog = Join-Path $shots ($base + '-stdout.log')
            if (Test-Path $shot) { Remove-Item $shot -Force }
            # 真 GPU：headless 下不加 --disable-gpu 才走 D3D11（同 tools/capture.ps1）
            $chromeArgs = @(
                '--headless=new', '--use-angle=d3d11', '--hide-scrollbars',
                '--no-first-run', '--no-default-browser-check',
                '--window-size=1440,900', '--virtual-time-budget=9000',
                '--enable-logging=stderr', '--v=0',
                "--screenshot=$shot"
            ) + $ExtraArgs + @("$uri$Query")
            Start-Process -FilePath $chrome -ArgumentList $chromeArgs -Wait -NoNewWindow `
                -RedirectStandardError $errLog -RedirectStandardOutput $outLog | Out-Null
            if (-not (Test-Path $shot)) { throw "没有生成截图 $shot（看 $errLog）" }
            $badLines = Select-String -Path $errLog, $outLog -Pattern 'SEVERE|Uncaught|TypeError|CORS' -AllMatches -ErrorAction SilentlyContinue
            if ($badLines) {
                $sample = ($badLines | Select-Object -First 3 | ForEach-Object { $_.Line }) -join ' /// '
                throw ("控制台命中 $(@($badLines).Count) 行硬错误（看 $errLog）：$sample")
            }
            Write-Host ('[shot]   {0}  {1:N1} KB  控制台 SEVERE|Uncaught|TypeError|CORS 零匹配' -f $ShotName, ((Get-Item $shot).Length / 1KB))
            return @{ shot = $shot; log = $errLog; out = $outLog }
        }

        $r1 = Invoke-Shot -File $outPath -ShotName 'standalone.png' -Query '' -ExtraArgs @()

        # 单文件到底单不单：拷到 %TEMP% 下一个空目录，目录里只有它一个文件，再打开一次
        $tmpDir = Join-Path $env:TEMP 'share-test'
        if ($tmpDir -notlike '*\share-test') { throw "临时目录路径异常，不敢删：$tmpDir" }
        if (Test-Path $tmpDir) { Remove-Item -LiteralPath $tmpDir -Recurse -Force }
        New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null
        $tmpHtml = Join-Path $tmpDir 'standalone.html'
        Copy-Item -LiteralPath $outPath -Destination $tmpHtml -Force
        Write-Host ('[isolation] {0} 里只有 {1} 个文件：{2}' -f $tmpDir, @(Get-ChildItem $tmpDir).Count, ((Get-ChildItem $tmpDir).Name -join ','))
        if (@(Get-ChildItem $tmpDir).Count -ne 1) { throw '隔离目录里不止一个文件，隔离测试无效' }

        # ?selftest=1：boot 时同步跑 50 次参数变更（含几何重建）+ 10 次视角连点，等效「拖滑块」
        # --proxy-server=127.0.0.1:1 把所有网络请求指向死端口：真断网也能画，才算不依赖网络
        $r2 = Invoke-Shot -File $tmpHtml -ShotName 'standalone-temp.png' -Query '?selftest=1' `
            -ExtraArgs @('--proxy-server=127.0.0.1:1')

        $dragOk = Select-String -Path $r2.log, $r2.out -Pattern '"drags":50' -Quiet -ErrorAction SilentlyContinue
        if (-not $dragOk) { throw ('隔离复跑没抓到 [selftest] 的 "drags":50（看 {0}）：滑块联动没验证到' -f $r2.log) }
        Write-Host '[isolation] 抓到 [selftest] drags:50 → 50 次参数变更（地形/植被/家具重建）全部跑通'
        Select-String -Path $r2.log, $r2.out -Pattern '\[selftest\]|\[app\] ready' -ErrorAction SilentlyContinue |
            Select-Object -First 3 | ForEach-Object { Write-Host ('  ' + $_.Line.Substring(0, [Math]::Min(180, $_.Line.Length))) }
    }

    exit 0
}
catch {
    Write-Error "单文件打包失败：$($_.Exception.Message)"
    exit 1
}
finally {
    Pop-Location
}