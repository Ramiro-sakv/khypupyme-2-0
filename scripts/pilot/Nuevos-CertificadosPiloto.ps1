#Requires -Version 7
param([Parameter(Mandatory)][Security.SecureString]$ContrasenaPfx)

$ErrorActionPreference = 'Stop'
$carpeta = Join-Path $env:LOCALAPPDATA ('KhypuPyme2.0\piloto-tls-' + [Guid]::NewGuid().ToString('N'))
$inicio = [DateTimeOffset]::UtcNow.AddMinutes(-5)
$fin = $inicio.AddYears(1)
$firma = [Security.Cryptography.HashAlgorithmName]::SHA256
$relleno = [Security.Cryptography.RSASignaturePadding]::Pkcs1
$uso = [Security.Cryptography.X509Certificates.X509KeyUsageFlags]
$tipo = [Security.Cryptography.X509Certificates.X509ContentType]::Pkcs12

$claveCa = [Security.Cryptography.RSA]::Create(3072)
$claveServidor = [Security.Cryptography.RSA]::Create(3072)
$claveApi = [Security.Cryptography.RSA]::Create(3072)
$ca = $servidor = $api = $null
try {
    $solicitudCa = [Security.Cryptography.X509Certificates.CertificateRequest]::new(
        'CN=KhypuPyme Piloto PostgreSQL CA', $claveCa, $firma, $relleno)
    $solicitudCa.CertificateExtensions.Add(
        [Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($true, $true, 0, $true))
    $solicitudCa.CertificateExtensions.Add(
        [Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new($uso::KeyCertSign -bor $uso::CrlSign, $true))
    $ca = $solicitudCa.CreateSelfSigned($inicio, $fin)

    $solicitudServidor = [Security.Cryptography.X509Certificates.CertificateRequest]::new(
        'CN=PostgreSQL Piloto KhypuPyme', $claveServidor, $firma, $relleno)
    $nombres = [Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
    $nombres.AddIpAddress([Net.IPAddress]::Loopback)
    $solicitudServidor.CertificateExtensions.Add($nombres.Build())
    $fines = [Security.Cryptography.OidCollection]::new()
    $null = $fines.Add([Security.Cryptography.Oid]::new('1.3.6.1.5.5.7.3.1'))
    $solicitudServidor.CertificateExtensions.Add(
        [Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]::new($fines, $false))
    $serie = [Security.Cryptography.RandomNumberGenerator]::GetBytes(16)
    $servidor = $solicitudServidor.Create($ca, $inicio, $fin, $serie)

    $solicitudApi = [Security.Cryptography.X509Certificates.CertificateRequest]::new(
        'CN=KhypuPyme Piloto Claves de Sesion', $claveApi, $firma, $relleno)
    $solicitudApi.CertificateExtensions.Add(
        [Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new($uso::DigitalSignature -bor $uso::KeyEncipherment, $true))
    $api = $solicitudApi.CreateSelfSigned($inicio, $fin)

    $null = New-Item -ItemType Directory -Path $carpeta
    [IO.File]::WriteAllText((Join-Path $carpeta 'postgres-ca.pem'), $ca.ExportCertificatePem())
    [IO.File]::WriteAllText((Join-Path $carpeta 'postgres-piloto.crt'), $servidor.ExportCertificatePem())
    [IO.File]::WriteAllText((Join-Path $carpeta 'postgres-piloto.key'), $claveServidor.ExportPkcs8PrivateKeyPem())
    [IO.File]::WriteAllBytes((Join-Path $carpeta 'piloto-api.pfx'), $api.Export($tipo, $ContrasenaPfx))
    Write-Output $carpeta
}
finally {
    foreach ($objeto in @($ca, $servidor, $api, $claveCa, $claveServidor, $claveApi)) {
        if ($null -ne $objeto) { $objeto.Dispose() }
    }
}
