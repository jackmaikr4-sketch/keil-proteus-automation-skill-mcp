$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath('D:\课程\任务')
$old=Join-Path $root '任务1-1\功能1'
$tasks=Get-Content -LiteralPath (Join-Path $old '制作清单.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$report=@()
foreach($t in $tasks){
 $dest=Join-Path $root ('任务'+$t.id+'\功能1')
 foreach($kind in @('software','hardware')){
  $src=[IO.Path]::GetFullPath([string]$t.$kind)
  $leaf=if($kind -eq 'software'){'软件'}else{'硬件'}
  $dst=[IO.Path]::GetFullPath((Join-Path $dest $leaf))
  if(!$src.StartsWith($root+'\') -or !$dst.StartsWith($root+'\')){throw 'Path outside task root'}
  if((Test-Path -LiteralPath $dst) -and (Test-Path -LiteralPath $src)){throw "Both source and destination exist: $dst"}
  $scan=if(Test-Path -LiteralPath $src){$src}else{$dst}; $before=@(Get-ChildItem -LiteralPath $scan -File -Recurse | ForEach-Object { @{relative=$_.FullName.Substring($scan.Length+1);sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash} })
  New-Item -ItemType Directory -Path $dest -Force | Out-Null
  if(Test-Path -LiteralPath $src){Move-Item -LiteralPath $src -Destination $dst}
  foreach($f in $before){if((Get-FileHash -LiteralPath (Join-Path $dst $f.relative) -Algorithm SHA256).Hash -ne $f.sha256){throw 'Migration hash mismatch'}}
  if($kind -eq 'software'){foreach($p in $t.programs){$p.file=$dst+$p.file.Substring($src.Length)}}
  $t.$kind=$dst
  $report+=@{task=$t.id;source=$src;destination=$dst;files=$before;verified=$true}
 }
}
$tasks | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath (Join-Path $root '制作清单.json') -Encoding UTF8
$report | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath (Join-Path $root '目录迁移凭证.json') -Encoding UTF8
foreach($name in @('固件编译汇总.json','源码指纹.json','C51安装与验证.md')){Copy-Item -LiteralPath (Join-Path $old $name) -Destination (Join-Path $root $name)}
$configPath=Join-Path (Get-Location) 'config.json'
Copy-Item -LiteralPath $configPath -Destination ($configPath+'.before-course-migration.bak')
$cfg=Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
if($cfg.allowedRoots -notcontains $root){$cfg.allowedRoots+= $root}
$cfg | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $configPath -Encoding UTF8
Write-Output ('Migrated and hash-verified '+$report.Count+' directories.')
