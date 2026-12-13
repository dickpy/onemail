$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root 'release\win-unpacked\onemail.exe'
if (-not (Test-Path -LiteralPath $exe)) {
  throw "onemail.exe not found: $exe"
}
Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe)
Start-Sleep -Seconds 6
Get-Process onemail -ErrorAction SilentlyContinue | Select-Object Id,StartTime,MainWindowTitle | Select-Object -First 5
