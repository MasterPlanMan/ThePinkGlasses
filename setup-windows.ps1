$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
function Test-SupportedNodeVersion($output) {
  foreach ($line in @($output)) {
    if ([string]$line -match '^v(\d+)\.\d+\.\d+\s*$') {
      $major = 0
      if ([int]::TryParse($Matches[1], [ref]$major) -and $major -ge 22) { return $true }
    }
  }
  return $false
}
try {
  # A launcher can inherit PowerShell 7 module paths. Use this host's own
  # encryption module instead of accidentally loading an incompatible copy.
  Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1') -ErrorAction Stop
  Set-Location -LiteralPath $PSScriptRoot
  if (!(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'helper.cjs'))) { throw 'Extract the whole ZIP first, then run Start Pink Glasses.cmd from the extracted folder.' }
  $dataDir = Join-Path $env:LOCALAPPDATA 'PinkGlasses'
  New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
  $accountSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  & icacls.exe $dataDir /inheritance:r /grant:r "*$($accountSid):(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not protect the local Pink Glasses settings folder.' }
  $nodePath = $null
  $existingNode = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($existingNode) {
    try {
      $versionOutput = & $existingNode.Source --version 2>$null
      if ($LASTEXITCODE -eq 0 -and (Test-SupportedNodeVersion $versionOutput)) { $nodePath = $existingNode.Source }
    } catch {
      # An unusable system runtime must not prevent using the private runtime.
      $nodePath = $null
    }
  }
  $architecture = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'x64' }
  $runtimeDir = Join-Path $dataDir "runtime-$architecture"
  $runtimeNode = Join-Path $runtimeDir 'node.exe'
  if (!$nodePath -and (Test-Path -LiteralPath $runtimeNode)) { $nodePath = $runtimeNode }
  if (!$nodePath) {
    Write-Host 'Preparing the local runtime from nodejs.org. No administrator access or system Node installation is needed.'
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $releases = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json'
    $release = $releases | Where-Object { $_.version -match '^v24\.\d+\.\d+$' -and $_.lts -and $_.files -contains "win-$architecture-zip" } | Select-Object -First 1
    if (!$release) { throw 'No supported Node 24 LTS runtime was found. Install Node.js 22 or newer from nodejs.org and try again.' }
    $archiveName = "node-$($release.version)-win-$architecture.zip"
    $baseUri = "https://nodejs.org/dist/$($release.version)"
    $checksums = (Invoke-WebRequest -UseBasicParsing -Uri "$baseUri/SHASUMS256.txt").Content
    $match = [regex]::Match($checksums, '(?m)^([a-fA-F0-9]{64})\s+' + [regex]::Escape($archiveName) + '\s*$')
    if (!$match.Success) { throw 'Could not find the official runtime checksum.' }
    $stageDir = Join-Path $dataDir ('download-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $stageDir | Out-Null
    $archive = Join-Path $stageDir $archiveName
    Invoke-WebRequest -UseBasicParsing -Uri "$baseUri/$archiveName" -OutFile $archive
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $match.Groups[1].Value) { throw 'Runtime checksum verification failed. The downloaded file was not run.' }
    Expand-Archive -LiteralPath $archive -DestinationPath $stageDir
    $extracted = Join-Path $stageDir "node-$($release.version)-win-$architecture"
    # Move only the known extracted directory into this app's private runtime folder.
    if (!(Test-Path -LiteralPath (Join-Path $extracted 'node.exe'))) { throw 'Runtime archive is incomplete.' }
    $resolvedSource = [IO.Path]::GetFullPath($extracted)
    $resolvedTarget = [IO.Path]::GetFullPath($runtimeDir)
    $allowedRoot = [IO.Path]::GetFullPath($dataDir) + [IO.Path]::DirectorySeparatorChar
    if (!$resolvedSource.StartsWith($allowedRoot) -or !$resolvedTarget.StartsWith($allowedRoot)) { throw 'Unexpected runtime location.' }
    Move-Item -LiteralPath $resolvedSource -Destination $resolvedTarget
    $nodePath = $runtimeNode
  }
  $pairFile = Join-Path $dataDir 'pairing.dpapi'
  if (Test-Path -LiteralPath $pairFile) {
    $securePair = (Get-Content -LiteralPath $pairFile -Raw).Trim() | ConvertTo-SecureString
    $pair = [Net.NetworkCredential]::new('', $securePair).Password
    if ($pair -notmatch '^[a-f0-9]{48}$') { throw 'Saved pairing data is invalid.' }
  } else {
    $bytes = New-Object byte[] 24
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes); $rng.Dispose()
    $pair = -join ($bytes | ForEach-Object { $_.ToString('x2') })
    ConvertTo-SecureString $pair -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $pairFile -Encoding ASCII
  }
  $env:PINK_PAIRING_TOKEN = $pair
  $env:PINK_PREFERENCES_FILE = Join-Path $dataDir 'preferences.json'
  $env:PINK_GUIDED_SETUP = '1'
  Write-Host 'Opening your setup guide. Keep this helper window open while using Pink Glasses.'
  Start-Process -FilePath (Join-Path $PSScriptRoot 'START-HERE.html') -WindowStyle Hidden
  & $nodePath (Join-Path $PSScriptRoot 'helper.cjs')
  if ($LASTEXITCODE -ne 0) { throw 'The helper stopped. Review the message above and run the launcher again.' }
} catch {
  Write-Host "Setup stopped: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "Installer step: line $($_.InvocationInfo.ScriptLineNumber) ($($_.Exception.GetType().Name))."
  exit 1
} finally {
  Remove-Item Env:PINK_PAIRING_TOKEN -ErrorAction SilentlyContinue
  Remove-Item Env:PINK_PREFERENCES_FILE -ErrorAction SilentlyContinue
  Remove-Item Env:PINK_GUIDED_SETUP -ErrorAction SilentlyContinue
}
