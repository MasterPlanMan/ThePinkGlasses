$ErrorActionPreference = 'Stop'
$tokens = $null
$errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'setup-windows.ps1'), [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw 'Installer has syntax errors.' }
$functionAst = $ast.Find({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Test-SupportedNodeVersion' }, $true)
. ([scriptblock]::Create($functionAst.Extent.Text))
foreach ($version in @('v22.0.0', 'v24.22.3', 'v25.1.0')) {
  if (!(Test-SupportedNodeVersion $version)) { throw "Rejected supported version: $version" }
}
foreach ($version in @('', 'NaN', '24.22.3', 'v20.19.0', 'runtime unavailable', 'v999999999999999999999.0.0')) {
  if (Test-SupportedNodeVersion $version) { throw "Accepted invalid version: $version" }
}
if (!(Test-SupportedNodeVersion @('startup notice', 'v24.22.3'))) { throw 'Version detection failed with extra output.' }
Write-Host 'Windows runtime detection regression checks passed.'
$sample = 'test-only-pairing-value'
$encrypted = ConvertTo-SecureString $sample -AsPlainText -Force | ConvertFrom-SecureString
$savedText = $encrypted + "`r`n"
$restored = $savedText.Trim() | ConvertTo-SecureString
if ([Net.NetworkCredential]::new('', $restored).Password -ne $sample) { throw 'Pairing round trip failed.' }
if (!(Get-Content -LiteralPath (Join-Path $PSScriptRoot 'setup-windows.ps1') -Raw).Contains('(Get-Content -LiteralPath $pairFile -Raw).Trim()')) { throw 'Installer must trim saved pairing file whitespace.' }
Write-Host 'Saved Windows pairing with trailing newline regression check passed.'
