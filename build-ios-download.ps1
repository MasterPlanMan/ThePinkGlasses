$ErrorActionPreference = 'Stop'
$stage = Join-Path ([IO.Path]::GetTempPath()) ('pink-ios-' + [guid]::NewGuid().ToString('N'))
$package = Join-Path $stage 'Pink-Glasses-iPhone'
New-Item -ItemType Directory -Path $package -Force | Out-Null
try {
  # Explicit allowlist excludes signing overrides, API keys, DerivedData and user state.
  foreach ($name in @('App','Shared','Web','README.md','Signing.xcconfig','verify-mac.sh','build-ios.cjs','ios.test.cjs')) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "ios/$name") -Destination $package -Recurse
  }
  $ext = Join-Path $package 'Extension'
  New-Item -ItemType Directory -Path $ext | Out-Null
  foreach ($name in @('Info.plist','SafariWebExtensionHandler.swift','GeminiService.swift','RequestBudget.swift','prompt.json','Resources')) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "ios/Extension/$name") -Destination $ext -Recurse
  }
  $project = Join-Path $package 'PinkGlasses.xcodeproj'
  New-Item -ItemType Directory -Path (Join-Path $project 'xcshareddata/xcschemes') -Force | Out-Null
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'ios/PinkGlasses.xcodeproj/project.pbxproj') -Destination $project
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'ios/PinkGlasses.xcodeproj/xcshareddata/xcschemes/PinkGlasses.xcscheme') -Destination (Join-Path $project 'xcshareddata/xcschemes')
  # The shared project is already generated; build-ios.cjs is for the full repository.
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'PAID-TESTING.md') -Destination $package
  # Explicit forward-slash entry names make this Windows-created ZIP portable to macOS.
  Add-Type -AssemblyName System.IO.Compression
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $output = Join-Path $PSScriptRoot 'website/pink-glasses-iphone.zip'
  $stream = [IO.File]::Open($output, [IO.FileMode]::Create)
  $archive = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create)
  try {
    foreach ($file in Get-ChildItem -LiteralPath $package -File -Recurse) {
      $relative = $file.FullName.Substring($stage.Length + 1).Replace('\', '/')
      [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $relative) | Out-Null
    }
  } finally { $archive.Dispose(); $stream.Dispose() }
} finally {
  $resolved = [IO.Path]::GetFullPath($stage)
  $allowed = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\') + '\'
  if ($resolved.StartsWith($allowed) -and (Split-Path $resolved -Leaf) -like 'pink-ios-*') { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
