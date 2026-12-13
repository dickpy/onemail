$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root 'release\win-unpacked\onemail.exe'
$log = Join-Path $root 'onemail-debug.log'
$stdout = Join-Path $root 'onemail-stdout.log'
$stderr = Join-Path $root 'onemail-stderr.log'
Remove-Item -LiteralPath $log, $stdout, $stderr -Force -ErrorAction SilentlyContinue
$process = Start-Process -FilePath $exe `
  -ArgumentList '--enable-logging', "--log-file=$log", '--remote-debugging-port=9224' `
  -WorkingDirectory (Split-Path -Parent $exe) `
  -RedirectStandardOutput $stdout `
  -RedirectStandardError $stderr `
  -PassThru
Start-Sleep -Seconds 8
"PID=$($process.Id) hasExited=$($process.HasExited)"
Get-Process onemail -ErrorAction SilentlyContinue | Select-Object Id,StartTime,MainWindowTitle
Write-Output '---stderr---'
Get-Content -LiteralPath $stderr -Tail 30 -ErrorAction SilentlyContinue
Write-Output '---log---'
Get-Content -LiteralPath $log -Tail 30 -ErrorAction SilentlyContinue
