$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath 'D:\课程\任务').Path.TrimEnd('\')
$prefix=$root+'\'
$all=@(Get-ChildItem -LiteralPath $root -Recurse -Force -File)
function Assert-InRoot([string]$p) {
 $resolved=[IO.Path]::GetFullPath($p)
 if(!$resolved.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)){throw "Outside target: $p"}
}
$links=@(Get-ChildItem -LiteralPath $root -Recurse -Force | Where-Object {($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0})
if($links.Count){throw 'Reparse points found; inspect before cleanup'}
$keep=@($all | Where-Object {
 $r=$_.FullName.Substring($prefix.Length)
 $r -match '^任务[^\\]+\\功能\d+\\软件\\(?:(?:sender|receiver)\\)?(?:main\.c|project\.uvproj|firmware(?:\.hex)?|led_blink(?:\.uvproj|\.uvopt|\.hex)?)$' -or
 $r -match '^任务[^\\]+\\功能\d+\\硬件\\(?:T\d+_\d+|LED Interval)\.pdsprj$'
})
$keepPaths=@{}; $hashes=@{}
foreach($f in $keep){$keepPaths[$f.FullName]=$true;$hashes[$f.FullName]=(Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash}
$projects=@($keep | Where-Object Extension -eq '.uvproj')
foreach($p in $projects){
 [xml]$xml=Get-Content -LiteralPath $p.FullName -Raw
 foreach($node in $xml.SelectNodes('//FilePath')){
  $ref=[IO.Path]::GetFullPath((Join-Path $p.DirectoryName $node.InnerText))
  if(!(Test-Path -LiteralPath $ref) -or !$keepPaths.ContainsKey($ref)){throw "Source dependency not retained: $ref"}
 }
}
$refs=@()
foreach($net in $all | Where-Object {$_.Name -eq 'current.SDF' -and $_.DirectoryName -match '接线复核'}){
 $s=[IO.File]::ReadAllText($net.FullName,[Text.Encoding]::GetEncoding(936))
 foreach($m in [regex]::Matches($s,'PROGRAM=([^,\r\n]+)')){
  $ref=$m.Groups[1].Value
  if(!(Test-Path -LiteralPath $ref) -or !$keepPaths.ContainsKey($ref)){throw "Firmware dependency not retained: $ref"}
  $refs+=$ref
 }
}
$remove=@($all | Where-Object {!$keepPaths.ContainsKey($_.FullName)})
foreach($f in $remove){Assert-InRoot $f.FullName}
$receipt=@{root=$root;date=(Get-Date).ToString('o');kept=@($keep.FullName);removed=@($remove.FullName);hashes=$hashes;firmwareReferences=$refs}
$receipt | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path (Split-Path $PSScriptRoot -Parent) 'artifacts\course-cleanup-receipt.json') -Encoding utf8
foreach($f in $remove){Remove-Item -LiteralPath $f.FullName -Force}
$dirs=@(Get-ChildItem -LiteralPath $root -Recurse -Force -Directory | Sort-Object {$_.FullName.Length} -Descending)
foreach($dir in $dirs){Assert-InRoot $dir.FullName;if(@(Get-ChildItem -LiteralPath $dir.FullName -Force).Count -eq 0){Remove-Item -LiteralPath $dir.FullName -Force}}
foreach($f in $keep){if((Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash -ne $hashes[$f.FullName]){throw "Retained file changed: $($f.FullName)"}}
[pscustomobject]@{Deleted=$remove.Count;Retained=$keep.Count;KeilProjects=$projects.Count;FirmwareReferences=$refs.Count;DeletedMB=[math]::Round(($remove | Measure-Object Length -Sum).Sum/1MB,2);HashesUnchanged=$true} | ConvertTo-Json
