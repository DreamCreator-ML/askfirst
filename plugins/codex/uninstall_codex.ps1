$ErrorActionPreference = 'Stop'

$hooksPath = Join-Path $env:USERPROFILE '.codex\hooks.json'
if (-not (Test-Path $hooksPath)) {
    Write-Output "未找到 $hooksPath，无需卸载。"
    exit 0
}
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$raw = [System.IO.File]::ReadAllText($hooksPath, $utf8NoBom).Trim()
if (-not $raw) { exit 0 }
$root = $raw | ConvertFrom-Json -AsHashtable
if ($root.Contains('hooks') -and $root['hooks'] -is [System.Collections.IDictionary] -and $root['hooks'].Contains('UserPromptSubmit')) {
    $kept = @()
    foreach ($entry in @($root['hooks']['UserPromptSubmit'])) {
        $s = $entry | ConvertTo-Json -Depth 10 -Compress
        if ($s -notlike '*codex_user_prompt_submit.mjs*') { $kept += $entry }
    }
    $root['hooks']['UserPromptSubmit'] = $kept
    [System.IO.File]::WriteAllText($hooksPath, ($root | ConvertTo-Json -Depth 12) + "`n", $utf8NoBom)
}
Write-Output "已从 $hooksPath 移除问准插件，重启 Codex 后生效。"
