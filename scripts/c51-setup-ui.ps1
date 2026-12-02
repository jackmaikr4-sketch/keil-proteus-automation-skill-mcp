param([string]$Action='inspect',[string]$Name,[string]$Id,[string]$Value)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
Add-Type 'using System;using System.Runtime.InteropServices; public class InstallNative{[DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h,uint m,IntPtr w,string l);}'
$w=[Windows.Automation.AutomationElement]::RootElement.FindFirst([Windows.Automation.TreeScope]::Children,[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty,'Setup Keil C51 Version 9.61'))
if(!$w){throw 'Installer window missing'}
$all=@($w.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition))
if($Action -ne 'inspect'){
 $els=@($all|Where-Object {(!$Name -or $_.Current.Name -eq $Name) -and (!$Id -or $_.Current.AutomationId -eq $Id)})
 if($els.Count -ne 1){throw "Ambiguous selector $($els.Count)"}
 if($Action -eq 'invoke'){[void][InstallNative]::SendMessage([IntPtr]$els[0].Current.NativeWindowHandle,0xF5,[IntPtr]::Zero,$null)}
 if($Action -eq 'set'){[void][InstallNative]::SendMessage([IntPtr]$els[0].Current.NativeWindowHandle,0xC,[IntPtr]::Zero,$Value)}
 if($Action -eq 'toggle'){$els[0].GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern).Toggle()}
 Start-Sleep -Milliseconds 400
}
$all=@($w.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition))
$all|ForEach-Object {$c=$_.Current;$v=$null;$p=$null;if($_.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$p)){$v=$p.Current.Value};[pscustomobject]@{name=$c.Name;id=$c.AutomationId;class=$c.ClassName;enabled=$c.IsEnabled;value=$v}}|ConvertTo-Json -Compress
