param([int]$TargetPid,[string]$Actions,[int]$ActionDelayMs=650)
$ErrorActionPreference='Stop'
$focusRequest=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((@{app='proteus';pid=$TargetPid;action='keys';keys=''}|ConvertTo-Json -Compress)))
. "$PSScriptRoot\desktop.ps1" -Request $focusRequest | Out-Null
$steps=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Actions))|ConvertFrom-Json
foreach($step in $steps){
 [uint32]$activePid=0
 [void][DesktopNative]::GetWindowThreadProcessId([DesktopNative]::GetForegroundWindow(),[ref]$activePid)
 if($activePid -ne $TargetPid){throw 'Target application lost focus'}
 if($step.capture){
  $folder=Split-Path -Parent ([string]$step.capture)
  New-Item -ItemType Directory -Force -Path $folder | Out-Null
  $bmp=[Drawing.Bitmap]::new(1920,1080);$g=[Drawing.Graphics]::FromImage($bmp)
  try{$g.CopyFromScreen(0,0,0,0,$bmp.Size);$bmp.Save([string]$step.capture)}finally{$g.Dispose();$bmp.Dispose()}
 }
 elseif($step.set){
  $fg=[Windows.Automation.AutomationElement]::FromHandle([DesktopNative]::GetForegroundWindow()); $dialogs=@($fg.FindAll([Windows.Automation.TreeScope]::Subtree,[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ClassNameProperty,'#32770')))
  if($dialogs.Count -lt 1){throw 'Expected property dialog'}
  $edits=@($dialogs[0].FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ClassNameProperty,'Edit')))
  if($step.reference){$refEdit=@($edits|Where-Object {$_.Current.AutomationId -eq '257'});if($refEdit.Count -ne 1 -or [DesktopNative]::ReadText([IntPtr]$refEdit[0].Current.NativeWindowHandle) -ne $step.reference){throw 'Component mismatch'}}
  $edit=@($edits|Where-Object {$_.Current.AutomationId -eq [string]$step.set})
  if($edit.Count -ne 1){throw 'Ambiguous edit'}
  $res=[IntPtr]::Zero;$eh=[IntPtr]$edit[0].Current.NativeWindowHandle
  [void][DesktopNative]::SendMessageTimeout($eh,12,[IntPtr]::Zero,[string]$step.value,2,2000,[ref]$res)
  if([DesktopNative]::ReadText($eh) -ne [string]$step.value){throw 'Readback failed'}
 }
 elseif($step.text -ne $null){[Windows.Forms.Clipboard]::SetText([string]$step.text);[Windows.Forms.SendKeys]::SendWait('^v')}
 elseif($step.key){[Windows.Forms.SendKeys]::SendWait([string]$step.key)}
 elseif($step.x -ne $null){
  $mainWindow=@([Windows.Automation.AutomationElement]::RootElement.FindAll([Windows.Automation.TreeScope]::Children,[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ProcessIdProperty,$TargetPid)) | Where-Object {$_.Current.Name -like '*Proteus 8 Professional*'})[0]
  if(!$mainWindow){throw 'Main window missing'}
  $bounds=$mainWindow.Current.BoundingRectangle
  $sx=[int]$bounds.X+[int]$step.x;$sy=[int]$bounds.Y+[int]$step.y
  if($step.x -lt 0 -or $step.y -lt 0 -or $step.x -ge $bounds.Width -or $step.y -ge $bounds.Height){throw 'Point outside window'}
  [void][DesktopNative]::SetCursorPos($sx,$sy)
  Start-Sleep -Milliseconds 150
  $actual=[Windows.Forms.Cursor]::Position
  if([Math]::Abs($actual.X-$sx) -gt 2 -or [Math]::Abs($actual.Y-$sy) -gt 2){throw 'Mouse is captured or clipped; cancel placement before leaving canvas'}
  [uint32]$hitPid=0
  [void][DesktopNative]::GetWindowThreadProcessId([DesktopNative]::WindowFromPoint([DesktopNative+POINT]::new($sx,$sy)),[ref]$hitPid)
  if($hitPid -ne $TargetPid){throw 'Another application covers the point'}
  $down=2;$up=4;if($step.right){$down=8;$up=16}
  [DesktopNative]::mouse_event($down,0,0,0,[UIntPtr]::Zero)
  Start-Sleep -Milliseconds 80
  if($step.holdMs){Start-Sleep -Milliseconds ([int]$step.holdMs)}
  if($step.captureWhileHeld){
   New-Item -ItemType Directory -Force -Path $step.captureWhileHeld | Out-Null
   for($frame=0;$frame -lt 30;$frame++){
    $bmp=[Drawing.Bitmap]::new(1920,1080);$g=[Drawing.Graphics]::FromImage($bmp)
    try{$g.CopyFromScreen(0,0,0,0,$bmp.Size);$bmp.Save((Join-Path $step.captureWhileHeld ('frame-{0:D3}.png' -f $frame)))}finally{$g.Dispose();$bmp.Dispose()}
    Start-Sleep -Milliseconds 100
   }
  }
  if($step.toX -ne $null){for($k=1;$k -le 15;$k++){[void][DesktopNative]::SetCursorPos([int]($sx+($step.toX-$step.x)*$k/15),[int]($sy+($step.toY-$step.y)*$k/15));Start-Sleep -Milliseconds 35}}
  [DesktopNative]::mouse_event($up,0,0,0,[UIntPtr]::Zero)
  if($step.double){Start-Sleep -Milliseconds 80;[DesktopNative]::mouse_event($down,0,0,0,[UIntPtr]::Zero);Start-Sleep -Milliseconds 80;[DesktopNative]::mouse_event($up,0,0,0,[UIntPtr]::Zero)}
 }
 Start-Sleep -Milliseconds ([Math]::Max(150,$ActionDelayMs))
}
Write-Output ('Completed '+$steps.Count+' bounded UI actions.')
