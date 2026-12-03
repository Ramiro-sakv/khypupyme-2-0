param(
    [ValidateSet('Development', 'Test')][string]$Database = 'Development',
    [ValidateRange(1024, 65535)][int]$Port,
    [switch]$IncludeWeb,
    [string]$LanAddress,
    [string]$CertificatePath
)

# Conserva el comando de entrada documentado.
& (Join-Path $PSScriptRoot 'dev/Start-Api.ps1') @PSBoundParameters
