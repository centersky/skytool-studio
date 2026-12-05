param()
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$cache = Join-Path $projectRoot '.local/blender'
$version = '4.5.15'
$archive = "blender-$version-windows-x64.zip"
$destination = Join-Path $cache "blender-$version-windows-x64"
$executable = Join-Path $destination 'blender.exe'
if (-not (Test-Path -LiteralPath $executable)) {
  if (-not [Environment]::Is64BitOperatingSystem -or $env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { throw 'This setup provides the Windows x64 renderer. Configure BLENDER_PATH to a compatible Blender 4.5 LTS on this platform.' }
  New-Item -ItemType Directory -Force -Path $cache | Out-Null
  $zip = Join-Path $cache $archive
  $checksumFile = Join-Path $cache "blender-$version.sha256"
  Invoke-WebRequest -UseBasicParsing -Uri "https://download.blender.org/release/Blender4.5/blender-$version.sha256" -OutFile $checksumFile
  $line = Get-Content -LiteralPath $checksumFile | Where-Object { $_ -match ([regex]::Escape($archive) + '$') }
  if (-not $line) { throw 'Official Blender checksum is missing.' }
  $expected = ($line -split '\s+')[0]
  if (-not (Test-Path -LiteralPath $zip) -or (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $expected) {
    Write-Host 'Downloading official portable Blender 4.5 LTS (about 380 MiB)...'
    Invoke-WebRequest -UseBasicParsing -Uri "https://download.blender.org/release/Blender4.5/$archive" -OutFile $zip
  }
  if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $expected) { throw 'Blender SHA256 mismatch; refusing to run it.' }
  Expand-Archive -LiteralPath $zip -DestinationPath $cache -Force
}
& $executable --background --version
if ($LASTEXITCODE -ne 0) { throw 'Blender could not start.' }
Write-Host 'Cycles renderer is ready. In Photoshooting, use Ultra Realistic 4K Render.'
