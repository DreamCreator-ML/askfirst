$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath((Join-Path $env:USERPROFILE '.gemini\config'))
$plugins=Join-Path $root 'plugins'
$target=Join-Path $plugins 'askfirst'
$archives=Join-Path $root 'askfirst-backups'
$backup=Join-Path $archives ([guid]::NewGuid().ToString('N'))
foreach ($p in @($root,$plugins,$archives,$target)) {
  if(Test-Path -LiteralPath $p) {
    $item=Get-Item -LiteralPath $p -Force
    if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or -not $item.PSIsContainer){throw '请核对插件路径，存在链接或同名文件'}
  }
}
if (([IO.Path]::GetFullPath($target) -ne (Join-Path $root 'plugins\askfirst')) -or -not ([IO.Path]::GetFullPath($backup)).StartsWith(($archives+'\'),[StringComparison]::OrdinalIgnoreCase)){throw '目录核对失败'}
function Save-PreviousAskFirst {
  if(Test-Path -LiteralPath $target){
    $manifest=Join-Path $target 'plugin.json'
    if (-not (Test-Path -LiteralPath $manifest) -or (Get-Content -LiteralPath $manifest -Raw -Encoding UTF8 | ConvertFrom-Json).name -ne 'askfirst'){throw '已存在非问准目录，未覆盖'}
    [IO.Directory]::CreateDirectory($archives)|Out-Null
    Move-Item -LiteralPath $target -Destination $backup
    Write-Output "旧版已保存到 $backup"
  }
}
Get-Command node.exe -ErrorAction Stop | Out-Null
$stage=Join-Path $root ('askfirst-prepare-'+[guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($plugins)|Out-Null
[IO.Directory]::CreateDirectory($stage)|Out-Null
foreach($name in @('plugin.json','hooks.json','router_standalone.mjs','scripts','core','models','runtime','notices','LICENSE','README.md')){
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $stage -Recurse
}
foreach($file in @('scripts\ag_pre_invocation.mjs','core\review_queue.mjs','models\router_int8.onnx')){
  if(-not (Test-Path -LiteralPath (Join-Path $stage $file) -PathType Leaf)){throw '插件未完整解压。'}
}
Save-PreviousAskFirst
try {Move-Item -LiteralPath $stage -Destination $target}
catch {if ((Test-Path -LiteralPath $backup) -and -not (Test-Path -LiteralPath $target)){Move-Item -LiteralPath $backup -Destination $target};throw}
Write-Output '安装完成，请在 Antigravity 的 Plugins 中检查 askfirst 并新开对话。'
