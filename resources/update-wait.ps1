param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [string]$InstallerArgs = '',
  [Parameter(Mandatory = $true)][string]$Message,
  [Parameter(Mandatory = $true)][string]$FailedMessage,
  [string]$IconPath = '',
  [string]$Title = 'onemail',
  [string]$LogPath = ''
)

# Shown by the updater after the app quits and before the new version starts.
# It starts the silent NSIS installer, keeps a visible progress window on screen
# while the installer runs, and closes when the installer exits.
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$form = New-Object System.Windows.Forms.Form
$form.Text = $Title
$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
$form.ClientSize = New-Object System.Drawing.Size(420, 122)
$form.TopMost = $true
$form.ShowInTaskbar = $true
$form.MaximizeBox = $false
$form.MinimizeBox = $false
$form.ControlBox = $false
$form.BackColor = [System.Drawing.Color]::White
$form.AutoScaleMode = [System.Windows.Forms.AutoScaleMode]::Dpi

try {
  if ($IconPath -and (Test-Path -LiteralPath $IconPath)) {
    $form.Icon = New-Object System.Drawing.Icon($IconPath)
  } elseif (Test-Path -LiteralPath $Installer) {
    $form.Icon = [System.Drawing.Icon]::ExtractAssociatedIcon($Installer)
  }
} catch { }

$label = New-Object System.Windows.Forms.Label
$label.Text = $Message
$label.AutoSize = $false
$label.Location = New-Object System.Drawing.Point(24, 24)
$label.Size = New-Object System.Drawing.Size(372, 46)
$label.Font = New-Object System.Drawing.Font('Microsoft YaHei UI', 10.5, [System.Drawing.FontStyle]::Regular)
$label.TextAlign = [System.Drawing.ContentAlignment]::MiddleLeft
$label.ForeColor = [System.Drawing.Color]::FromArgb(32, 33, 36)

$bar = New-Object System.Windows.Forms.ProgressBar
$bar.Style = [System.Windows.Forms.ProgressBarStyle]::Marquee
$bar.MarqueeAnimationSpeed = 28
$bar.Location = New-Object System.Drawing.Point(24, 82)
$bar.Size = New-Object System.Drawing.Size(372, 14)

$form.Controls.Add($label)
$form.Controls.Add($bar)

$script:exitCode = -1
$script:started = $false

function Write-WaitLog([string]$line) {
  if (-not $LogPath) { return }
  try {
    $dir = Split-Path -Parent $LogPath
    if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    Add-Content -LiteralPath $LogPath -Value ("{0} {1}" -f (Get-Date).ToString('o'), $line) -Encoding UTF8
  } catch { }
}

$form.Add_Shown({
  $form.Activate()
  $form.Refresh()
  [System.Windows.Forms.Application]::DoEvents()
  Write-WaitLog ("helper-start installer=" + $Installer + " args=" + $InstallerArgs)
  try {
    $argList = @()
    if ($InstallerArgs) {
      $trimmed = $InstallerArgs.Trim()
      if (($trimmed.StartsWith('"') -and $trimmed.EndsWith('"')) -or ($trimmed.StartsWith("'") -and $trimmed.EndsWith("'"))) {
        $trimmed = $trimmed.Substring(1, $trimmed.Length - 2)
      }
      $argList = @($trimmed -split '\s+' | Where-Object { $_ })
    }
    Write-WaitLog ("helper-args parsed=" + ($argList -join '|'))
    $script:installerProcess = Start-Process -FilePath $Installer -ArgumentList $argList -PassThru
    $script:started = $true
    Write-WaitLog ("installer-started pid=" + $script:installerProcess.Id)
  } catch {
    $script:started = $false
    Write-WaitLog ("installer-start-failed " + $_.Exception.Message)
  }
  if ($script:started) {
    while ($true) {
      try {
        if ($script:installerProcess.WaitForExit(80)) { break }
      } catch {
        Write-WaitLog ("wait-error " + $_.Exception.Message)
        break
      }
      [System.Windows.Forms.Application]::DoEvents()
    }
    try {
      $script:installerProcess.WaitForExit()
      $script:exitCode = $script:installerProcess.ExitCode
    } catch { $script:exitCode = -1 }
  }
  Write-WaitLog ("installer-exit code=" + $script:exitCode)
  if ($script:exitCode -ne 0) {
    $label.Text = $FailedMessage
    $bar.Visible = $false
    $form.Refresh()
    Write-WaitLog "helper-show-failure"
    $until = (Get-Date).AddSeconds(8)
    while ((Get-Date) -lt $until) {
      [System.Windows.Forms.Application]::DoEvents()
      Start-Sleep -Milliseconds 60
    }
  }
  $form.Close()
})

[void]$form.ShowDialog()
if ($script:exitCode -eq 0) { exit 0 } else { exit 1 }
