$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$electron = Join-Path $root 'node_modules\electron\dist\electron.exe'
$env:ONEMAIL_USER_DATA = Join-Path $root '.dev-profile'
if ($env:ONEMAIL_FAKE_CLAUDE -eq '1') {
  $env:PATH = (Join-Path $PSScriptRoot 'fake-claude') + ';' + $env:PATH
}

Start-Process -FilePath $electron -ArgumentList '--remote-debugging-port=9333', '.', '--demo' -WorkingDirectory $root -WindowStyle Hidden | Out-Null
Start-Sleep -Seconds 6

try {
  Invoke-RestMethod 'http://127.0.0.1:9333/json/list' | ConvertTo-Json -Depth 4
} catch {
  Write-Output "CDP not ready: $($_.Exception.Message)"
}
