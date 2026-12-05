[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$projectConfig = Get-Content -LiteralPath (Join-Path $projectRoot '.specify/project-setup.json') -Raw | ConvertFrom-Json
$pythonCommand = Get-Command python -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
$pythonArguments = @()
if (-not $pythonCommand) {
  $pythonCommand = Get-Command py -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  $pythonArguments = @('-3')
}
if (-not $pythonCommand) { throw 'Install Python 3.11+ with pip, then run npm run spec:setup again.' }
$pythonExecutable = $pythonCommand.Source
& $pythonExecutable @pythonArguments -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)'
if ($LASTEXITCODE -ne 0) { throw 'Python 3.11+ is required for Spec Kit.' }

& $pythonExecutable @pythonArguments -m pip install --user uv
if ($LASTEXITCODE -ne 0) { throw 'Failed to install uv.' }
& $pythonExecutable @pythonArguments -m uv tool install --force "specify-cli==$($projectConfig.version)"
if ($LASTEXITCODE -ne 0) { throw 'Failed to install the pinned official Specify CLI.' }
& $pythonExecutable @pythonArguments -m uv tool update-shell
if ($LASTEXITCODE -ne 0) { throw 'Failed to add the Specify CLI directory to the user PATH.' }

# Shared skills and project rules are already in the archive. Do not run init over
# the existing constitution or silently regenerate/upgrade managed skill files.
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'spec-kit.ps1') integration status --json
if ($LASTEXITCODE -ne 0) { throw 'Spec Kit project integration validation failed.' }
Write-Host 'Spec Kit is ready. Open Codex in this project to use $speckit-* skills.'
