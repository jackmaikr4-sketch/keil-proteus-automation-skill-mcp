param([string]$Output,[int]$Count=25,[int]$Interval=100)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
New-Item -ItemType Directory -Force -Path $Output | Out-Null
for($i=0;$i -lt $Count;$i++){
 $b=New-Object Drawing.Bitmap 1920,1080
 $g=[Drawing.Graphics]::FromImage($b)
 $g.CopyFromScreen(0,0,0,0,$b.Size)
 $b.Save((Join-Path $Output ('frame-{0:D3}.png' -f $i)))
 $g.Dispose();$b.Dispose()
 Start-Sleep -Milliseconds $Interval
}
Write-Output "Saved $Count actual desktop captures to $Output"
