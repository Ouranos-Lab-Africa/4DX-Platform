# Sets up and starts 4DX locally at http://localhost:3000.
#   setup-4dx.cmd : first time, and after code changes (packages, tables, demo company, build, start)
#   start-4dx.cmd : just start it (-StartOnly) and open it in the browser
#   stop-4dx.cmd  : stop it (-StopOnly)
# 4DX runs without a window. What it prints goes to server-4dx.log.
# The database is a private PostgreSQL in the .localdb folder, port 55433. No Docker, and no
# connection to the PostgreSQL services already on this PC.
param([switch]$StartOnly, [switch]$StopOnly)
$ErrorActionPreference = 'Continue'
$root = $PSScriptRoot
Set-Location $root
$env:Path = (Join-Path $root 'node_modules\.bin') + ';' + $env:Path
$fe = Join-Path $root '4dx-frontend'
Start-Transcript -Path (Join-Path $root 'setup-4dx.log') -Force | Out-Null
function Fail($m) { Write-Host ''; Write-Host "SETUP STOPPED: $m" -ForegroundColor Red; Stop-Transcript | Out-Null; exit 1 }
function Run($label, $cmd, $dir) {
  Write-Host ''; Write-Host "== $label" -ForegroundColor Cyan
  Push-Location $dir
  & cmd /c "$cmd 2>&1" | Out-Host
  $code = $LASTEXITCODE
  Pop-Location
  if ($code -ne 0) { Fail "$label failed (see above)." }
}
# Missing, or older than the list of packages the code asks for
function NeedsPackages($dir) {
  $have = Join-Path $dir 'node_modules\.package-lock.json'
  if (-not (Test-Path $have)) { return $true }
  return (Get-Item (Join-Path $dir 'package-lock.json')).LastWriteTime -gt (Get-Item $have).LastWriteTime
}
Write-Host '=== 4DX rebuild: setup ===' -ForegroundColor Cyan

# Stop an old 4DX server on port 3000 (only if it belongs to a 4DX folder)
$ids = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
foreach ($id in $ids) {
  $c = (Get-CimInstance Win32_Process -Filter "ProcessId=$id").CommandLine
  if ($c -match '4dx') { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue; Write-Host 'Stopped the old 4DX server.' }
  else { Fail "Port 3000 is used by another program: $c" }
}

# Close the window the old server ran in, so they don't pile up
Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" | Where-Object { $_.CommandLine -match 'title 4DX - http://localhost:3000' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

if ($StopOnly) { Write-Host '4DX is stopped.'; Stop-Transcript | Out-Null; exit 0 }

# Private database
$bin = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\initdb.exe' -ErrorAction SilentlyContinue | Sort-Object { [int]$_.Directory.Parent.Name } -Descending | Select-Object -First 1 | ForEach-Object { $_.DirectoryName }
if (-not $bin) { Fail 'PostgreSQL is not installed in C:\Program Files\PostgreSQL.' }
$data = Join-Path $root '.localdb'
$port = 55433
if (-not (Test-Path (Join-Path $data 'PG_VERSION'))) {
  Write-Host 'Creating the private database...'
  $pwf = Join-Path $env:TEMP 'fourdx-pw.txt'
  [IO.File]::WriteAllText($pwf, 'fourdx_local_dev')
  & "$bin\initdb.exe" -D $data -U postgres -A scram-sha-256 "--pwfile=$pwf" -E UTF8 --locale=C | Out-Host
  $code = $LASTEXITCODE
  Remove-Item $pwf -Force
  if ($code -ne 0) { Fail 'Could not create the private database.' }
}
$env:PGPASSWORD = 'fourdx_local_dev'
& "$bin\pg_isready.exe" -h localhost -p $port *> $null
if ($LASTEXITCODE -ne 0) {
  $log = Join-Path $root 'localdb.log'
  Start-Process "$bin\pg_ctl.exe" -ArgumentList "start -D `"$data`" -l `"$log`" -o `"-p $port -c listen_addresses=localhost`"" -WindowStyle Hidden
  $ready = $false
  for ($i = 0; $i -lt 60; $i++) { Start-Sleep 2; & "$bin\pg_isready.exe" -h localhost -p $port *> $null; if ($LASTEXITCODE -eq 0) { $ready = $true; break } }
  if (-not $ready) { Fail 'The private database did not start. See localdb.log.' }
}
$exists = & "$bin\psql.exe" -h localhost -p $port -U postgres -tAc "select 1 from pg_database where datname='fourdx_rebuild'"
if ("$exists".Trim() -ne '1') { & "$bin\createdb.exe" -h localhost -p $port -U postgres fourdx_rebuild; if ($LASTEXITCODE -ne 0) { Fail 'Could not create fourdx_rebuild.' } }
Write-Host 'Database ready.' -ForegroundColor Green
$env:DATABASE_URL = "postgresql://postgres:fourdx_local_dev@localhost:$port/fourdx_rebuild"
$env:DIRECT_URL = $env:DATABASE_URL

if (-not $StartOnly) {
  if (NeedsPackages $root) { Run 'Install packages (root)' 'npm install --no-audit --no-fund' $root }
  if (NeedsPackages $fe) { Run 'Install packages (frontend)' 'npm install --no-audit --no-fund' $fe }
  # Only the demo company is in here, and it's loaded again below
  Run 'Create tables' 'prisma db push --accept-data-loss' $root
  Run 'Generate database client' 'prisma generate' $root
  Run 'Load demo company' 'prisma db seed' $root
  Run 'Build the app (a few minutes)' 'npm run build' $fe
}
$serverLog = Join-Path $root 'server-4dx.log'
$next = Join-Path $fe 'node_modules\next\dist\bin\next'
Start-Process cmd -ArgumentList "/c `"node `"$next`" start > `"$serverLog`" 2>&1`"" -WorkingDirectory $fe -WindowStyle Hidden
$up = $false
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep 1
  try { $r = Invoke-WebRequest 'http://localhost:3000/login' -UseBasicParsing -TimeoutSec 10; if ($r.StatusCode -eq 200) { $up = $true; break } } catch {}
}
if (-not $up) { Get-Content $serverLog -Tail 30 | Out-Host; Fail '4DX did not start. See server-4dx.log.' }
# Open it in Edge, or in the usual browser if Edge isn't there
try { Start-Process msedge 'http://localhost:3000' -ErrorAction Stop } catch { Start-Process 'http://localhost:3000' }
Write-Host ''
Write-Host 'DONE. 4DX is running at http://localhost:3000  (md@acme.test / password123)' -ForegroundColor Green
Write-Host 'You can close this window. To stop 4DX, open stop-4dx.'
Stop-Transcript | Out-Null
