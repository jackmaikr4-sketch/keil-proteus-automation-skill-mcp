param([Parameter(Mandatory=$true)][int]$TargetPid,[switch]$ReadOnly)
$ErrorActionPreference='Stop'
$request=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((@{action='keys';keys='';pid=$TargetPid;app='proteus'}|ConvertTo-Json -Compress)))
. "$PSScriptRoot/desktop.ps1" -Request $request | Out-Null
$proc=Get-Process -Id $TargetPid
$h=$proc.MainWindowHandle
$rect=[DesktopNative+RECT]::new();[void][DesktopNative]::GetWindowRect($h,[ref]$rect)
$root=[Windows.Automation.AutomationElement]::FromHandle($h)
if(!$root.Current.IsEnabled){throw 'Dialog open'}
$original=[Windows.Forms.Cursor]::Position
try {
 foreach($offset in @(400,500)){
  [uint32]$foreground=0;[void][DesktopNative]::GetWindowThreadProcessId([DesktopNative]::GetForegroundWindow(),[ref]$foreground)
  if($foreground -ne $TargetPid){throw 'Lost focus'}
  $x=$rect.Left+$offset;$y=$rect.Top+$offset
  if($x -ge $rect.Right -or $y -ge $rect.Bottom){throw 'Outside window'}
  [uint32]$hit=0;[void][DesktopNative]::GetWindowThreadProcessId([DesktopNative]::WindowFromPoint([DesktopNative+POINT]::new($x,$y)),[ref]$hit)
  if($hit -ne $TargetPid){throw 'Occluded'}
  if(!$ReadOnly){
  [void][DesktopNative]::SetCursorPos($x,$y);Start-Sleep -Milliseconds 300
  if([Windows.Forms.Cursor]::Position.X -ne $x -or [Windows.Forms.Cursor]::Position.Y -ne $y){throw 'Cursor clipped'}
  }
  $rows=@()
  foreach($el in $root.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition)){
   $c=$el.Current
   if($c.BoundingRectangle.Y -gt $rect.Bottom-100 -and $c.NativeWindowHandle){
    $rows+=@{class=$c.ClassName;id=$c.AutomationId;name=$c.Name;text=[DesktopNative]::ReadText([IntPtr]$c.NativeWindowHandle)}
   }
  }
  @{x=$x;y=$y;controls=$rows}|ConvertTo-Json -Depth 5 -Compress
 }
}finally{[void][DesktopNative]::SetCursorPos($original.X,$original.Y)}
