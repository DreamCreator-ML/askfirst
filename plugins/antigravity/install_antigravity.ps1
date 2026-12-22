$ErrorActionPreference = 'Stop'

$srcDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$targetDir = Join-Path $env:USERPROFILE '.gemini\config\plugins\askfirst'

if (Test-Path $targetDir) {
    Remove-Item -LiteralPath $targetDir -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $targetDir | Out-Null

foreach ($item in @('plugin.json', 'hooks.json', 'router_standalone.mjs', 'scripts', 'core', 'models', 'runtime', 'LICENSE', 'README.md')) {
    $src = Join-Path $srcDir $item
    if (Test-Path $src) {
        Copy-Item -LiteralPath $src -Destination (Join-Path $targetDir $item) -Recurse -Force
    }
}

Write-Output "安装完成！已复制到：$targetDir"
Write-Output "请在 Antigravity 的 Plugins 里确认 askfirst 已开启，然后新开对话即可生效。"
