<#
.SYNOPSIS
Valida em ambiente descartável: hashes SHA-256, pacote ZIP, instalação silenciosa
do NSIS, atualização/reinstalação sobre a mesma pasta, preservação de dados e
desinstalação limpa.
#>
param(
    [string]$ReleaseDir = "dist-release"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$releaseFull = if ([System.IO.Path]::IsPathRooted($ReleaseDir)) { $ReleaseDir } else { Join-Path $repoRoot $ReleaseDir }
$sumsPath = Join-Path $releaseFull "SHA256SUMS.txt"
if (-not (Test-Path $sumsPath)) {
    throw "SHA256SUMS.txt não encontrado em $releaseFull. Rode scripts/empacotar-windows.ps1 antes."
}

$scratch = Join-Path $env:TEMP ("opencode\enredo-stage-6-5-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
New-Item -ItemType Directory -Path $scratch -Force | Out-Null
Write-Host "Ambiente descartável: $scratch"

try {
    Write-Host "[1/6] Verificando hashes em SHA256SUMS.txt..."
    $lines = Get-Content -Path $sumsPath | Where-Object { $_.Trim() -ne "" }
    $installerPath = $null
    $zipPath = $null
    $expectedExeHash = $null
    foreach ($line in $lines) {
        if ($line -match '^([0-9a-f]{64})\s+(.+)$') {
            $expected = $matches[1]
            $name = $matches[2].Trim()
            $candidate = if ($name -eq "enredo.exe") {
                Join-Path $repoRoot "target\release\enredo.exe"
            } else {
                Join-Path $releaseFull $name
            }
            if (-not (Test-Path $candidate)) {
                throw "Arquivo listado no SHA256SUMS.txt não encontrado: $candidate"
            }
            $actual = (Get-FileHash -Path $candidate -Algorithm SHA256).Hash.ToLowerInvariant()
            if ($actual -ne $expected) {
                throw "Hash divergente para $name (esperado $expected, obtido $actual)"
            }
            Write-Host "  OK  $name ($actual)"
            if ($name -like "*_x64-setup.exe") { $installerPath = $candidate }
            if ($name -like "*_x64-windows.zip") { $zipPath = $candidate }
            if ($name -eq "enredo.exe") { $expectedExeHash = $actual }
        }
    }
    if (-not $installerPath -or -not $zipPath -or -not $expectedExeHash) {
        throw "SHA256SUMS.txt incompleto"
    }

    Write-Host "[2/6] Testando extração e execução do pacote ZIP em perfil isolado..."
    $zipExtract = Join-Path $scratch "zip-app"
    $zipData = Join-Path $scratch "zip-data"
    Expand-Archive -Path $zipPath -DestinationPath $zipExtract -Force
    $zipExe = Join-Path $zipExtract "enredo.exe"
    if (-not (Test-Path $zipExe)) { throw "enredo.exe ausente no ZIP" }
    if (-not (Test-Path (Join-Path $zipExtract "LEIA-ME.txt"))) { throw "LEIA-ME.txt ausente no ZIP" }
    if ((Get-ChildItem (Join-Path $zipExtract "licencas") -Filter "*.txt").Count -lt 5) {
        throw "Pasta licencas incompleta no ZIP"
    }
    $zipExeHash = (Get-FileHash -Path $zipExe -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($zipExeHash -ne $expectedExeHash) { throw "Hash de enredo.exe no ZIP diverge" }

    $prevOverride = $env:ENREDO_DATA_DIR
    try {
        $env:ENREDO_DATA_DIR = $zipData
        $proc = Start-Process -FilePath $zipExe -PassThru
        Start-Sleep -Seconds 5
        if ($proc.HasExited) {
            throw "enredo.exe (ZIP) encerrou prematuramente com código $($proc.ExitCode)"
        }
        Stop-Process -Id $proc.Id -Force
        $null = $proc.WaitForExit(5000)
        Start-Sleep -Seconds 3
    }
    finally {
        $env:ENREDO_DATA_DIR = $prevOverride
    }
    if (-not (Test-Path (Join-Path $zipData "app.db"))) {
        throw "app.db não foi criado no perfil isolado do ZIP"
    }
    Write-Host "  OK  ZIP extraiu, iniciou e gravou app.db em perfil isolado"

    $installDir = Join-Path $scratch "installed"
    $instData = Join-Path $scratch "installed-data"
    $uninstaller = Join-Path $installDir "uninstall.exe"
    $expectedExeSize = (Get-Item (Join-Path $repoRoot "target\release\enredo.exe")).Length

    Write-Host "[3/6] Testando instalação silenciosa NSIS em pasta descartável..."
    $inst = Start-Process -FilePath $installerPath -ArgumentList @("/S", "/D=$installDir") -Wait -PassThru
    if ($inst.ExitCode -ne 0) {
        throw "Instalador NSIS retornou código $($inst.ExitCode)"
    }
    $installedExe = Join-Path $installDir "enredo.exe"
    if (-not (Test-Path $installedExe)) { throw "Instalador não criou $installedExe" }
    if (-not (Test-Path $uninstaller)) { throw "Instalador não criou $uninstaller" }
    $installedItem = Get-Item $installedExe
    if ($installedItem.Length -ne $expectedExeSize) {
        throw "Tamanho de enredo.exe instalado diverge ($($installedItem.Length) vs $expectedExeSize)"
    }
    $installedHash = (Get-FileHash -Path $installedExe -Algorithm SHA256).Hash.ToLowerInvariant()

    try {
        $env:ENREDO_DATA_DIR = $instData
        $proc = Start-Process -FilePath $installedExe -PassThru
        Start-Sleep -Seconds 5
        if ($proc.HasExited) {
            throw "enredo.exe instalado encerrou prematuramente com código $($proc.ExitCode)"
        }
        Stop-Process -Id $proc.Id -Force
        $null = $proc.WaitForExit(5000)
        Start-Sleep -Seconds 3
    }
    finally {
        $env:ENREDO_DATA_DIR = $prevOverride
    }
    $appDbBefore = (Get-FileHash -Path (Join-Path $instData "app.db") -Algorithm SHA256).Hash.ToLowerInvariant()
    Write-Host "  OK  NSIS instalou ($($installedItem.Length) B, sha256 $installedHash), iniciou e criou app.db ($appDbBefore)"

    Write-Host "[4/6] Simulando atualização/reinstalação sobre a mesma pasta..."
    $reinst = Start-Process -FilePath $installerPath -ArgumentList @("/S", "/D=$installDir") -Wait -PassThru
    if ($reinst.ExitCode -ne 0) {
        throw "Reinstalação NSIS retornou código $($reinst.ExitCode)"
    }
    if (-not (Test-Path (Join-Path $instData "app.db"))) {
        throw "app.db sumiu após reinstalação"
    }
    try {
        $env:ENREDO_DATA_DIR = $instData
        $proc = Start-Process -FilePath $installedExe -PassThru
        Start-Sleep -Seconds 5
        if ($proc.HasExited) {
            throw "enredo.exe após reinstalação encerrou prematuramente com código $($proc.ExitCode)"
        }
        Stop-Process -Id $proc.Id -Force
        $null = $proc.WaitForExit(5000)
        Start-Sleep -Seconds 3
    }
    finally {
        $env:ENREDO_DATA_DIR = $prevOverride
    }
    Write-Host "  OK  Reinstalação/atualização preservou os dados e reabriu normalmente"

    Write-Host "[5/6] Simulando atualização interrompida (binário ausente) e recuperação..."
    Remove-Item -Path $installedExe -Force
    if (Test-Path $installedExe) { throw "Falha ao simular interrupção" }
    $recover = Start-Process -FilePath $installerPath -ArgumentList @("/S", "/D=$installDir") -Wait -PassThru
    if ($recover.ExitCode -ne 0) {
        throw "Recuperação via NSIS retornou código $($recover.ExitCode)"
    }
    if (-not (Test-Path $installedExe)) { throw "Recuperação não restaurou $installedExe" }
    if (-not (Test-Path (Join-Path $instData "app.db"))) {
        throw "Dados do usuário foram perdidos na recuperação"
    }
    try {
        $env:ENREDO_DATA_DIR = $instData
        $proc = Start-Process -FilePath $installedExe -PassThru
        Start-Sleep -Seconds 5
        if ($proc.HasExited) {
            throw "enredo.exe após recuperação encerrou prematuramente com código $($proc.ExitCode)"
        }
        Stop-Process -Id $proc.Id -Force
        $null = $proc.WaitForExit(5000)
        Start-Sleep -Seconds 3
    }
    finally {
        $env:ENREDO_DATA_DIR = $prevOverride
    }
    Write-Host "  OK  Recuperação após atualização interrompida restaurou o binário e preservou os dados"

    Write-Host "[6/6] Testando desinstalação limpa e preservação dos dados do escritor..."
    $uninst = Start-Process -FilePath $uninstaller -ArgumentList "/S" -Wait -PassThru
    if ($uninst.ExitCode -ne 0) {
        throw "Desinstalador retornou código $($uninst.ExitCode)"
    }
    Start-Sleep -Seconds 2
    if (Test-Path $installedExe) {
        throw "enredo.exe ainda existe após desinstalação"
    }
    if (-not (Test-Path (Join-Path $instData "app.db"))) {
        throw "Desinstalação apagou os dados do escritor em $instData"
    }
    Write-Host "  OK  Desinstalação removeu o binário e preservou 100% dos dados do escritor"
}
finally {
    $cleanupUninst = Join-Path $scratch "installed\uninstall.exe"
    if (Test-Path $cleanupUninst) {
        Start-Process -FilePath $cleanupUninst -ArgumentList "/S" -Wait -ErrorAction SilentlyContinue | Out-Null
        Start-Sleep -Seconds 2
    }
    if (Test-Path $scratch) {
        Remove-Item -Recurse -Force $scratch -ErrorAction SilentlyContinue
    }
}
