param([string]$ProtectDirectory)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
$data = Join-Path (Split-Path $PSScriptRoot -Parent) '.cloudbreak'
if ($ProtectDirectory) {
  # The launcher passes a new, empty staging directory and sends its random
  # passphrase through stdin. Protect both the data and its future children.
  $dir = Get-Item -LiteralPath $ProtectDirectory
  if (!$dir.PSIsContainer -or $dir.Parent.FullName -ne $data -or $dir.Name -notmatch '^setup-[a-zA-Z0-9]{6}$' -or
      ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) -or (Get-ChildItem -LiteralPath $dir.FullName -Force)) {
    throw 'Expected a new local setup directory.'
  }
  $me = [Security.Principal.WindowsIdentity]::GetCurrent().User
  $acl = $dir.GetAccessControl()
  $acl.SetAccessRuleProtection($true, $false)
  $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($me, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'))
  $dir.SetAccessControl($acl)
  $value = [Console]::In.ReadToEnd()
  if ($value -cnotmatch '^[a-zA-Z0-9_-]{32}$') { throw 'Invalid setup input.' }
  $protected = [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($value), $null, $scope)
  [IO.File]::WriteAllBytes((Join-Path $dir.FullName 'parent.dpapi'), $protected)
  exit 0
}

# Only this deliberately opened helper displays the local parent passphrase.
# The normal browser login and Manage pilots & devices handle access.
Add-Type -AssemblyName System.Windows.Forms
try {
  $file = Join-Path $data 'local-4173\parent.dpapi'
  $plain = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file), $null, $scope)
} catch {
  throw 'Start Cloudbreak first and use the Windows account that created this local world.'
}
$window = [Windows.Forms.Form]::new()
$window.Text = 'Cloudbreak local parent access'
$window.StartPosition = 'CenterScreen'
$window.FormBorderStyle = 'FixedDialog'
$window.MaximizeBox = $false
$window.ClientSize = [Drawing.Size]::new(480, 146)
$message = [Windows.Forms.Label]::new()
$message.SetBounds(16, 14, 450, 62)
$message.Text = "Use this passphrase in Manage pilots & devices on this PC only.`r`nApprove this device, then create a pilot and choose a four-digit PIN.`r`nKeep the passphrase private. Press Ctrl+C to copy the selected text."
$box = [Windows.Forms.TextBox]::new()
$box.SetBounds(16, 76, 448, 24)
$box.ReadOnly = $true
$box.Text = [Text.Encoding]::UTF8.GetString($plain)
[Array]::Clear($plain, 0, $plain.Length)
$done = [Windows.Forms.Button]::new()
$done.Text = 'Close'
$done.SetBounds(376, 108, 88, 26)
$done.DialogResult = 'OK'
$window.CancelButton = $done
$window.Controls.AddRange(@($message, $box, $done))
$window.Add_Shown({$box.Select(); $box.SelectAll()})
try { [void]$window.ShowDialog() } finally { $box.Clear(); $window.Dispose() }
