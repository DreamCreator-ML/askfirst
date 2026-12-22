$ErrorActionPreference = 'Stop'

$settingsPath = Join-Path $env:USERPROFILE '.workbuddy\settings.json'
if (-not (Test-Path $settingsPath)) {
    Write-Output "未找到 $settingsPath，无需卸载。"
    exit 0
}
$raw = Get-Content -LiteralPath $settingsPath -Raw -Encoding UTF8
$cfg = $raw | ConvertFrom-Json -AsHashtable
if ($cfg.ContainsKey('hooks') -and $cfg['hooks'] -is [System.Collections.IDictionary] -and $cfg['hooks'].Contains('UserPromptSubmit')) {
    $kept = @()
    foreach ($entry in @($cfg['hooks']['UserPromptSubmit'])) {
        $s = $entry | ConvertTo-Json -Depth 10 -Compress
        if ($s -notlike '*wb_user_prompt_submit.mjs*') { $kept += $entry }
    }
    $cfg['hooks']['UserPromptSubmit'] = $kept
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($settingsPath, ($cfg | ConvertTo-Json -Depth 30) + "`n", $utf8NoBom)
}
Write-Output "已从 $settingsPath 移除问准插件，重启 WorkBuddy 后生效。"
