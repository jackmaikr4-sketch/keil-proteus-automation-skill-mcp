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
 // A command that opens a modal dialog does not return until the dialog closes.
 // Stop waiting as soon as the owner is disabled; other commands still run to completion.
 public static void MenuCommand(IntPtr h,int command,int timeout) {
  using(var done=new System.Threading.ManualResetEventSlim(false)) {
   var signal=done;
   var sender=new System.Threading.Thread(()=>{IntPtr r;SendMessageTimeout(h,273,(IntPtr)command,null,2,(uint)timeout,out r);try{signal.Set();}catch(ObjectDisposedException){}});
   sender.IsBackground=true;sender.Start();
   var clock=System.Diagnostics.Stopwatch.StartNew();
   while(clock.ElapsedMilliseconds<timeout+100 && !done.Wait(15) && IsWindowEnabled(h)){}
  }
 }
 public static string ReadText(IntPtr h) { var b=new StringBuilder(32768); IntPtr r; SendMessageRead(h,13,(IntPtr)b.Capacity,b,2,2000,out r); return b.ToString(); }
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool IsChild(IntPtr parent,IntPtr child);
 [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetLastActivePopup(IntPtr h);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h,StringBuilder text,int size);
 delegate bool WindowVisitor(IntPtr h,IntPtr param);
 [DllImport("user32.dll")] static extern bool EnumWindows(WindowVisitor visit,IntPtr param);
 [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h,uint relation);
 // Searching the UIA desktop root asks every application, so one busy program (such as
 // Keil while building) can stall it for many seconds. List only this process's windows.
 // Owned dialogs are left out because UIA already exposes them below their owner.
 public static IntPtr[] ProcessWindows(uint pid) {
  var found=new System.Collections.Generic.List<IntPtr>();
  EnumWindows(delegate(IntPtr h,IntPtr unused) {
   uint owner;
   GetWindowThreadProcessId(h,out owner);
   if(owner==pid && IsWindowVisible(h) && GetWindow(h,4)==IntPtr.Zero)found.Add(h);
   return true;
  },IntPtr.Zero);
  return found.ToArray();
 }
 // Count top-level dialogs only. The common file dialog embeds native #32770
 // panels; UIA checks the active dialog's descendants separately below.
 [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h,uint flags);
 public static IntPtr ExportDialog(uint pid) {
  IntPtr result=IntPtr.Zero;
  int count=0;
  var name=new StringBuilder(64);
  WindowVisitor check=delegate(IntPtr h,IntPtr unused) {
   uint owner;
   GetWindowThreadProcessId(h,out owner);
   if(owner==pid && IsWindowVisible(h) && IsWindowEnabled(h) &&
      GetClassName(h,name,name.Capacity)>0 && name.ToString()=="#32770") {
    result=h;
    count++;
   }
   return true;
  };
  bool complete=EnumWindows(check,IntPtr.Zero);
  // Proteus can report the active radio button. GA_ROOT follows parents, not owners.
  IntPtr active=GetForegroundWindow();
  return complete && count==1 && (result==active ||
   (IsChild(result,active) && GetAncestor(active,2)==result)) ? result : IntPtr.Zero;
 }
 [StructLayout(LayoutKind.Sequential)] struct Key { public ushort vk,scan; public uint flags,time; public UIntPtr extra; }
 [StructLayout(LayoutKind.Sequential)] struct Mouse { public int x,y; public uint data,flags,time; public UIntPtr extra; }
 [StructLayout(LayoutKind.Explicit)] struct Payload { [FieldOffset(0)] public Key key; [FieldOffset(0)] public Mouse mouse; }
 [StructLayout(LayoutKind.Sequential)] struct Input { public uint type; public Payload payload; }
 [DllImport("user32.dll")] static extern uint SendInput(uint count,Input[] events,int size);
 public static void EnterModel(string model) {
  var events=new Input[model.Length*2];
  for(int i=0;i<events.Length;i++) {
   events[i].type=1;
   events[i].payload.key.scan=model[i/2];
   events[i].payload.key.flags=(uint)(4+2*(i%2)); // Unicode down/up
  }
  if(SendInput((uint)events.Length,events,Marshal.SizeOf(typeof(Input)))!=events.Length)
   throw new InvalidOperationException("Incomplete device input; inspect before continuing");
 }
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h,StringBuilder text,int size);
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
 # Touching the root loads the proxies that expose list items; it does not query other apps.
 [void][Windows.Automation.AutomationElement]::RootElement.Current.Name
 $top=@([DesktopNative]::ProcessWindows($proc.Id) | ForEach-Object {[Windows.Automation.AutomationElement]::FromHandle($_)})
 $main=@($top | Where-Object {$_.Current.ControlType -eq [Windows.Automation.ControlType]::Window} | Sort-Object { $_.Current.BoundingRectangle.Width * $_.Current.BoundingRectangle.Height } -Descending)
 if($main.Count -gt 0){$h=[IntPtr]$main[0].Current.NativeWindowHandle}
 if([DesktopNative]::IsIconic($h)){[void][DesktopNative]::ShowWindow($h,9)}
 if ($r.action -ne 'inspect') {
  if($r.maximize){[void][DesktopNative]::ShowWindow($h,3)}
  [uint32]$fp=0
  $ft=[DesktopNative]::GetWindowThreadProcessId([DesktopNative]::GetForegroundWindow(),[ref]$fp)
  $ct=[DesktopNative]::GetCurrentThreadId()
  # Do not steal focus from an active file dialog owned by this process.
  if($fp -ne $proc.Id){
   try {
    [void][DesktopNative]::AttachThreadInput($ct,$ft,$true)
    [void][DesktopNative]::BringWindowToTop($h)
    [void][DesktopNative]::SetForegroundWindow($h)
   } finally {[void][DesktopNative]::AttachThreadInput($ct,$ft,$false)}
  }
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
 # A modal dialog disables the main window; keys sent to the main window would be lost.
 if($r.action -in @('keys','text') -and ![DesktopNative]::IsWindowEnabled($h) -and [DesktopNative]::GetForegroundWindow() -eq $h){
  $popup=[DesktopNative]::GetLastActivePopup($h)
  if($popup -ne $h){
   [void][DesktopNative]::SetForegroundWindow($popup)
   Wait-DesktopIdle $proc 80 300
  }
  if($popup -eq $h -or [DesktopNative]::GetForegroundWindow() -ne $popup){throw 'A modal dialog is open but could not be focused; no input sent.'}
 }
 $root = if($main.Count){$main[0]}else{[Windows.Automation.AutomationElement]::FromHandle($h)}
 if($r.action -eq 'pick_input'){
  if($r.app -ne 'proteus' -or !$r.pid -or $r.device -cnotmatch '^[A-Za-z0-9][A-Za-z0-9._-]{0,39}\z'){throw 'Invalid device name or pid'}
  function Assert-Picker {
   $active=[DesktopNative]::GetForegroundWindow()
   [uint32]$owner=0
   [void][DesktopNative]::GetWindowThreadProcessId($active,[ref]$owner)
   $caption=[Text.StringBuilder]::new(128)
   [void][DesktopNative]::GetWindowText($active,$caption,128)
   if($owner -ne $proc.Id -or $active -eq $h -or $caption.ToString() -ne 'Pick Devices' -or [DesktopNative]::IsWindowEnabled($h)){throw 'Pick Devices is not the active modal dialog; inspect before continuing'}
  }
  $opening=[Diagnostics.Stopwatch]::StartNew()
  while($true){
   try{Assert-Picker;break}catch{if($opening.ElapsedMilliseconds -ge 4000){throw}}
   Start-Sleep -Milliseconds 25
  }
  # Qt exposes the window before the search edit has keyboard focus.
  Wait-DesktopIdle $proc 550 1200
  Assert-Picker
  [Windows.Forms.SendKeys]::SendWait('^a')
  Assert-Picker
  # Qt misreads a Unicode hyphen followed by a letter; send a physical minus instead.
  foreach($ch in $r.device.ToCharArray()){
   Assert-Picker
   if($ch -eq '-'){[Windows.Forms.SendKeys]::SendWait('-')}
   else{[DesktopNative]::EnterModel([string]$ch)}
   Start-Sleep -Milliseconds 35
  }
  # Short queries such as RES populate thousands of Qt results asynchronously.
  $searchMs=if($r.device.Length -le 4){2100}else{1000}
  Wait-DesktopIdle $proc $searchMs ($searchMs+600)
  Assert-Picker
  [Windows.Forms.SendKeys]::SendWait('{ENTER}')
  # Let Qt finish closing before UIA enumerates its short-lived sibling windows.
  $closing=[Diagnostics.Stopwatch]::StartNew()
  while(![DesktopNative]::IsWindowEnabled($h) -and $closing.ElapsedMilliseconds -lt 750){
   Start-Sleep -Milliseconds 20
  }
  '{"inputSent":true,"verified":false}';return
 }
 $exportControl=$r.action -in @('invoke','set_value') -and $r.scope -eq 'export'
 if ($r.action -in @('inspect','invoke','set_value')) {
 # While a modal dialog is open the disabled main window cannot be operated, so read
 # only that dialog (plus the main window element itself, without its descendants).
 $modalOnly=$null
 if(!$exportControl -and ($r.action -in @('invoke','set_value') -or $r.scope -in @('dialogs','export','fields')) -and ![DesktopNative]::IsWindowEnabled($h)){
  $popup=[DesktopNative]::GetLastActivePopup($h)
  if($popup -ne $h -and [DesktopNative]::IsWindowVisible($popup) -and [DesktopNative]::IsWindowEnabled($popup)){$modalOnly=[Windows.Automation.AutomationElement]::FromHandle($popup)}
 }
 # Include owned dialogs. Re-enumerate after focus changes, not for screenshots/clicks.
 $windows = if($exportControl){
  $opening=[Diagnostics.Stopwatch]::StartNew()
  do {
   $modal=[DesktopNative]::ExportDialog($proc.Id)
   if($modal -ne [IntPtr]::Zero){break}
   Start-Sleep -Milliseconds 25
  }while($opening.ElapsedMilliseconds -lt 2500)
  if($modal -eq [IntPtr]::Zero){throw "Expected exactly one foreground netlist dialog for control $($r.automationId)"}
  [Windows.Automation.AutomationElement]::FromHandle($modal)
 }elseif($modalOnly){$modalOnly}elseif ($r.action -eq 'inspect') {$top} else {
  @([DesktopNative]::ProcessWindows($proc.Id) | ForEach-Object {[Windows.Automation.AutomationElement]::FromHandle($_)})
 }
 $all = [Collections.Generic.List[object]]::new()
 # Cache the inspection fields in one UIA request per window traversal.
 $cache=[Windows.Automation.CacheRequest]::new()
 $fields=@('Name','AutomationId','ControlType','ClassName','IsEnabled','IsOffscreen')
 if($r.action -eq 'inspect'){$fields+=@('BoundingRectangle','NativeWindowHandle','IsValuePatternAvailable')}
 foreach($propertyName in $fields){
  $cache.Add([Windows.Automation.AutomationElement]::("${propertyName}Property"))
 }
 $cache.TreeScope=[Windows.Automation.TreeScope]::Element
 $filter=[Windows.Automation.Condition]::TrueCondition
 if($exportControl -or ($r.action -eq 'inspect' -and $r.scope -in @('dialogs','export','devices','fields'))){
  $classes=@('#32770')
  if($r.scope -in @('export','fields')){$classes+=@('Button','Edit')}
  if($r.scope -eq 'fields'){$classes+='Static'}
  $filters=@(foreach($cls in $classes){
   [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ClassNameProperty,$cls)
  })
  if($r.scope -eq 'devices'){
   $filters+=[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty,[Windows.Automation.ControlType]::ListItem)
  }
  $filter=if($filters.Count -eq 1){$filters[0]}else{[Windows.Automation.OrCondition]::new([Windows.Automation.Condition[]]$filters)}
 }elseif($r.action -in @('invoke','set_value') -and $r.class){
  $filter=[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ClassNameProperty,[string]$r.class,[Windows.Automation.PropertyConditionFlags]::IgnoreCase)
 }
 $cacheScope=$cache.Activate()
 try {
  if($modalOnly -and $r.action -eq 'inspect'){$all.Add($root.GetUpdatedCache($cache))}
  foreach ($win in $windows) {
   $all.Add($win.GetUpdatedCache($cache))
   $desc=$win.FindAll([Windows.Automation.TreeScope]::Descendants,$filter)
   foreach ($el in $desc) {
    if ($all.Count -ge 1600) {
     if ($r.action -ne 'inspect' -or $r.scope) {throw 'Control limit exceeded; cannot establish selector uniqueness'}
     break
    }
    $all.Add($el)
   }
  }
 }finally{$cacheScope.Dispose()}
 }
 $rect = [DesktopNative+RECT]::new(); [void][DesktopNative]::GetWindowRect($h,[ref]$rect)
 switch ($r.action) {
  'inspect' {
   $items = [Collections.Generic.List[object]]::new(); $i=0
   foreach ($el in $all) {
    try {
     $c=$el.Cached; $v=$null; $pat=$null
     if($c.BoundingRectangle.IsEmpty){continue}
     if($c.ClassName -eq 'Edit' -and $c.NativeWindowHandle){$v=[DesktopNative]::ReadText([IntPtr]$c.NativeWindowHandle)}
     elseif($el.GetCachedPropertyValue([Windows.Automation.AutomationElement]::IsValuePatternAvailableProperty) -eq $true -and $el.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$pat)) {$v=$pat.Current.Value}
     $items.Add(@{id=$i;name=$c.Name;automationId=$c.AutomationId;type=$c.ControlType.ProgrammaticName;class=$c.ClassName;enabled=$c.IsEnabled;offscreen=$c.IsOffscreen;value=$v;x=$c.BoundingRectangle.X;y=$c.BoundingRectangle.Y;width=$c.BoundingRectangle.Width;height=$c.BoundingRectangle.Height})
    } catch {if($r.scope){throw}}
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
   if($exportControl){
    # Validate the dialog and target in the same traversal, under one desktop lock.
    $dialogs=@($all | Where-Object {$_.Cached.ClassName -eq '#32770' -and $_.Cached.IsEnabled})
    if($dialogs.Count -ne 1 -or $dialogs[0].Cached.Name -notmatch $r.dialogPattern){
     throw 'Unexpected netlist dialog; inspect manually'
    }
    $dialog=$dialogs[0].Current
    if(!$dialog.IsEnabled -or $dialog.IsOffscreen -or $dialog.Name -ne $dialogs[0].Cached.Name -or [IntPtr]$dialog.NativeWindowHandle -ne $modal -or $modal -ne [DesktopNative]::ExportDialog($proc.Id)){
     throw 'Netlist dialog changed or not foreground; inspect manually'
    }
    if($r.expectedExportPath){
     $edits=@($all | Where-Object {$_.Cached.ClassName -eq 'Edit' -and $_.Cached.AutomationId -eq '1148' -and $_.Cached.IsEnabled -and !$_.Cached.IsOffscreen})
     if($edits.Count -ne 1 -or [DesktopNative]::ReadText([IntPtr]$edits[0].Current.NativeWindowHandle) -ne $r.expectedExportPath){
      throw 'Netlist destination changed before saving'
     }
    }
   }
   $matches=@(foreach($item in $all){
    $c=$item.Cached
    if((!$r.automationId -or $c.AutomationId -eq $r.automationId) -and (!$r.class -or $c.ClassName -eq $r.class) -and (!$r.name -or $c.Name -eq $r.name) -and (!$r.type -or $c.ControlType.ProgrammaticName -eq $r.type) -and !$c.IsOffscreen){$item}
   })
   if ($matches.Count -ne 1) {throw "Selector matched $($matches.Count) controls; require exactly one."}
   $el=$matches[0]
   $live=$el.Current
   if($exportControl -and ![DesktopNative]::IsChild([IntPtr]$dialog.NativeWindowHandle,[IntPtr]$live.NativeWindowHandle)){
    throw 'Netlist control does not belong to the active dialog'
   }
   if(!$live.IsEnabled -or $live.IsOffscreen -or ($r.automationId -and $live.AutomationId -ne $r.automationId) -or ($r.class -and $live.ClassName -ne $r.class) -or ($r.name -and $live.Name -ne $r.name) -or ($r.type -and $live.ControlType.ProgrammaticName -ne $r.type)){throw 'Selected control changed or disabled; inspect before continuing'}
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
    [DesktopNative]::MenuCommand($h,[int]$r.command,2000)
    '{"inputSent":true,"verified":false}'
   }
  }
  default {throw 'Unknown desktop action'}
 }
} catch {
 $cause=$_.Exception.GetBaseException()
 if($r.action -eq 'inspect' -and $cause -is [Windows.Automation.ElementNotAvailableException]){
  @{error='STALE_UIA: '+$cause.Message} | ConvertTo-Json -Compress
 }else{@{error=$_.Exception.Message} | ConvertTo-Json -Compress}
}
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
