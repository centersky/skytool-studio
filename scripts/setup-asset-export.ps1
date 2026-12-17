$ErrorActionPreference = 'Stop'
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
$env:DOTNET_SKIP_FIRST_TIME_EXPERIENCE = '1'
$env:DOTNET_GENERATE_ASPNET_CERTIFICATE = 'false'
$workspaceDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$localDir = Join-Path $workspaceDir '.local'
$sourceCommit = '485d56bec00262ed7fa472261cce7bbc6202b96e'
New-Item -ItemType Directory -Force $localDir | Out-Null
$dotnetCommand = Get-Command dotnet -ErrorAction SilentlyContinue
$systemHasNet8 = $false
if ($dotnetCommand) {
  $systemHasNet8 = @(& $dotnetCommand.Source --list-sdks) -match '^8\.'
}
$dotnetPath = if ($systemHasNet8) { $dotnetCommand.Source } else { Join-Path $localDir 'dotnet/dotnet.exe' }
$sdkReady = (Test-Path -LiteralPath $dotnetPath) -and @(& $dotnetPath --list-sdks) -match '^8\.'
if (!$sdkReady) {
  $installer = Join-Path $localDir 'dotnet-install.ps1'
  Invoke-WebRequest -UseBasicParsing 'https://dot.net/v1/dotnet-install.ps1' -OutFile $installer
  & $installer -Channel 8.0 -InstallDir (Join-Path $localDir 'dotnet') -NoPath
}
if (!(Test-Path -LiteralPath $dotnetPath)) { throw '.NET 8 SDK setup failed.' }
$sourceDir = Join-Path $localDir "codewalker-checkout/CodeWalker-$sourceCommit"
if (!(Test-Path -LiteralPath (Join-Path $sourceDir 'CodeWalker.Core/CodeWalker.Core.csproj'))) {
  $archive = Join-Path $localDir 'codewalker-source.zip'
  Invoke-WebRequest -UseBasicParsing "https://codeload.github.com/dexyfex/CodeWalker/zip/$sourceCommit" -OutFile $archive
  Expand-Archive -LiteralPath $archive -DestinationPath (Join-Path $localDir 'codewalker-checkout') -Force
}
& $dotnetPath publish (Join-Path $workspaceDir 'tools/AssetExportCli/AssetExportCli.csproj') -c Release -o (Join-Path $localDir 'asset-export-cli') "-p:CodeWalkerSourceDir=$sourceDir" --nologo
if ($LASTEXITCODE -ne 0) { throw 'CodeWalker asset exporter build failed.' }
Copy-Item -LiteralPath (Join-Path $sourceDir 'Notice.txt') -Destination (Join-Path $localDir 'asset-export-cli/CodeWalker-Notice.txt')
Copy-Item -LiteralPath (Join-Path $sourceDir 'Readme_Src.txt') -Destination (Join-Path $localDir 'asset-export-cli/CodeWalker-Source-Readme.txt')
Set-Content -LiteralPath (Join-Path $localDir 'asset-export-cli/protocol-version.txt') -Value '2' -Encoding ASCII
Set-Content -LiteralPath (Join-Path $localDir 'asset-export-cli/native-uv-layout-version.txt') -Value '1' -Encoding ASCII
Set-Content -LiteralPath (Join-Path $localDir 'asset-export-cli/emergency-lights-version.txt') -Value '2' -Encoding ASCII
Set-Content -LiteralPath (Join-Path $localDir 'asset-export-cli/emergency-controls-version.txt') -Value '1' -Encoding ASCII
Set-Content -LiteralPath (Join-Path $localDir 'asset-export-cli/license-plates-version.txt') -Value '1' -Encoding ASCII
Set-Content -LiteralPath (Join-Path $localDir 'asset-export-cli/export-mark-version.txt') -Value '1' -Encoding ASCII
Write-Output 'Ready-to-Paint exporter and bounded native UV inspector are ready. General topology rewriting remains disabled.'
