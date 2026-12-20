# Home Fleet operations

## Start a private test

Use Node 24, pnpm 11.25.0 and an empty checkout. Run `pnpm install --frozen-lockfile`, then `pnpm run build`. The server runs with Node's SQLite support and ws. No graphics card or browser is needed on the server.

In PowerShell, create a disposable world once from the repository root. Choose a new, unique parent passphrase with at least 12 characters. Do not put it in the command or in a committed file.

```powershell
$env:CLOUDBREAK_DATA = Join-Path $PWD '.cloudbreak/rehearsal'
$env:CLOUDBREAK_ADMIN = Read-Host -MaskInput 'Parent passphrase'
try { node dist-server/index.mjs --init } finally { Remove-Item Env:CLOUDBREAK_ADMIN }
node dist-server/index.mjs --check
node dist-server/index.mjs
```

Open [local Home Fleet](http://127.0.0.1:4190). On later starts use the same data path and skip initialisation. The server refuses to overwrite an existing world, create one implicitly or open an invalid save. Use Ctrl+C for a clean stop. `pnpm start` runs the separate solo host on 4173. Use an isolated checkout for `sh operations/verify.sh`, which owns ports 4173, 4291 and 4294. For a one-off checked backup, run `node dist-server/index.mjs --backup <new-directory>` with the source data path set.

The parent controls browser approval, revocation, PIN resets and recovery of unattended shared equipment. Use **Review** to load the device and pilot lists. A reset terminates that pilot's active session. Revoking a device removes its ability to see the roster or log in. The PIN is only one layer of access control. Keep the game on the private network.

## Build and release

Use an isolated checkout for release testing. Keep game data and deployment credentials outside the checkout.

