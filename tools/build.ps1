# 一条命令出包：src/main.js → dist/bundle.js（IIFE 单文件，file:// 双击可跑）
# 依据：AGENTS.md·§3 打包 = three.js 必须本地化并用 IIFE（esbuild --bundle --format=iife）
# 依据：docs/team/实现.md·B 类第 1 条 = 依赖装项目根，pnpm-workspace.yaml 里白名单 esbuild

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    # node 优先用 PATH 里的，没有就用本机 DSH 自带的（兜底）
    $node = (Get-Command node -ErrorAction SilentlyContinue).Source
    if (-not $node) {
        $fallback = 'C:\Users\yansh\.dsh\plugins\.tools\node\node-v22.23.2-win-x64\node.exe'
        if (Test-Path $fallback) { $node = $fallback }
    }
    if (-not $node) { throw '找不到 node.exe：请安装 Node.js 或把它加进 PATH' }

    $esbuild = Join-Path $root 'node_modules\esbuild\bin\esbuild'
    if (-not (Test-Path $esbuild)) {
        throw "找不到 esbuild（$esbuild）。先在项目根执行：pnpm install（配置见 pnpm-workspace.yaml）"
    }

    New-Item -ItemType Directory -Force -Path (Join-Path $root 'dist') | Out-Null

    # 许可证横幅（Y9b）：three.js 是 MIT，打包产物必须随附版权与许可声明。
    # --minify 会把三条源码里的注释压掉，所以这里用 --banner:js 显式补回，再加 --legal-comments=inline
    # 保留依赖里自带的 @license 块。
    # 用 node 读版本号：PS 5.1 的 Get-Content 默认按 GBK 解码，UTF-8 的 package.json 会解析失败
    $threeVer = (& $node -p "require('./package.json').dependencies.three").Trim()
    $banner = "/*! three.js $threeVer | MIT License | Copyright 2010-2025 three.js authors | https://github.com/mrdoob/three.js/blob/dev/LICENSE */"

    & $node $esbuild 'src/main.js' '--bundle' '--format=iife' '--minify' '--target=chrome100' '--legal-comments=inline' "--banner:js=$banner" '--outfile=dist/bundle.js'
    if ($LASTEXITCODE -ne 0) { throw "esbuild 打包失败，退出码 $LASTEXITCODE" }

    $file = Get-Item (Join-Path $root 'dist\bundle.js')
    'OK  dist/bundle.js = {0:N1} KB' -f ($file.Length / 1KB)
    # 断言：产物里必须能查到 MIT 声明，查不到就是构建配置退化了
    if (-not (Select-String -Path $file.FullName -Pattern 'MIT License' -Quiet)) {
        throw '产物里没有 license banner：检查 build.ps1 的 --banner:js'
    }
    $head = (Get-Content $file.FullName -TotalCount 1)
    'OK  license banner = {0}' -f $head.Substring(0, [Math]::Min(120, $head.Length))
    exit 0
}
catch {
    Write-Error "构建失败：$($_.Exception.Message)"
    exit 1
}
finally {
    Pop-Location
}