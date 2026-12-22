$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$hookScript = (Join-Path $scriptDir 'wb_user_prompt_submit.mjs') -replace '\\', '/'
$settingsPath = Join-Path $env:USERPROFILE '.workbuddy\settings.json'
$backupPath = Join-Path $env:USERPROFILE '.workbuddy\settings.json.askfirst.bak'
$hookCommand = "node `"$hookScript`""

if (-not (Test-Path $hookScript)) { throw "未找到 WorkBuddy 插件脚本：$hookScript" }
if (-not (Test-Path $settingsPath)) { throw "未找到 WorkBuddy 配置文件：$settingsPath（请先安装并启动过一次 WorkBuddy）" }

if (-not (Test-Path $backupPath)) {
    Copy-Item -LiteralPath $settingsPath -Destination $backupPath -Force
    Write-Output "已备份原配置到：$backupPath"
}

$raw = Get-Content -LiteralPath $settingsPath -Raw -Encoding UTF8
$cfg = $raw | ConvertFrom-Json -AsHashtable

if (-not $cfg.ContainsKey('hooks') -or $null -eq $cfg['hooks']) { $cfg['hooks'] = [ordered]@{} }
$hooksDict = $cfg['hooks']
if (-not $hooksDict.Contains('UserPromptSubmit') -or $null -eq $hooksDict['UserPromptSubmit']) {
    $hooksDict['UserPromptSubmit'] = @()
}

$filtered = @()
foreach ($entry in @($hooksDict['UserPromptSubmit'])) {
    $entryJson = $entry | ConvertTo-Json -Depth 10 -Compress
    if ($entryJson -notlike '*wb_user_prompt_submit.mjs*') { $filtered += $entry }
}

$filtered += [ordered]@{
    hooks = @(
        [ordered]@{
            type    = 'command'
            command = $hookCommand
            timeout = 5
        }
    )
}
$hooksDict['UserPromptSubmit'] = $filtered

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($settingsPath, ($cfg | ConvertTo-Json -Depth 30) + "`n", $utf8NoBom)
$null = (Get-Content -LiteralPath $settingsPath -Raw -Encoding UTF8) | ConvertFrom-Json
Write-Output "安装完成！已写入：$settingsPath"
Write-Output "重启 WorkBuddy 后生效，请不要删除或移动当前解压目录。"
