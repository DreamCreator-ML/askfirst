$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$pluginPath = (Join-Path $scriptDir 'index.mjs') -replace '\\', '/'
if (-not (Test-Path $pluginPath)) {
    throw "未找到插件入口文件：$pluginPath"
}

$pluginPath = $pluginPath.Replace("'", "''")
$profilesRoot = Join-Path $env:USERPROFILE '.dsh\profiles'
if (-not (Test-Path $profilesRoot)) {
    throw "未找到 DSH 配置目录：$profilesRoot（请先安装并至少启动过一次 DSH）"
}

$targetProfiles = @('desktop', 'headless')
$markerStart = '# >>> askfirst >>>'
$markerEnd = '# <<< askfirst <<<'
$insertBlock = @"
$markerStart
- insert:
    - id: askfirst
      name: '$pluginPath'
$markerEnd
"@
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$installedCount = 0

foreach ($prof in $targetProfiles) {
    $patchFile = Join-Path $profilesRoot "$prof\cordis.patch.yml"
    if (-not (Test-Path $patchFile)) {
        Write-Output "跳过不存在的配置：$patchFile"
        continue
    }

    $backupFile = "$patchFile.askfirst.bak"
    if (-not (Test-Path $backupFile)) {
        Copy-Item -LiteralPath $patchFile -Destination $backupFile -Force
    }

    $raw = [System.IO.File]::ReadAllText($patchFile,[Text.UTF8Encoding]::new($false,$true))
    if (($raw.Contains($markerStart) -xor $raw.Contains($markerEnd))) {throw "配置中的问准标记不完整：$patchFile"}
    if ($raw -like "*$markerStart*" -and $raw -like "*$markerEnd*") {
        $pattern = "(?s)$([regex]::Escape($markerStart)).*?$([regex]::Escape($markerEnd))"
        $updated = [regex]::Replace($raw, $pattern, $insertBlock.TrimEnd().Replace('$','$$'))
    } elseif (-not $raw.Trim() -or $raw.Trim() -match '(?m)^(?:#.*\r?\n)*\[\s*\]$') {
        $headerLines = ($raw -split "\r?\n") | Where-Object { $_ -match '^\s*#' }
        if ($headerLines.Count -gt 0) {
            $updated = ($headerLines -join "`n") + "`n" + $insertBlock.TrimEnd() + "`n"
        } else {
            $updated = $insertBlock.TrimEnd() + "`n"
        }
    } else {
        $sep = if ($raw.EndsWith("`n")) { "" } else { "`n" }
        $updated = $raw + $sep + "`n" + $insertBlock.TrimEnd() + "`n"
    }

    [System.IO.File]::WriteAllText($patchFile, $updated, $utf8NoBom)
    Write-Output "已安装问准插件到：$patchFile"
    $installedCount++
}

if ($installedCount -eq 0) {
    throw "未在 $profilesRoot 下找到 desktop 或 headless 的 cordis.patch.yml"
}

Write-Output ""
Write-Output "安装完成！请完全退出并重新打开 DSH（肥鱼），即可生效。"
Write-Output "注意：请不要删除或移动当前解压文件夹（插件直接从这里加载）。"
