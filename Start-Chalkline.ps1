$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (!(Get-Command node -ErrorAction SilentlyContinue)) { throw 'Install Node.js 22 or later.' }
if (!$env:PORT) { $env:PORT = '8765' }
if (!$env:MONGODB_URI) {
  $env:MONGODB_URI = 'mongodb://127.0.0.1:27865/chalkline'
  $client = [Net.Sockets.TcpClient]::new()
  try { $running = $client.ConnectAsync('127.0.0.1',27865).Wait(500) } catch { $running = $false } finally { $client.Dispose() }
  if (!$running) {
    $mongo = $env:MONGOD_PATH
    if (!$mongo) { $cmd = Get-Command mongod.exe -ErrorAction SilentlyContinue; if ($cmd) { $mongo=$cmd.Source } }
    if (!$mongo -and (Test-Path '.local/mongod-path.txt')) { $mongo=(Get-Content '.local/mongod-path.txt' -Raw).Trim() }
    if (!$mongo) {
      $mongo=Get-ChildItem 'C:\Program Files\MongoDB\Server\*\bin\mongod.exe' -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
    }
    if (!$mongo) { throw 'Install MongoDB Community Server, set MONGOD_PATH, or supply MONGODB_URI for Atlas.' }
    $db=New-Item -ItemType Directory -Force '.local/boards'
    $log=Join-Path $db.FullName 'mongod.log'
    $argsList='--bind_ip 127.0.0.1 --port 27865 --dbpath "'+$db.FullName+'" --logpath "'+$log+'"'
    Start-Process -FilePath $mongo -ArgumentList $argsList -WindowStyle Hidden
    $ready=$false
    for ($i=0; $i -lt 30; $i++) {
      $probe=[Net.Sockets.TcpClient]::new()
      try { $ready=$probe.ConnectAsync('127.0.0.1',27865).Wait(500) } catch {} finally { $probe.Dispose() }
      if ($ready) {break}; Start-Sleep -Milliseconds 400
    }
    if (!$ready) {throw "MongoDB did not start. See $log"}
  }
}
if ((Test-Path 'standalone.cjs') -and (Test-Path 'dist/app.js')) {
  $entry='standalone.cjs'
} else {
  if (!(Test-Path 'node_modules/express')) {npm.cmd install; if ($LASTEXITCODE) {throw 'npm install failed'}}
  npm.cmd run build
  if ($LASTEXITCODE) {throw 'Frontend build failed'}
  $entry='server.cjs'
}
Write-Host "Open http://localhost:$env:PORT in your browser. Leave this window open during the demo."
node $entry
exit $LASTEXITCODE
