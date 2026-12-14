<#
.SYNOPSIS
Empacota a distribuição Windows x64 do Enredo (instalador NSIS + pacote ZIP + SHA256SUMS.txt)
e verifica WebView2 e assinatura Authenticode.
#>
param(
    [switch]$SkipBuild,
    [switch]$RequireSignature,
    [string]$OutDir = "dist-release"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $repoRoot
try {
    $tauriConf = Get-Content -Raw "src-tauri\tauri.conf.json" | ConvertFrom-Json
    $version = $tauriConf.version
    $productName = $tauriConf.productName

    if (-not $SkipBuild) {
        Write-Host "[1/4] Compilando release e instalador NSIS ($productName $version)..."
        pnpm tauri build
        if ($LASTEXITCODE -ne 0) {
            throw "pnpm tauri build falhou com código $LASTEXITCODE"
        }
    }

    $exePath = Join-Path $repoRoot "target\release\enredo.exe"
    $nsisDir = Join-Path $repoRoot "target\release\bundle\nsis"
    if (-not (Test-Path $exePath)) {
        throw "Binário não encontrado: $exePath"
    }
    $expectedInstallerName = "${productName}_${version}_x64-setup.exe"
    $installerPath = Join-Path $nsisDir $expectedInstallerName
    if (-not (Test-Path $installerPath)) {
        throw "Instalador NSIS não encontrado: $installerPath"
    }
    $installer = Get-Item -Path $installerPath

    $releaseDir = if ([System.IO.Path]::IsPathRooted($OutDir)) { $OutDir } else { Join-Path $repoRoot $OutDir }
    if (Test-Path $releaseDir) {
        Remove-Item -Recurse -Force $releaseDir
    }
    New-Item -ItemType Directory -Path $releaseDir | Out-Null

    Write-Host "[2/4] Montando pacote ZIP e copiando instalador para $releaseDir..."
    $installerDest = Join-Path $releaseDir $installer.Name
    Copy-Item -Path $installer.FullName -Destination $installerDest -Force

    $zipStage = Join-Path $releaseDir "_zip_stage"
    $zipLicDir = Join-Path $zipStage "licencas"
    New-Item -ItemType Directory -Path $zipLicDir | Out-Null
    Copy-Item -Path $exePath -Destination (Join-Path $zipStage "enredo.exe") -Force

    foreach ($prop in $tauriConf.bundle.resources.PSObject.Properties) {
        $src = [System.IO.Path]::GetFullPath((Join-Path (Join-Path $repoRoot "src-tauri") $prop.Name))
        $dst = Join-Path $zipStage ($prop.Value -replace '/', '\')
        $dstParent = Split-Path -Parent $dst
        if (-not (Test-Path $dstParent)) {
            New-Item -ItemType Directory -Path $dstParent | Out-Null
        }
        Copy-Item -Path $src -Destination $dst -Force
    }

    $readmeText = @"
Enredo $version (Windows x64 — pacote ZIP)

1. Execução
   Extraia toda a pasta para um local de sua preferência e abra enredo.exe.
   Requisito: Microsoft Edge WebView2 Runtime (já presente no Windows 11 e na
   maioria das instalações do Windows 10; o instalador .exe instala o WebView2
   automaticamente se necessário).

2. Onde ficam os seus dados (perfil estável com.enredo.desktop)
   - Preferências e catálogo: %APPDATA%\com.enredo.desktop
   - Obras (projetos):        %LOCALAPPDATA%\com.enredo.desktop\library
   - Logs de diagnóstico:     %LOCALAPPDATA%\com.enredo.desktop\logs
   - Backups padrão:          Documentos\Enredo\Backups

3. Atualização manual e retorno seguro
   Antes de atualizar, faça um backup manual (.enredo) de cada obra ativa.
   Para atualizar, feche o Enredo e substitua os arquivos pela nova versão
   (ou execute o novo instalador). Nunca abra diretamente um banco migrado com
   uma versão anterior: para voltar, use um perfil separado (ENREDO_DATA_DIR)
   e restaure o backup .enredo criado antes da atualização.
"@
    Set-Content -Path (Join-Path $zipStage "LEIA-ME.txt") -Value $readmeText -Encoding UTF8

    $zipName = "${productName}_${version}_x64-windows.zip"
    $zipPath = Join-Path $releaseDir $zipName
    Compress-Archive -Path (Join-Path $zipStage "*") -DestinationPath $zipPath -CompressionLevel Optimal
    Remove-Item -Recurse -Force $zipStage

    Write-Host "[3/4] Gerando SHA256SUMS.txt..."
    $artifacts = @(
        @{ Path = $installerDest; Name = $installer.Name },
        @{ Path = $zipPath; Name = $zipName },
        @{ Path = $exePath; Name = "enredo.exe" }
    )
    $sumLines = foreach ($item in $artifacts) {
        $h = (Get-FileHash -Path $item.Path -Algorithm SHA256).Hash.ToLowerInvariant()
        "$h  $($item.Name)"
    }
    $sumsPath = Join-Path $releaseDir "SHA256SUMS.txt"
    Set-Content -Path $sumsPath -Value $sumLines -Encoding ASCII

    Write-Host "[4/4] Conferindo WebView2 e assinatura Authenticode..."
    $wv2Paths = @(
        "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}",
        "HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}",
        "HKCU:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
    )
    $wv2Version = $null
    foreach ($reg in $wv2Paths) {
        if (Test-Path $reg) {
            $pv = (Get-ItemProperty -Path $reg -ErrorAction SilentlyContinue).pv
            if ($pv) { $wv2Version = $pv; break }
        }
    }
    Write-Host ("WebView2 Runtime: " + $(if ($wv2Version) { $wv2Version } else { "NAO ENCONTRADO" }))

    foreach ($signedTarget in @($exePath, $installerDest)) {
        $sig = Get-AuthenticodeSignature -FilePath $signedTarget
        Write-Host ("Assinatura [{0}]: {1} ({2})" -f (Split-Path -Leaf $signedTarget), $sig.Status, $sig.StatusMessage)
        if ($RequireSignature -and $sig.Status -ne "Valid") {
            throw "Assinatura Authenticode obrigatória falhou para $signedTarget ($($sig.Status))"
        }
    }

    Write-Host ""
    Write-Host "Artefatos prontos em ${releaseDir}:"
    Get-ChildItem -Path $releaseDir | Select-Object Name, Length | Format-Table -AutoSize
    Get-Content $sumsPath
}
finally {
    Pop-Location
}
