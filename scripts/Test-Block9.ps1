param(
    [switch]$RestoreBackup,
    [string]$PreviousBackup,
    [ValidateSet('Debug', 'Release')][string]$Configuration = 'Release'
)

# Conserva el comando de entrada documentado.
& (Join-Path $PSScriptRoot 'tests/Run-SecurityTests.ps1') @PSBoundParameters
