param([string]$Request,[switch]$Persistent,[int]$ParentPid=0)
$ErrorActionPreference = 'Stop'
$ProgressPreference='SilentlyContinue'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Drawing,System.Windows.Forms
Add-Type -ReferencedAssemblies System.Drawing @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public class DesktopNative {
 [DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
 public static int ClickGuardMs(int x,int y,string button,int previousX,int previousY,string previousButton,int elapsed,int width,int height,int doubleTime) {
  if(button!=previousButton||Math.Abs(x-previousX)>width/2||Math.Abs(y-previousY)>height/2)return 0;
  return Math.Max(0,doubleTime+1-elapsed);
 }
 public static void WatchParent(int pid) {
  var parent=System.Diagnostics.Process.GetProcessById(pid);
  var thread=new System.Threading.Thread(()=>{try{parent.WaitForExit();}catch{}finally{Environment.Exit(0);}});
  thread.IsBackground=true;thread.Start();
 }
 [DllImport("user32.dll",SetLastError=true)] public static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
 public static bool IsBlack(System.Drawing.Bitmap bitmap) {
  var rect=new System.Drawing.Rectangle(0,0,bitmap.Width,bitmap.Height);
  var data=bitmap.LockBits(rect,System.Drawing.Imaging.ImageLockMode.ReadOnly,System.Drawing.Imaging.PixelFormat.Format32bppArgb);
  try {
   var row=new byte[bitmap.Width*4];
   for(int y=0;y<bitmap.Height;y++) {
    Marshal.Copy(IntPtr.Add(data.Scan0,y*data.Stride),row,0,row.Length);
    for(int x=0;x<row.Length;x+=4)if(row[x]!=0||row[x+1]!=0||row[x+2]!=0)return false;
   }
   return true;
  }finally{bitmap.UnlockBits(data);}
 }
 [DllImport("user32.dll",SetLastError=true)] public static extern bool SetProcessDpiAwarenessContext(IntPtr context);
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern bool IsProcessDPIAware();
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr h,uint m,IntPtr w,string l,uint f,uint t,out IntPtr result);
 [DllImport("user32.dll",CharSet=CharSet.Unicode,EntryPoint="SendMessageTimeoutW")] public static extern IntPtr SendMessageRead(IntPtr h,uint m,IntPtr w,StringBuilder l,uint f,uint t,out IntPtr result);
 [DllImport("user32.dll",EntryPoint="SendMessageTimeoutW")] public static extern IntPtr SendMessageRaw(IntPtr h,uint m,IntPtr w,IntPtr l,uint f,uint t,out IntPtr result);
 [DllImport("user32.dll")] public static extern IntPtr GetMenu(IntPtr h);
 [DllImport("user32.dll")] public static extern int GetMenuItemCount(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetSubMenu(IntPtr h,int p);
 [DllImport("user32.dll")] public static extern uint GetMenuItemID(IntPtr h,int p);
 [DllImport("user32.dll")] public static extern uint GetMenuState(IntPtr h,uint p,uint f);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetMenuString(IntPtr h,uint p,StringBuilder b,int max,uint f);
 public static string ReadText(IntPtr h) { var b=new StringBuilder(32768); IntPtr r; SendMessageRead(h,13,(IntPtr)b.Capacity,b,2,2000,out r); return b.ToString(); }
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out RECT r);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
 public struct POINT { public int X,Y; public POINT(int x,int y){X=x;Y=y;} }
 [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint x,uint y,uint d,UIntPtr e);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
 [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a,uint b,bool attach);
 [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
 public struct RECT { public int Left,Top,Right,Bottom; }
}
'@
$dpiAware=$false
try {$dpiAware=[DesktopNative]::SetProcessDpiAwarenessContext([IntPtr](-4))}catch{}
if(!$dpiAware){try {$dpiAware=[DesktopNative]::SetProcessDPIAware()}catch{}}
$dpiAware=[DesktopNative]::IsProcessDPIAware()
if($Persistent -and $ParentPid -gt 0){[DesktopNative]::WatchParent($ParentPid)}
function Wait-DesktopIdle($proc,[int]$minimum,[int]$maximum=0) {
 $timer=[Diagnostics.Stopwatch]::StartNew()
 if($maximum -lt $minimum){$maximum=$minimum}
 $supported=$true;$idle=$false
 do {
  if($supported){try{$idle=$proc.WaitForInputIdle(0)}catch{$supported=$false}}
  $elapsed=$timer.ElapsedMilliseconds
  if($elapsed -ge $minimum -and ($idle -or !$supported -or $elapsed -ge $maximum)){break}
  Start-Sleep -Milliseconds ([Math]::Max(1,[Math]::Min(10,$maximum-$elapsed)))
 }while($true)
}
function Wait-DesktopForeground([int]$target,[int]$timeout) {
 $clock=[Diagnostics.Stopwatch]::StartNew();[uint32]$found=0
 do {
  [void][DesktopNative]::GetWindowThreadProcessId([DesktopNative]::GetForegroundWindow(),[ref]$found)
  if($found -eq $target -or $clock.ElapsedMilliseconds -ge $timeout){return $found}
  Start-Sleep -Milliseconds 10
 }while($true)
}
function Get-DesktopSteps($r) {
 $steps=@(if($r.action -eq 'batch'){$r.actions}else{$r})
 if($steps.Count -lt 1 -or $steps.Count -gt 24){throw 'Expected 1..24 actions'}
 return ,$steps
}
function Invoke-DesktopRequest($r) {
 if($r.action -eq 'array_probe'){
  if($r.empty){'[]'}elseif($r.text){ConvertTo-Json -InputObject @(@{name=$r.text}) -Compress}else{'[{"name":"中文"}]'};return
 }
 if($r.action -in @('click','batch') -and $r.dryRun){
  $steps=Get-DesktopSteps $r
  @{count=$steps.Count;inputSent=$false;verified=$false}|ConvertTo-Json -Compress;return
 }
 if($r.action -eq 'guard_probe'){
  @{waitMs=[DesktopNative]::ClickGuardMs($r.x,$r.y,$r.button,$r.previousX,$r.previousY,$r.previousButton,$r.elapsed,$r.width,$r.height,$r.doubleTime)}|ConvertTo-Json -Compress;return
 }

if($r.action -eq 'black_probe'){
 $bmp=[Drawing.Bitmap]::new(32,32)
 try{$black=[DesktopNative]::IsBlack($bmp);$bmp.SetPixel(31,31,[Drawing.Color]::White);@{black=$black;nonBlack=[DesktopNative]::IsBlack($bmp)}|ConvertTo-Json -Compress}finally{$bmp.Dispose()}
 return
}
if($r.action -eq 'dpi_probe'){
 @{dpiAware=$dpiAware;width=[Windows.Forms.Screen]::PrimaryScreen.Bounds.Width;height=[Windows.Forms.Screen]::PrimaryScreen.Bounds.Height}|ConvertTo-Json -Compress
 return
}
$mutex = [Threading.Mutex]::new($false,'Local\KeilProteusMcpDesktop')
$locked = $false
try {
 try { $locked = $mutex.WaitOne(15000) } catch [Threading.AbandonedMutexException] { $locked=$true }
 if (!$locked) { throw 'Desktop busy: another MCP is operating the UI.' }
 if($r.action -eq 'mutex_probe'){@{acquired=$true;pid=$PID}|ConvertTo-Json -Compress;return}
 $processName = if ($r.app -eq 'keil') {'UV4'} else {'PDS'}
 $procs = @(Get-Process -Name $processName -ErrorAction SilentlyContinue | Where-Object {$_.MainWindowHandle -ne 0})
 if ($r.pid) { $procs = @($procs | Where-Object Id -eq $r.pid) }
 if ($procs.Count -ne 1) { throw "Expected one visible $processName window; found $($procs.Count). Specify pid if multiple." }
 $proc = $procs[0]; $h = $proc.MainWindowHandle
 $pc=[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ProcessIdProperty,[int]$proc.Id)
 $top=[Windows.Automation.AutomationElement]::RootElement.FindAll([Windows.Automation.TreeScope]::Children,$pc)
 $main=@($top | Where-Object {$_.Current.ControlType -eq [Windows.Automation.ControlType]::Window} | Sort-Object { $_.Current.BoundingRectangle.Width * $_.Current.BoundingRectangle.Height } -Descending)
 if($main.Count -gt 0){$h=[IntPtr]$main[0].Current.NativeWindowHandle}
 if([DesktopNative]::IsIconic($h)){[void][DesktopNative]::ShowWindow($h,9)}
 if ($r.action -ne 'inspect') {
  if($r.maximize){[void][DesktopNative]::ShowWindow($h,3)}
  [uint32]$fp=0
  $ft=[DesktopNative]::GetWindowThreadProcessId([DesktopNative]::GetForegroundWindow(),[ref]$fp)
  $ct=[DesktopNative]::GetCurrentThreadId()
  try {
   [void][DesktopNative]::AttachThreadInput($ct,$ft,$true)
   [void][DesktopNative]::BringWindowToTop($h)
   [void][DesktopNative]::SetForegroundWindow($h)
  } finally {[void][DesktopNative]::AttachThreadInput($ct,$ft,$false)}
  [uint32]$foregroundPid=Wait-DesktopForeground $proc.Id 200
  if ($foregroundPid -ne $proc.Id) {
   $ws=New-Object -ComObject WScript.Shell
   for($attempt=0;$attempt -lt 3 -and $foregroundPid -ne $proc.Id;$attempt++){
    [void]$ws.AppActivate([int]$proc.Id)
    [void][DesktopNative]::SetForegroundWindow($h)
    $foregroundPid=Wait-DesktopForeground $proc.Id 250
   }
   [void][Runtime.InteropServices.Marshal]::ReleaseComObject($ws)
  }
  if ($foregroundPid -ne $proc.Id) { throw "Cannot verify foreground application (wanted $($proc.Id), found $foregroundPid); no input sent." }
 }
 $root = [Windows.Automation.AutomationElement]::FromHandle($h)
 # Include owned dialogs, which can be separate top-level windows.
 $condition = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ProcessIdProperty,[int]$proc.Id)
 $windows = [Windows.Automation.AutomationElement]::RootElement.FindAll([Windows.Automation.TreeScope]::Children,$condition)
 $all = [Collections.Generic.List[object]]::new()
 # Cache the inspection fields in one UIA request per window traversal.
 $cache=[Windows.Automation.CacheRequest]::new()
 foreach($propertyName in @('Name','AutomationId','ControlType','ClassName','IsEnabled','IsOffscreen','BoundingRectangle','NativeWindowHandle')){
  $cache.Add([Windows.Automation.AutomationElement]::("${propertyName}Property"))
 }
 $cache.TreeScope=[Windows.Automation.TreeScope]::Element
 $cacheScope=$cache.Activate()
 try {
  foreach ($win in $windows) {
   if($r.action -eq 'inspect'){$all.Add($win.GetUpdatedCache($cache))}else{$all.Add($win)}
   if ($r.action -notin @('inspect','invoke','set_value')) {continue}
   $desc=$win.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition)
   foreach ($el in $desc) { if ($all.Count -lt 1600) {$all.Add($el)} }
  }
 }finally{$cacheScope.Dispose()}
 $rect = [DesktopNative+RECT]::new(); [void][DesktopNative]::GetWindowRect($h,[ref]$rect)
 switch ($r.action) {
  'inspect' {
   $items = [Collections.Generic.List[object]]::new(); $i=0
   foreach ($el in $all) {
    try {
     $c=$el.Cached; $v=$null; $pat=$null
     if($c.BoundingRectangle.IsEmpty){continue}
     if ($el.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$pat)) {$v=$pat.Current.Value}
     if($c.ClassName -eq 'Edit' -and $c.NativeWindowHandle){$v=[DesktopNative]::ReadText([IntPtr]$c.NativeWindowHandle)}
     $items.Add(@{id=$i;name=$c.Name;automationId=$c.AutomationId;type=$c.ControlType.ProgrammaticName;class=$c.ClassName;enabled=$c.IsEnabled;offscreen=$c.IsOffscreen;value=$v;x=$c.BoundingRectangle.X;y=$c.BoundingRectangle.Y;width=$c.BoundingRectangle.Width;height=$c.BoundingRectangle.Height})
    } catch {}
    $i++
   }
   @{pid=$proc.Id;title=$root.Current.Name;bounds=@{x=$rect.Left;y=$rect.Top;width=$rect.Right-$rect.Left;height=$rect.Bottom-$rect.Top};controls=$items} | ConvertTo-Json -Depth 8 -Compress
  }
  'screenshot' {
   Wait-DesktopIdle $proc 20 200
   $w=$rect.Right-$rect.Left; $height=$rect.Bottom-$rect.Top
   if ($w -le 0 -or $height -le 0) {throw 'Invalid window bounds'}
   $bmp=[Drawing.Bitmap]::new($w,$height); $g=[Drawing.Graphics]::FromImage($bmp)
   $capture='screen_pixels_may_be_occluded'
   try {
    $printed=$false
    if($r.captureMode -eq 'window'){
     $dc=$g.GetHdc()
     try{$printed=[DesktopNative]::PrintWindow($h,$dc,2)}finally{$g.ReleaseHdc($dc)}
     if($printed){$printed= ![DesktopNative]::IsBlack($bmp)}
     $capture=if($printed){'window_printwindow'}else{'screen_fallback_printwindow_failed_or_black'}
    }
    if(!$printed){$g.CopyFromScreen($rect.Left,$rect.Top,0,0,$bmp.Size)}
    $bmp.Save($r.output,[Drawing.Imaging.ImageFormat]::Png)
   } finally {$g.Dispose();$bmp.Dispose()}
   @{path=$r.output;pid=$proc.Id;title=$root.Current.Name;bounds=@{x=$rect.Left;y=$rect.Top;width=$w;height=$height};dpiAware=$dpiAware;capture=$capture} | ConvertTo-Json -Compress
  }
  {$_ -in 'click','batch'} {
   $steps=Get-DesktopSteps $r
   if($r.action -eq 'batch' -and $null -ne $r.settleMs -and ([int]$r.settleMs -lt 20 -or [int]$r.settleMs -gt 1000)){throw 'Invalid settleMs'}
   $completed=0;$previousClick=$null
   $batchClock=[Diagnostics.Stopwatch]::StartNew()
   try { foreach($step in $steps){
   if($r.action -eq 'batch' -and $batchClock.ElapsedMilliseconds -gt 18000){throw 'Batch time budget reached; inspect partial result'}
   # Wait before input, then recheck all safety conditions after waiting.
   if($previousClick -and $step.kind -ne 'escape'){
    $button=if($step.button -eq 'right'){'right'}else{'left'}
    $guard=[DesktopNative]::ClickGuardMs([int]$step.x,[int]$step.y,$button,$previousClick.x,$previousClick.y,$previousClick.button,[int]($batchClock.ElapsedMilliseconds-$previousClick.time),[DesktopNative]::GetSystemMetrics(36),[DesktopNative]::GetSystemMetrics(37),[Windows.Forms.SystemInformation]::DoubleClickTime)
    if($guard -gt 0){Wait-DesktopIdle $proc $guard}
   }
   [void][DesktopNative]::GetWindowRect($h,[ref]$rect)
   if ($r.expectedX -ne $rect.Left -or $r.expectedY -ne $rect.Top -or $r.expectedWidth -ne ($rect.Right-$rect.Left) -or $r.expectedHeight -ne ($rect.Bottom-$rect.Top)) {throw 'Window moved since screenshot; capture again.'}
   [uint32]$activePid=0
   [void][DesktopNative]::GetWindowThreadProcessId([DesktopNative]::GetForegroundWindow(),[ref]$activePid)
   if($activePid -ne $proc.Id){throw 'Target application lost focus'}
   if(![Windows.Automation.AutomationElement]::FromHandle($h).Current.IsEnabled){throw 'Modal dialog opened; inspect before continuing'}
   if($step.kind -eq 'escape'){
    [Windows.Forms.SendKeys]::SendWait('{ESC}')
   }else{
   if ($step.x -lt 0 -or $step.y -lt 0 -or $step.x -ge ($rect.Right-$rect.Left) -or $step.y -ge ($rect.Bottom-$rect.Top)) {throw 'Coordinates outside application window'}
   $point=[DesktopNative+POINT]::new($rect.Left+[int]$step.x,$rect.Top+[int]$step.y)
   [uint32]$pointPid=0
   [void][DesktopNative]::GetWindowThreadProcessId([DesktopNative]::WindowFromPoint($point),[ref]$pointPid)
   if($pointPid -ne $proc.Id){throw 'Click point is occluded by another application; capture again.'}
   [void][DesktopNative]::SetCursorPos($point.X,$point.Y)
   Wait-DesktopIdle $proc 20
   $actual=[Windows.Forms.Cursor]::Position
   if($actual.X -ne $point.X -or $actual.Y -ne $point.Y){throw 'Cursor clipped or moved; input cancelled'}
   $down=2; $up=4; if($step.button -eq 'right'){$down=8;$up=16}
   $count=1; if($step.double){$count=2}
   for($j=0;$j -lt $count;$j++){[DesktopNative]::mouse_event($down,0,0,0,[UIntPtr]::Zero);[DesktopNative]::mouse_event($up,0,0,0,[UIntPtr]::Zero);if($j+1 -lt $count){Wait-DesktopIdle $proc 60}}
   $previousClick=@{x=[int]$step.x;y=[int]$step.y;button=$(if($step.button -eq 'right'){'right'}else{'left'});time=$batchClock.ElapsedMilliseconds}
   }
   $completed++
   if($r.action -eq 'batch'){
    $settle=60;if($null -ne $r.settleMs){$settle=[int]$r.settleMs}
    if($settle -lt 20 -or $settle -gt 1000){throw 'Invalid settleMs'}
    Wait-DesktopIdle $proc $settle ([Math]::Max($settle,100))
   }
   }
   if($r.action -eq 'click'){Wait-DesktopIdle $proc 60 250}
   @{inputSent=$true;verified=$false;completed=$completed} | ConvertTo-Json -Compress
   }catch{
    @{inputSent=($completed -gt 0);verified=$false;completed=$completed;partial=$true;failure=$_.Exception.Message;note='Do not replay automatically; inspect current state.'} | ConvertTo-Json -Compress
   }
  }
  'keys' {[Windows.Forms.SendKeys]::SendWait([string]$r.keys); '{"inputSent":true,"verified":false}'}
  'text' {
   $escaped=([string]$r.text -replace '([+^%~(){}\[\]])','{$1}')
   [Windows.Forms.SendKeys]::SendWait($escaped)
   '{"inputSent":true,"verified":false}'
  }
  {$_ -in 'invoke','set_value'} {
   $matches=@($all | Where-Object {($_.Current.Name -eq $r.name -or !$r.name) -and ($_.Current.AutomationId -eq $r.automationId -or !$r.automationId) -and ($_.Current.ClassName -eq $r.class -or !$r.class) -and ($_.Current.ControlType.ProgrammaticName -eq $r.type -or !$r.type) -and !$_.Current.IsOffscreen})
   if ($matches.Count -ne 1) {throw "Selector matched $($matches.Count) controls; require exactly one."}
   $el=$matches[0]
   if($r.action -eq 'set_value') {
    $pat=$null
    if($el.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$pat)){$pat.SetValue([string]$r.value);$actual=$pat.Current.Value}
    elseif($el.Current.ClassName -eq 'Edit'){
     $eh=[IntPtr]$el.Current.NativeWindowHandle;$res=[IntPtr]::Zero
     [void][DesktopNative]::SendMessageTimeout($eh,12,[IntPtr]::Zero,[string]$r.value,2,2000,[ref]$res)
     $actual=[DesktopNative]::ReadText($eh)
    }else{throw 'Control has no writable value'}
    @{verified=($actual -eq [string]$r.value);value=$actual} | ConvertTo-Json -Compress
   } else {
    $pat=$null
    if($el.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern,[ref]$pat)) {$pat.Invoke()}
    elseif($el.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern,[ref]$pat)) {$pat.Select()}
    elseif($el.TryGetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern,[ref]$pat)) {$pat.Expand()}
    elseif($el.Current.ClassName -eq 'Button'){$res=[IntPtr]::Zero;[void][DesktopNative]::SendMessageTimeout([IntPtr]$el.Current.NativeWindowHandle,245,[IntPtr]::Zero,$null,2,2000,[ref]$res)}
    else {throw 'Control has no supported invoke pattern; use screenshot coordinates.'}
    '{"inputSent":true,"verified":false}'
   }
  }
  {$_ -in 'menus','menu'} {
   function ReadMenus([IntPtr]$menu,[string]$prefix) {
    $count=[DesktopNative]::GetMenuItemCount($menu)
    for($mi=0;$mi -lt $count;$mi++){
     $sb=[Text.StringBuilder]::new(512);[void][DesktopNative]::GetMenuString($menu,$mi,$sb,512,1024)
     $name=$sb.ToString();$sub=[DesktopNative]::GetSubMenu($menu,$mi);$state=[DesktopNative]::GetMenuState($menu,$mi,1024)
     if($sub -ne [IntPtr]::Zero){
      $refresh=[IntPtr]::Zero
      [void][DesktopNative]::SendMessageRaw($h,279,$sub,[IntPtr]$mi,2,2000,[ref]$refresh)
      ReadMenus $sub ($prefix+$name+'/')
     }
     elseif($name){@{name=$name;path=$prefix+$name;command=[DesktopNative]::GetMenuItemID($menu,$mi);enabled=(($state -band 3) -eq 0);checked=(($state -band 8) -ne 0)}}
    }
   }
   $menus=@(ReadMenus ([DesktopNative]::GetMenu($h)) '')
   if($r.action -eq 'menus'){ConvertTo-Json -InputObject $menus -Depth 5 -Compress}
   else{
    $match=@($menus|Where-Object {$_.command -eq $r.command -and $_.enabled})
    if($match.Count -ne 1){throw 'Menu command missing, disabled or ambiguous'}
    $res=[IntPtr]::Zero;[void][DesktopNative]::SendMessageTimeout($h,273,[IntPtr][int]$r.command,$null,2,2000,[ref]$res)
    '{"inputSent":true,"verified":false}'
   }
  }
  default {throw 'Unknown desktop action'}
 }
} catch { @{error=$_.Exception.Message} | ConvertTo-Json -Compress }
finally {if($locked){$mutex.ReleaseMutex()};$mutex.Dispose()}


}
if($Persistent){
 while($null -ne ($line=[Console]::ReadLine())){
  $requestId=$null
  try {
   $r=$line|ConvertFrom-Json;$requestId=$r.requestId
   if(!$requestId){throw 'Missing requestId'}
   $json=Invoke-DesktopRequest $r
   # Embed the original JSON unchanged: ConvertFrom-Json would unwrap []/[one].
   $response='{"requestId":'+($requestId|ConvertTo-Json -Compress)+',"result":'+[string]$json+'}' 
  }catch{$response=@{requestId=$requestId;result=@{error=$_.Exception.Message}}|ConvertTo-Json -Depth 4 -Compress}
  [Console]::WriteLine($response);[Console]::Out.Flush()
 }
}else{
 $r=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Request))|ConvertFrom-Json
 $json=Invoke-DesktopRequest $r
 Write-Output $json
 if(($json|ConvertFrom-Json).error){exit 1}
}
