[CmdletBinding()]
param(
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$CommandArguments
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$specifyCommand = Get-Command specify -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
$specifyExecutable = if ($specifyCommand) { $specifyCommand.Source } else {
  Join-Path $env:USERPROFILE '.local\bin\specify.exe'
}
if (-not (Test-Path -LiteralPath $specifyExecutable -PathType Leaf)) {
  throw 'Specify CLI is missing. Run npm run spec:setup first (Python 3.11+ required).'
}

# Fresh Codex/terminal processes may not yet have the uv tool directory in PATH.
$env:PATH = (Split-Path -Parent $specifyExecutable) + [IO.Path]::PathSeparator + $env:PATH
if (-not $CommandArguments -or $CommandArguments.Count -eq 0) {
  $CommandArguments = @('integration', 'status')
}
Push-Location $projectRoot
try {
  & $specifyExecutable @CommandArguments
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  Pop-Location
}
