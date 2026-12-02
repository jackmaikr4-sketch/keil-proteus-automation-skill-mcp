param([string]$OutputRoot=(Join-Path (Split-Path $PSScriptRoot -Parent) 'tia-portal/projects'),[switch]$DryRun)
$ErrorActionPreference='Stop'
if([string]::IsNullOrWhiteSpace($OutputRoot) -or ![IO.Path]::IsPathRooted($OutputRoot) -or $OutputRoot -match '(^|[\\/])(undefined|null)([\\/]|$)'){throw 'OutputRoot must be an explicit absolute directory, not undefined/null'}
$OutputRoot=[IO.Path]::GetFullPath($OutputRoot)
$p=Join-Path $OutputRoot 'SequenceSources23'
if($DryRun){Write-Output $p;exit 0}
$sourceRoot=Join-Path (Split-Path $PSScriptRoot -Parent) 'tia-portal/projects/P11_HMI_material'
foreach($name in @('build.mjs','Main.xml')){if(!(Test-Path -LiteralPath (Join-Path $sourceRoot $name))){throw 'Missing source template'}}
foreach($name in @('Steps.scl','build.mjs','Main.xml','MotorControl.xml')){
 $existing=Join-Path $p $name
 if(Test-Path -LiteralPath $existing){Copy-Item -LiteralPath $existing -Destination ($existing+'.bak.'+[guid]::NewGuid())}
}
New-Item -ItemType Directory -Force -Path $p | Out-Null
@'
FUNCTION_BLOCK "Steps"
VAR
 MotorStep : Int;
 LampStep : Int;
 LastStart : Bool;
 LastLamp : Bool;
 Up1 : TON_TIME;
 Up2 : TON_TIME;
 Down1 : TON_TIME;
 Down2 : TON_TIME;
 RedWait : TON_TIME;
 GreenWait : TON_TIME;
 AllWait : TON_TIME;
 A : Bool;
 B : Bool;
 C : Bool;
 R : Bool;
 G : Bool;
 Y : Bool;
END_VAR
BEGIN
 IF "StopMotor" THEN
  CASE #MotorStep OF
   1: #MotorStep := 5;
   2,3: #MotorStep := 4;
  END_CASE;
 ELSIF "StartMotor" AND NOT #LastStart AND #MotorStep = 0 THEN
  #MotorStep := 1;
 END_IF;
 #LastStart := "StartMotor";
 #Up1.TON(IN := #MotorStep = 1, PT := T#5s);
 #Up2.TON(IN := #MotorStep = 2, PT := T#5s);
 #Down1.TON(IN := #MotorStep = 4, PT := T#5s);
 #Down2.TON(IN := #MotorStep = 5, PT := T#5s);
 CASE #MotorStep OF
  1: IF #Up1.Q THEN #MotorStep := 2; END_IF;
  2: IF #Up2.Q THEN #MotorStep := 3; END_IF;
  4: IF #Down1.Q THEN #MotorStep := 5; END_IF;
  5: IF #Down2.Q THEN #MotorStep := 0; END_IF;
 END_CASE;
 #A := #MotorStep <> 0;
 #B := (#MotorStep >= 2) AND (#MotorStep <= 4);
 #C := #MotorStep = 3;
 IF "StartLamp" AND NOT #LastLamp AND #LampStep = 0 THEN #LampStep := 1; END_IF;
 #LastLamp := "StartLamp";
 #RedWait.TON(IN := #LampStep = 1, PT := T#2s);
 #GreenWait.TON(IN := #LampStep = 2, PT := T#3s);
 #AllWait.TON(IN := #LampStep = 3, PT := T#3m);
 CASE #LampStep OF
  1: IF #RedWait.Q THEN #LampStep := 2; END_IF;
  2: IF #GreenWait.Q THEN #LampStep := 3; END_IF;
  3: IF #AllWait.Q THEN #LampStep := 0; END_IF;
 END_CASE;
 #R := #LampStep > 0;
 #G := #LampStep >= 2;
 #Y := #LampStep = 3;
END_FUNCTION_BLOCK
DATA_BLOCK "Seq5"
"Steps"
BEGIN
END_DATA_BLOCK
FUNCTION "Tick5" : Void
BEGIN
 "Seq5"();
END_FUNCTION
'@ | Set-Content -Encoding UTF8 "$p\Steps.scl"
$base=Get-Content -Raw -Encoding UTF8 (Join-Path $sourceRoot 'build.mjs')
$base=$base.Substring(0,$base.LastIndexOf("block('MotorControl'"))
@'
block('MotorControl',101,[['顺序控制',new Net().call('Tick5')],['M1',new Net().coil('Seq5.A','M1')],['M2',new Net().coil('Seq5.B','M2')],['M3',new Net().coil('Seq5.C','M3')],['Red',new Net().coil('Seq5.R','Red')],['Green',new Net().coil('Seq5.G','Green')],['Yellow',new Net().coil('Seq5.Y','Yellow')]]);
'@ | ForEach-Object { ($base+$_) | Set-Content -Encoding UTF8 "$p\build.mjs" }
Copy-Item -LiteralPath (Join-Path $sourceRoot 'Main.xml') -Destination $p
Push-Location $p
try {node build.mjs;if($LASTEXITCODE){throw 'Source generation failed'}}finally{Pop-Location}