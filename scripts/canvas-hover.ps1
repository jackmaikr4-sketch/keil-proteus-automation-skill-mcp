param([Parameter(Mandatory=$true)][int]$TargetPid,[Parameter(Mandatory=$true)][int]$X,[Parameter(Mandatory=$true)][int]$Y)
$ErrorActionPreference='Stop'
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class CanvasHover {
 [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr c);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 public struct POINT { public int X,Y; }
}
'@
[void][CanvasHover]::SetProcessDpiAwarenessContext([IntPtr](-4))
$mutex=[Threading.Mutex]::new($false,'Local\KeilProteusMcpDesktop');$locked=$false
try{
 try{$locked=$mutex.WaitOne(15000)}catch [Threading.AbandonedMutexException]{$locked=$true}
 if(!$locked){throw 'Desktop busy'}
 [uint32]$fg=0;[void][CanvasHover]::GetWindowThreadProcessId([CanvasHover]::GetForegroundWindow(),[ref]$fg)
 if($fg -ne $TargetPid){throw "Target not foreground (found $fg)"}
 [void][CanvasHover]::SetCursorPos($X,$Y);Start-Sleep -Milliseconds 120
 $p=[CanvasHover+POINT]::new();[void][CanvasHover]::GetCursorPos([ref]$p)
 @{x=$p.X;y=$p.Y}|ConvertTo-Json -Compress
}finally{if($locked){$mutex.ReleaseMutex()};$mutex.Dispose()}
