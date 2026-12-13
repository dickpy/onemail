param(
    [switch]$Check
)

$ErrorActionPreference = 'Stop'
try {
    Add-Type -Path (Join-Path $PSScriptRoot 'winrt\WinRT.Runtime.dll')
    Add-Type -Path (Join-Path $PSScriptRoot 'winrt\Microsoft.Windows.SDK.NET.dll')
    $verifier = [Windows.Security.Credentials.UI.UserConsentVerifier]
    if ($Check) {
        $op = $verifier::CheckAvailabilityAsync()
    } else {
$op = $verifier::RequestVerificationAsync('解锁 onemail')
    }
    $count = 0
    while ($op.Status -eq 0 -and $count -lt 600) {
        Start-Sleep -Milliseconds 100
        $count++
    }
    if ($op.Status -eq 1) {
        $value = $op.GetResults()
        @{ ok = $true; result = $value.ToString() } | ConvertTo-Json -Compress
    } else {
        @{ ok = $false; result = $op.ErrorCode.ToString() } | ConvertTo-Json -Compress
    }
} catch {
    @{ ok = $false; result = $_.Exception.Message } | ConvertTo-Json -Compress
}
