param([Parameter(Mandatory)][string]$PublishedWebDirectory)

# Conserva el comando de entrada documentado.
& (Join-Path $PSScriptRoot 'pilot/Test-PilotProfile.ps1') @PSBoundParameters
