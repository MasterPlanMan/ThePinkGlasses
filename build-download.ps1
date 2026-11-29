$ErrorActionPreference='Stop'
$stage=Join-Path ([IO.Path]::GetTempPath()) ('pink-package-'+[guid]::NewGuid().ToString('N'))
$package=Join-Path $stage 'Pink-Glasses'
New-Item -ItemType Directory -Path $package -Force | Out-Null
try {
  foreach($name in @('helper.cjs','openai-provider.cjs','start-openai.cjs','prompt.json','START-HERE.html','Start Pink Glasses.cmd','start-helper.cmd','setup-windows.ps1','README.md','PROMPT-EDITING.txt')){Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $package}
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'PAID-TESTING.md') -Destination $package
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'extension') -Destination $package -Recurse
  Compress-Archive -LiteralPath $package -DestinationPath (Join-Path $PSScriptRoot 'website/pink-glasses.zip') -Force
} finally {
  $resolved=[IO.Path]::GetFullPath($stage)
  $allowed=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')+'\'
  if($resolved.StartsWith($allowed) -and (Split-Path $resolved -Leaf) -like 'pink-package-*'){Remove-Item -LiteralPath $resolved -Recurse -Force}
}
