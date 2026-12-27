param([switch] $SelfTest)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$node=(Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$cli=Join-Path $PSScriptRoot 'review.mjs'
[Windows.Forms.Application]::EnableVisualStyles()
$f=[Windows.Forms.Form]::new()
$f.Text='问准  ·  记忆确认'
$f.StartPosition='CenterScreen'
$f.ClientSize=[Drawing.Size]::new(690,450)
$f.AutoScaleMode='Dpi'
$f.Font=[Drawing.Font]::new('Microsoft YaHei UI',10)
$f.BackColor=[Drawing.Color]::White
$f.FormBorderStyle='FixedDialog'
$f.MaximizeBox=$false
function New-ReviewControl($type,$x,$y,$w,$h,$caption){
  $c=New-Object ('System.Windows.Forms.'+$type)
  $c.SetBounds($x,$y,$w,$h)
  $c.Text=$caption
  $f.Controls.Add($c)
  return $c
}
$headline=New-ReviewControl 'Label' 22 19 462 30 '问准'
$headline.Font=[Drawing.Font]::new('Microsoft YaHei UI',12,[Drawing.FontStyle]::Bold)
$toggle=New-ReviewControl 'Button' 558 14 110 33 '暂停整理'
$hint=New-ReviewControl 'Label' 23 53 640 43 '只在本机识别明确的长期偏好和项目约定。确认后写入共享记忆，其他助手可能读到。待确认内容不参与检索。'
$list=New-ReviewControl 'ListBox' 24 103 642 158 ''
$list.IntegralHeight=$false
$list.HorizontalScrollbar=$true
$detail=New-ReviewControl 'TextBox' 24 276 642 81 ''
$detail.Multiline=$true
$detail.ReadOnly=$true
$detail.BackColor=[Drawing.Color]::FromArgb(244,247,250)
$detail.ScrollBars='Vertical'
$foot=New-ReviewControl 'Label' 23 366 640 24 ''
$refresh=New-ReviewControl 'Button' 24 397 90 34 '刷新'
$ignore=New-ReviewControl 'Button' 380 397 120 34 '忽略'
$save=New-ReviewControl 'Button' 514 397 152 34 '确认共享'
$save.BackColor=[Drawing.Color]::FromArgb(0,96,81)
$save.ForeColor=[Drawing.Color]::White
$save.FlatStyle='Flat'
function Show-ReviewSelection{
  $i=$list.SelectedIndex
  $ok=$i -ge 0 -and $i -lt $script:rows.Count
  $save.Enabled=$ok
  $ignore.Enabled=$false
  if(-not $ok){$detail.Text='暂无候选。可以关闭此窗口，稍后再来查看。';return}
  $r=$script:rows[$i]
  $detail.Text=[string]$r.text
  $ignore.Enabled=$r.state -eq 'pending'
  if($ignore.Enabled){$save.Text='确认共享'}else{$save.Text='撤回共享'}
}
function Invoke-ReviewCommand([string]$op,[string]$key=''){
  try{
    $f.UseWaitCursor=$true
    if($op -ne 'json'){
      $null=& $node $cli $op $key
      if($LASTEXITCODE -ne 0){throw '操作失败，请刷新检查。'}
    }
    $raw=& $node $cli json
    if($LASTEXITCODE -ne 0){throw '读取失败'}
    $data=$raw|ConvertFrom-Json
    $script:on=[bool]$data.enabled
    $script:rows=@($data.items | Where-Object {$null -ne $_})
    $list.Items.Clear()
    $pending=0
    foreach($item in $script:rows){
      $label='已确认'
      if($item.state -eq 'pending'){$label='待确认';$pending++}
      $null=$list.Items.Add(('{0}   {1}   ·   {2}   ·   {3}' -f $label,$item.host,$item.kind,$item.text))
    }
    $headline.Text="待确认 $pending 条    ·    已确认 $($script:rows.Count-$pending) 条"
    if($script:on){$toggle.Text='暂停整理'}else{$toggle.Text='开启整理';$headline.Text+='    ·    已暂停'}
    $foot.Text='待确认保留 14 天，最多 40 条。撤回不会清除历史备份或已经发送的内容。'
    if($data.issues){$foot.Text="有 $($data.issues) 条内容已变化或无法读取，已跳过，请核对。"}
    if($pending -gt 0){$list.SelectedIndex=0}
    Show-ReviewSelection
  }catch{
    $save.Enabled=$false
    $ignore.Enabled=$false
    $foot.Text='操作未完成，请检查共享库与本地文件权限后刷新。'
    if($SelfTest){throw}
  }finally{$f.UseWaitCursor=$false}
}
$list.Add_SelectedIndexChanged({Show-ReviewSelection})
$refresh.Add_Click({Invoke-ReviewCommand 'json'})
$toggle.Add_Click({if($script:on){Invoke-ReviewCommand 'pause'}else{Invoke-ReviewCommand 'enable'}})
$ignore.Add_Click({if($list.SelectedIndex -ge 0){Invoke-ReviewCommand 'ignore' $script:rows[$list.SelectedIndex].id}})
$save.Add_Click({
  if($list.SelectedIndex -lt 0){return}
  $r=$script:rows[$list.SelectedIndex]
  $op=if($r.state -eq 'pending'){'approve'}else{'undo'}
  if([Windows.Forms.MessageBox]::Show($f,$r.text,$save.Text,'OKCancel','Question') -eq 'OK'){
    Invoke-ReviewCommand $op $r.id
  }
})
Invoke-ReviewCommand 'json'
if($SelfTest){$headline.Text;$detail.Text; $toggle.Text; $f.Dispose();exit 0}
[void]$f.ShowDialog()
$f.Dispose()
