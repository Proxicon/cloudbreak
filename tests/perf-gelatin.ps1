# Run in the repository root. No live browser profile is used.
param([string]$File="$HOME\Downloads\Cloudbreak-playground.json",
 [string]$GameUrl='http://127.0.0.1:4173/index.html',
 [string]$OutDir='planning/gelatin/evidence',
 [switch]$Baseline)
$env:DEFAULT_EDGE='1'
$env:STRESS_VALLEY='1'
$env:SOAK_VALLEY='1'
$env:WWQA=(New-Item -ItemType Directory -Force -Path $OutDir).FullName
$env:GAME=$GameUrl
$prefix='final'
$count=4
if($Baseline){$prefix='original';$count=3}
if(!(Test-Path -LiteralPath $File)){throw 'Missing valley export'}
foreach($i in 1..$count){
  $env:BLOCK=if($i -eq 4){'1'}else{$null}
  $name="$prefix$i"
  node tests/valley-perf.cjs $File $name *> "$env:WWQA/$name.log"
  $result=$LASTEXITCODE
  "$name $result" | Add-Content "$env:WWQA/benchmark.log"
  if($result){Get-Content "$env:WWQA/$name.log" -Tail 6;exit $result}
}
if(!$Baseline){node tests/compare-gelatin.cjs}
