$data = Join-Path $env:APPDATA 'onemail-windows\data'
$settingsPath = Join-Path $data 'settings.json'
$statePath = Join-Path $data 'lan-state.json'

$settings = Get-Content -LiteralPath $settingsPath -Raw | ConvertFrom-Json
$settings.sync.lan.enabled = $false
$settings.sync.lan.peerUrl = ''
$settings.sync.lan.lastSyncAt = $null
$settings | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath $settingsPath -Encoding utf8

if (Test-Path -LiteralPath $statePath) {
  Remove-Item -LiteralPath $statePath -Force
}

Get-Content -LiteralPath $settingsPath -Raw | ConvertFrom-Json | Select-Object -ExpandProperty sync | Select-Object -ExpandProperty lan
