$ErrorActionPreference = 'Stop'
$workspaceDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (!(Get-Command npm.cmd -ErrorAction SilentlyContinue)) { throw 'Install Node.js 22.12+ or 24 LTS with npm, then run START-WINDOWS.cmd again.' }
Push-Location -LiteralPath $workspaceDir
try {
  if (!(Test-Path -LiteralPath 'node_modules/.package-lock.json')) {
    & npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw 'Project dependency installation failed.' }
  }
  $protocolPath = Join-Path $workspaceDir '.local/asset-export-cli/protocol-version.txt'
  $protocol = if (Test-Path -LiteralPath $protocolPath) { (Get-Content -LiteralPath $protocolPath -Raw).Trim() } else { '' }
  $uvLayoutPath = Join-Path $workspaceDir '.local/asset-export-cli/native-uv-layout-version.txt'
  $uvLayoutVersion = if (Test-Path -LiteralPath $uvLayoutPath) { (Get-Content -LiteralPath $uvLayoutPath -Raw).Trim() } else { '' }
  $lightVersionPath = Join-Path $workspaceDir '.local/asset-export-cli/emergency-lights-version.txt'
  $lightVersion = if (Test-Path -LiteralPath $lightVersionPath) { (Get-Content -LiteralPath $lightVersionPath -Raw).Trim() } else { '' }
  $controlVersionPath = Join-Path $workspaceDir '.local/asset-export-cli/emergency-controls-version.txt'
  $controlVersion = if (Test-Path -LiteralPath $controlVersionPath) { (Get-Content -LiteralPath $controlVersionPath -Raw).Trim() } else { '' }
  $platesVersionPath = Join-Path $workspaceDir '.local/asset-export-cli/license-plates-version.txt'
  $platesVersion = if (Test-Path -LiteralPath $platesVersionPath) { (Get-Content -LiteralPath $platesVersionPath -Raw).Trim() } else { '' }
  $markVersionPath = Join-Path $workspaceDir '.local/asset-export-cli/export-mark-version.txt'
  $markVersion = if (Test-Path -LiteralPath $markVersionPath) { (Get-Content -LiteralPath $markVersionPath -Raw).Trim() } else { '' }
  if (!(Test-Path -LiteralPath '.local/asset-export-cli/AssetExportCli.dll') -or $protocol -ne '2' -or $uvLayoutVersion -ne '1' -or $lightVersion -ne '2' -or $controlVersion -ne '1' -or $platesVersion -ne '1' -or $markVersion -ne '1') {
    & (Join-Path $PSScriptRoot 'setup-asset-export.ps1')
  }
  Write-Output 'Open http://localhost:3000. Keep this window open; Ctrl+C stops the server.'
  & npm.cmd run dev
  if ($LASTEXITCODE -ne 0) { throw 'Local studio server stopped with an error.' }
} finally {
  Pop-Location
}
