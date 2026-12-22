$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$memRoot = Join-Path $env:USERPROFILE '.askfirst-memory'
$binDir = Join-Path $memRoot 'bin'
New-Item -ItemType Directory -Force -Path $binDir | Out-Null

Copy-Item -Force (Join-Path $scriptDir 'memory.mjs') (Join-Path $binDir 'memory.mjs')
node (Join-Path $binDir 'memory.mjs') init

$skillSrc = Join-Path $scriptDir 'SKILL.md'
$targets = @(
    @{ Name = 'DSH (肥鱼)'; Check = (Join-Path $env:USERPROFILE '.dsh'); Dest = (Join-Path $env:USERPROFILE '.dsh\skills\askfirst-memory') },
    @{ Name = 'Antigravity'; Check = (Join-Path $env:USERPROFILE '.agents'); Dest = (Join-Path $env:USERPROFILE '.agents\skills\askfirst-memory') },
    @{ Name = 'Codex'; Check = (Join-Path $env:USERPROFILE '.codex'); Dest = (Join-Path $env:USERPROFILE '.codex\skills\askfirst-memory') },
    @{ Name = 'WorkBuddy'; Check = (Join-Path $env:USERPROFILE '.workbuddy'); Dest = (Join-Path $env:USERPROFILE '.workbuddy\skills\askfirst-memory') }
)

$installed = 0
foreach ($t in $targets) {
    if (Test-Path $t.Check) {
        New-Item -ItemType Directory -Force -Path $t.Dest | Out-Null
        Copy-Item -Force $skillSrc (Join-Path $t.Dest 'SKILL.md')
        Write-Output "已为 $($t.Name) 安装共享记忆技能：$($t.Dest)"
        $installed++
    }
}

Write-Output ""
if ($installed -eq 0) {
    Write-Output "未检测到 DSH / Antigravity / Codex / WorkBuddy 目录，但已初始化记忆库：$memRoot"
    Write-Output "你也可以手动把 SKILL.md 复制到对应客户端的 skills 目录。"
} else {
    Write-Output "安装完成！共接入 $installed 个客户端，统一记忆目录：$memRoot"
    Write-Output "现在在任意客户端说「查一下我的共享记忆」或「把这个决定写进共享记忆」即可生效。"
}
