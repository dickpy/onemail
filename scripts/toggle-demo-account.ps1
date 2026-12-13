param([switch]$Enable)

$accountsPath = Join-Path $env:APPDATA 'onemail-windows\data\accounts.json'
$utf8 = [System.Text.UTF8Encoding]::new($false)
$accounts = [IO.File]::ReadAllText($accountsPath, $utf8) | ConvertFrom-Json
foreach ($account in $accounts) {
  if ($account.id -eq 'demo-account') {
    $account.enabled = [bool]$Enable
  }
}
[IO.File]::WriteAllText($accountsPath, ($accounts | ConvertTo-Json -Depth 20), $utf8)
