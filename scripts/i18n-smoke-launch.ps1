param(
  [int]$Port = 9333,
  [switch]$Packaged
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$testDir = Join-Path $env:TEMP ("onemail-i18n-test-" + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
New-Item -ItemType Directory -Path $testDir | Out-Null
$env:ONEMAIL_USER_DATA = $testDir
if ($Packaged) {
  $exe = Join-Path $root 'release\win-unpacked\onemail.exe'
  $arguments = @("--remote-debugging-port=$Port", '--demo')
} else {
  $exe = Join-Path $root 'node_modules\electron\dist\electron.exe'
  $arguments = @('.', "--remote-debugging-port=$Port", '--demo')
}
Start-Process -FilePath $exe -ArgumentList $arguments -WorkingDirectory $root -WindowStyle Hidden
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Milliseconds 500
  try {
    $result = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/json/version" -UseBasicParsing -TimeoutSec 2
    Write-Output $testDir
    Write-Output $result.Content
    exit 0
  } catch {
    continue
  }
}
Write-Error 'CDP endpoint did not start'
