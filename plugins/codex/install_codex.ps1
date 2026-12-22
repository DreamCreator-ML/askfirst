$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$hookScript = (Join-Path $scriptDir 'codex_user_prompt_submit.mjs') -replace '\\', '/'
if (-not (Test-Path $hookScript)) {
    throw "未找到 Codex 插件脚本：$hookScript"
}

$codexHome = Join-Path $env:USERPROFILE '.codex'
if (-not (Test-Path $codexHome)) {
    throw "未找到 Codex 配置目录：$codexHome（请先安装并运行过一次 Codex）"
}

$hooksPath = Join-Path $codexHome 'hooks.json'
$marker = 'codex_user_prompt_submit.mjs'
$command = "node `"$hookScript`""
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$root = [ordered]@{}
if (Test-Path $hooksPath) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $backupPath = "$hooksPath.bak-$stamp"
    Copy-Item -Force $hooksPath $backupPath
    Write-Output "已备份原配置到：$backupPath"
    $raw = [System.IO.File]::ReadAllText($hooksPath, $utf8NoBom).Trim()
    if ($raw.Length -gt 0) {
        $parsed = $raw | ConvertFrom-Json -AsHashtable
        if ($parsed -is [System.Collections.IDictionary]) { $root = $parsed }
    }
}

if (-not $root.Contains('hooks') -or -not ($root['hooks'] -is [System.Collections.IDictionary])) {
    $root['hooks'] = [ordered]@{}
}

$existingList = @()
if ($root['hooks'].Contains('UserPromptSubmit') -and $root['hooks']['UserPromptSubmit']) {
    foreach ($entry in @($root['hooks']['UserPromptSubmit'])) {
        $containsOurs = $false
        if ($entry -is [System.Collections.IDictionary] -and $entry.Contains('hooks')) {
            foreach ($h in @($entry['hooks'])) {
                if ($h -is [System.Collections.IDictionary] -and $h['command'] -and ($h['command'].ToString() -like "*$marker*")) {
                    $containsOurs = $true
                }
            }
        }
        if (-not $containsOurs) { $existingList += $entry }
    }
}

$askfirstEntry = [ordered]@{
    matcher = '.*'
    hooks   = @(
        [ordered]@{
            type    = 'command'
            command = $command
            timeout = 5
        }
    )
}

$root['hooks']['UserPromptSubmit'] = @($existingList) + @($askfirstEntry)
$json = $root | ConvertTo-Json -Depth 12
[System.IO.File]::WriteAllText($hooksPath, $json + "`n", $utf8NoBom)

Write-Output "安装完成！已写入：$hooksPath"
Write-Output "重启 Codex 后生效，请不要删除或移动当前解压目录。"
