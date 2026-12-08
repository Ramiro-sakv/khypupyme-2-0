#Requires -Version 7.4
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^age1[0-9a-z]+$')]
    [string]$Recipient,

    [ValidateSet('Development', 'Test')]
    [string]$Database = 'Development',

    [string]$Directory = (Join-Path $env:LOCALAPPDATA 'KhypuPyme2.0\backups')
)

# Conserva el comando de entrada documentado.
& (Join-Path $PSScriptRoot 'db/Backup-Postgres.ps1') @PSBoundParameters
