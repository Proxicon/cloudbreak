param([switch]$Stop,[switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$url = 'http://127.0.0.1:4173'
$root = Split-Path $PSScriptRoot -Parent
$sha = [System.Security.Cryptography.SHA256]::Create()
$identity = ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes((Join-Path $root 'dist').ToLowerInvariant())))).Replace('-','').ToLowerInvariant()
$startupMutex = New-Object System.Threading.Mutex($false, ('Local\Cloudbreak-' + $identity))
$ownsMutex = $false
try {
  try { $ownsMutex = $startupMutex.WaitOne(10000) } catch [System.Threading.AbandonedMutexException] { $ownsMutex = $true }
  if (!$ownsMutex) { throw 'Cloudbreak is already starting. Try Play again in a moment.' }
function Health { try { Invoke-RestMethod "$url/__cloudbreak/health" -TimeoutSec 1 } catch { $null } }
$health = Health
if ($Stop) {
  if (!$health) { Write-Host 'Cloudbreak is already stopped.'; exit 0 }
  if ($health.app -ne 'cloudbreak-works' -or $health.identity -ne $identity) { throw 'This port belongs to another application. It was left running.' }
  $state = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'server-state.json') -Raw | ConvertFrom-Json
  if ($state.identity -ne $identity -or $state.pid -ne $health.pid) { throw 'Server ownership could not be verified.' }
  Invoke-RestMethod "$url/__cloudbreak/stop" -Method Post -Headers @{'X-Cloudbreak-Token'=$state.token} | Out-Null
  Write-Host 'Cloudbreak server stopped. Close the game tab to release its graphics.'
  exit 0
}
if (!(Test-Path -LiteralPath (Join-Path $root 'dist\index.html'))) { throw 'The built game is missing from dist. Run pnpm install --frozen-lockfile and pnpm run build in the repository first.' }
if (!$health) {
  $runtime = Join-Path $PSScriptRoot 'node.exe'
  if (!(Test-Path -LiteralPath $runtime)) {
    $node = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (!$node) { throw 'Install Node.js 24 and reopen the launcher.' }
    $runtime = $node.Source
  }
  Start-Process -FilePath $runtime -ArgumentList ('"' + (Join-Path $PSScriptRoot 'server.mjs') + '"') -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput (Join-Path $PSScriptRoot 'server.log') -RedirectStandardError (Join-Path $PSScriptRoot 'server-error.log') | Out-Null
  for ($attempt=0; $attempt -lt 20; $attempt++) { Start-Sleep -Milliseconds 250; $health=Health; if ($health) { break } }
}
if (!$health -or $health.app -ne 'cloudbreak-works' -or $health.identity -ne $identity) { throw 'Cloudbreak could not use port 4173. Another program may be using it. See runtime\server-error.log. No other program was stopped.' }
if (!$NoBrowser) {
  $edge = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'
  if (Test-Path -LiteralPath $edge) {
    # Keep the existing Edge profile and saves; request the discrete GPU at browser startup.
    Start-Process -FilePath $edge -ArgumentList @('--force_high_performance_gpu', $url)
  } else { Start-Process $url }
}
Write-Host 'Cloudbreak is ready. Use Stop Cloudbreak Works.cmd when finished.'


} finally {
  if ($ownsMutex) { $startupMutex.ReleaseMutex() }
  $startupMutex.Dispose()
}
