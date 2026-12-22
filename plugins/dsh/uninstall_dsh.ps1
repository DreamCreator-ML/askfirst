$ErrorActionPreference = 'Stop'

$profilesRoot = Join-Path $env:USERPROFILE '.dsh\profiles'
$targetProfiles = @('desktop', 'headless')
$markerStart = '# >>> askfirst >>>'
$markerEnd = '# <<< askfirst <<<'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

foreach ($prof in $targetProfiles) {
    $patchFile = Join-Path $profilesRoot "$prof\cordis.patch.yml"
    if (-not (Test-Path $patchFile)) { continue }
    $raw = Get-Content -LiteralPath $patchFile -Raw -Encoding UTF8
    if ($raw -like "*$markerStart*" -and $raw -like "*$markerEnd*") {
        $pattern = "(?s)\r?\n?$([regex]::Escape($markerStart)).*?$([regex]::Escape($markerEnd))\r?\n?"
        $updated = [regex]::Replace($raw, $pattern, "`n").TrimEnd() + "`n"
        if ($updated.Trim() -eq '' -or ($updated -split "\r?\n" | Where-Object { $_ -notmatch '^\s*#' -and $_.Trim() -ne '' }).Count -eq 0) {
            $updated = $updated.TrimEnd() + "`n[]`n"
        }
        [System.IO.File]::WriteAllText($patchFile, $updated, $utf8NoBom)
        Write-Output "已从 $patchFile 移除问准插件"
    } else {
        Write-Output "未在 $patchFile 中找到问准插件配置"
    }
}
Write-Output "卸载完成，重启 DSH 后生效。"
