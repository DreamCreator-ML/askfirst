$ErrorActionPreference = 'Stop'

$targetDir = Join-Path $env:USERPROFILE '.gemini\config\plugins\askfirst'
if (Test-Path $targetDir) {
    Remove-Item -LiteralPath $targetDir -Recurse -Force
    Write-Output "已卸载问准 Antigravity 插件：$targetDir"
} else {
    Write-Output "未找到已安装的问准插件目录，无需卸载。"
}
