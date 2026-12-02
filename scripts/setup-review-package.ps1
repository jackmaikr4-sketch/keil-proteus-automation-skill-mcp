param([string]$KeilExe='D:\Keil_v5\UV4\UV4.exe',[string]$ProteusExe='D:\Program Files (x86)\Labcenter Electronics\Proteus 8 Professional\BIN\PDS.EXE')
$ErrorActionPreference='Stop'
$packageRoot=Split-Path $PSScriptRoot -Parent
$configPath=Join-Path $packageRoot 'config.json'
if(Test-Path -LiteralPath $configPath){Copy-Item -LiteralPath $configPath -Destination ($configPath+'.backup-'+[guid]::NewGuid())}
$exampleRoot=Join-Path $packageRoot 'examples'
[void](New-Item -ItemType Directory -Force -Path $exampleRoot)
$settings=@{keilExe=$KeilExe;proteusExe=$ProteusExe;allowedRoots=@($exampleRoot);buildTimeoutMs=120000;desktopTimeoutMs=30000}
[IO.File]::WriteAllText($configPath,($settings|ConvertTo-Json -Depth 4),[Text.UTF8Encoding]::new($false))
& (Join-Path $PSScriptRoot 'install.ps1')
