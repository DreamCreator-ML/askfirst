$ErrorActionPreference='Stop'
$hookTool=Join-Path $PSScriptRoot 'core\install-hook.mjs'
if (-not (Test-Path -LiteralPath $hookTool)) {throw '请完整解压对应的 Release 插件包'}
& node $hookTool workbuddy uninstall
if ($LASTEXITCODE -ne 0) {throw '问准配置未完成，请核对上面的提示。'}
