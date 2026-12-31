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
  # The server acknowledges the stop before it drains workers and SQLite.
  $statePath = Join-Path $PSScriptRoot 'server-state.json'
  for ($attempt=0; $attempt -lt 240 -and (Test-Path -LiteralPath $statePath); $attempt++) { Start-Sleep -Milliseconds 250 }
  if (Test-Path -LiteralPath $statePath) { throw 'Cloudbreak is still shutting down. Allow the checkpoint to finish before restarting.' }
  Write-Host 'Cloudbreak server stopped. Close the game tab to release its graphics.'
  exit 0
}
foreach ($file in 'dist\crew.html','dist-server\index.mjs','dist-server\hydrology.mjs','dist-server\checkpoint.mjs') {
  if (!(Test-Path -LiteralPath (Join-Path $root $file))) { throw 'The built multiplayer game is incomplete. Run pnpm install --frozen-lockfile and pnpm run build first.' }
}
if (!$health) {
  $runtime = Join-Path $PSScriptRoot 'node.exe'
  if (!(Test-Path -LiteralPath $runtime)) {
    $node = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (!$node) { throw 'Install Node.js 24 and reopen the launcher.' }
    $runtime = $node.Source
  }
  $hostProcess = Start-Process -FilePath $runtime -ArgumentList ('"' + (Join-Path $PSScriptRoot 'server.mjs') + '" --local') -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput (Join-Path $PSScriptRoot 'server.log') -RedirectStandardError (Join-Path $PSScriptRoot 'server-error.log') -PassThru
  for ($attempt=0; $attempt -lt 120; $attempt++) { Start-Sleep -Milliseconds 250; $health=Health; if ($health -or $hostProcess.HasExited) { break } }
}
if (!$health -or $health.app -ne 'cloudbreak-works' -or $health.identity -ne $identity) { throw 'Cloudbreak could not use port 4173. Another program may be using it. See runtime\server-error.log. No other program was stopped.' }
if (!$health.multiplayer -or $health.temporary) { throw 'A different kind of Cloudbreak session is using port 4173. Stop it before opening the local multiplayer world.' }
if (!$NoBrowser) {
  $edge = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'
  if (Test-Path -LiteralPath $edge) {
    # Reuse the approved Edge profile and request the discrete GPU at startup.
    Start-Process -FilePath $edge -ArgumentList @('--force_high_performance_gpu', $url)
  } else { Start-Process $url }
}
Write-Host 'Cloudbreak is ready. Use Local Parent Access.cmd to approve this browser and create pilots.'
Write-Host 'Use Stop Cloudbreak Works.cmd when finished.'


} finally {
  if ($ownsMutex) { $startupMutex.ReleaseMutex() }
  $startupMutex.Dispose()
}
