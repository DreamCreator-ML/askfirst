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
Save-PreviousAskFirst
Write-Output '问准已从插件目录移出，个人记忆保留。'
