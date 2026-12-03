param(
    [ValidateSet('4', '5', '6', '7a', '7b', '7c', '7d', '8', '9', 'parcial1', 'perf', 'team')][string]$Block = '4',
    [string]$PublishedWebDirectory,
    [ValidateSet('Debug', 'Release')][string]$Configuration = 'Release'
)

# Conserva el comando de entrada documentado.
& (Join-Path $PSScriptRoot 'tests/Run-CommerceTests.ps1') @PSBoundParameters
