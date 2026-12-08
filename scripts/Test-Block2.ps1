param([ValidateSet('Debug', 'Release')][string]$Configuration = 'Debug')

# Conserva el comando de entrada documentado.
& (Join-Path $PSScriptRoot 'tests/Run-AccountsTests.ps1') @PSBoundParameters
