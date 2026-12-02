param([int]$TargetPid,[string]$Actions)
$ErrorActionPreference='Stop'
$focusRequest=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((@{app='proteus';pid=$TargetPid;action='keys';keys=''}|ConvertTo-Json -Compress)))
. "$PSScriptRoot\desktop.ps1" -Request $focusRequest | Out-Null
$steps=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Actions))|ConvertFrom-Json
foreach($step in $steps){
 [uint32]$activePid=0
 [void][DesktopNative]::GetWindowThreadProcessId([DesktopNative]::GetForegroundWindow(),[ref]$activePid)
 if($activePid -ne $TargetPid){throw 'Target application lost focus'}
 if($step.key){[Windows.Forms.SendKeys]::SendWait([string]$step.key)}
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
  if($step.holdMs){Start-Sleep -Milliseconds ([Math]::Min(3000,[int]$step.holdMs))}
  [DesktopNative]::mouse_event($up,0,0,0,[UIntPtr]::Zero)
 }
 Start-Sleep -Milliseconds 650
}
Write-Output ('Completed '+$steps.Count+' bounded UI actions.')

