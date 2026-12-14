#requires -Version 5.1
<#
.SYNOPSIS
Valida o Enredo no Windows e gera o instalador sem instala-lo.
.EXAMPLE
.\validar-e-compilar.ps1
.EXAMPLE
.\validar-e-compilar.ps1 -Etapa Desempenho
.EXAMPLE
.\validar-e-compilar.ps1 -Etapa IA -ModeloLocal 'qwen3.5:4b'
#>
[CmdletBinding()]
param(
    [ValidateSet('Tudo','Verificacao','Auditoria','Desempenho','E2E','Instalador','IA')]
    [string]$Etapa = 'Tudo',
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$')]
    [string]$ModeloLocal = 'qwen3.5:4b'
)

$ErrorActionPreference = 'Stop'
$originalPath = $env:PATH
$originalDriver = $env:TAURI_DRIVER
$originalBinary = $env:ENREDO_E2E_BINARY
$originalJobs = $env:CARGO_BUILD_JOBS
$originalBindings = $env:ENREDO_WRITE_BINDINGS
$utf8 = [System.Text.UTF8Encoding]::new($false)

function Invoke-EnredoTool([string]$Program, [string[]]$Arguments) {
    Write-Host "> $Program $($Arguments -join ' ')"
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Falhou ($LASTEXITCODE): $Program $Arguments" }
}

function Invoke-EnredoAudit {
    Invoke-EnredoTool pnpm.cmd @('audit','--prod')
    # Ferramenta local, versao e SHA-256 da release oficial para Windows x64.
    $package = 'cargo-deny-0.22.3-x86_64-pc-windows-msvc'
    $sha = '244ce1116e926a0c16dec32fffcaac92f6580c14768c8609c3be6861291d724c'
    $archive = Join-Path $PSScriptRoot "target\$package.tar.gz"
    if (!(Test-Path -LiteralPath $archive) -or (Get-FileHash -LiteralPath $archive).Hash -ne $sha) {
        Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/EmbarkStudios/cargo-deny/releases/download/0.22.3/$package.tar.gz" -OutFile $archive
    }
    if ((Get-FileHash -LiteralPath $archive).Hash -ne $sha) { throw 'Hash invalido do cargo-deny.' }
    Invoke-EnredoTool tar.exe @('-xzf',$archive,'-C','target',"$package/cargo-deny.exe")
    Invoke-EnredoTool ".\target\$package\cargo-deny.exe" @('check')
}

function Initialize-EnredoDrivers {
    $env:TAURI_DRIVER = Join-Path $PSScriptRoot 'target\e2e-driver\bin\tauri-driver.exe'
    if (!(Test-Path -LiteralPath $env:TAURI_DRIVER)) {
        Invoke-EnredoTool cargo @('install','tauri-driver','--version','2.2.0','--locked','--root','target/e2e-driver')
    }
    # Localiza o runtime instalado pela Microsoft e confere a assinatura do driver.
    $versions = foreach ($base in @(${env:ProgramFiles(x86)}, $env:ProgramFiles, $env:LOCALAPPDATA)) {
        if ($base) {
            Get-ChildItem -LiteralPath (Join-Path $base 'Microsoft\EdgeWebView\Application') -Directory -ErrorAction SilentlyContinue |
                Where-Object { $_.Name -match '^\d+\.\d+\.\d+\.\d+$' -and (Test-Path (Join-Path $_.FullName 'msedgewebview2.exe')) } |
                ForEach-Object { [version]$_.Name }
        }
    }
    $version = $versions | Sort-Object -Descending | Select-Object -First 1
    if (!$version) { throw 'Instale o WebView2 Runtime para os testes.' }
    $folder = Join-Path $PSScriptRoot "target\edge-$version"
    $driver = Join-Path $folder 'msedgedriver.exe'
    if (!(Test-Path -LiteralPath $driver)) {
        $zip = Join-Path $PSScriptRoot "target\edge-$version.zip"
        Invoke-WebRequest -UseBasicParsing -Uri "https://msedgedriver.microsoft.com/$version/edgedriver_win64.zip" -OutFile $zip
        Expand-Archive -LiteralPath $zip -DestinationPath $folder -Force
    }
    $signature = Get-AuthenticodeSignature -LiteralPath $driver
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '^CN=Microsoft Corporation,') {
        throw 'Assinatura invalida do WebDriver.'
    }
    $env:PATH = "$folder;$originalPath"
}

function Invoke-EnredoE2E {
    Initialize-EnredoDrivers
    # Identificador separado para nao disputar o bloqueio de instancia unica.
    $config = Join-Path $PSScriptRoot 'target\enredo-e2e.conf.json'
    [IO.File]::WriteAllText($config, '{"identifier":"com.enredo.desktop.e2e"}', $utf8)
    $env:ENREDO_E2E_BINARY = Join-Path $PSScriptRoot 'target\debug\enredo.exe'
    Invoke-EnredoTool pnpm.cmd @('tauri','build','--debug','--no-bundle','--config',$config)
    Invoke-EnredoTool pnpm.cmd @('e2e')
}

function New-EnredoInstaller {
    Invoke-EnredoTool pnpm.cmd @('tauri','build','--bundles','nsis')
    $appVersion = (Get-Content -Raw -LiteralPath src-tauri/tauri.conf.json | ConvertFrom-Json).version
    $file = Get-Item -LiteralPath "target\release\bundle\nsis\Enredo_$($appVersion)_x64-setup.exe"
    $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash
    [IO.File]::WriteAllText("$($file.FullName).sha256", "$hash  $($file.Name)" + [Environment]::NewLine, $utf8)
    Write-Host "Instalador: $($file.FullName)"
    Write-Host "SHA-256: $hash"
}

Push-Location -LiteralPath $PSScriptRoot
try {
    if ([Environment]::OSVersion.Platform -ne 'Win32NT' -or ![Environment]::Is64BitOperatingSystem) { throw 'Execute no Windows x64.' }
    if (!$env:CARGO_BUILD_JOBS) { $env:CARGO_BUILD_JOBS = '4' }
    $env:ENREDO_WRITE_BINDINGS = $null
    New-Item -ItemType Directory -Path target -Force | Out-Null
    if ($Etapa -in 'Tudo','Verificacao','E2E','Instalador') {
        Invoke-EnredoTool pnpm.cmd @('install','--frozen-lockfile')
    }
    if ($Etapa -in 'Tudo','Verificacao') {
        Invoke-EnredoTool pnpm.cmd @('format:check')
        Invoke-EnredoTool cargo @('fmt','--all','--check')
        Invoke-EnredoTool pnpm.cmd @('lint')
        Invoke-EnredoTool cargo @('clippy','--workspace','--all-targets','--locked','--','-D','warnings')
        Invoke-EnredoTool pnpm.cmd @('typecheck')
        Invoke-EnredoTool pnpm.cmd @('test','--maxWorkers=4')
        Invoke-EnredoTool cargo @('test','--workspace','--locked')
    }
    # Opt-in. Nao depende de chave e nao chama provedores de nuvem.
    if ($Etapa -eq 'IA') {
        Invoke-EnredoTool cargo @('run','--locked','-p','author-core','--example','avaliar_ia','--','ollama',$ModeloLocal)
    }
    if ($Etapa -in 'Tudo','Auditoria') { Invoke-EnredoAudit }
    if ($Etapa -in 'Tudo','Desempenho') {
        Invoke-EnredoTool cargo @('test','--release','--locked','-p','author-core','--test','performance','--','--ignored','--nocapture','--test-threads=1')
    }
    if ($Etapa -in 'Tudo','E2E') { Invoke-EnredoE2E }
    if ($Etapa -in 'Tudo','Instalador') { New-EnredoInstaller }
    Write-Host "Concluido: $Etapa."
} finally {
    $env:PATH = $originalPath
    $env:TAURI_DRIVER = $originalDriver
    $env:ENREDO_E2E_BINARY = $originalBinary
    $env:CARGO_BUILD_JOBS = $originalJobs
    $env:ENREDO_WRITE_BINDINGS = $originalBindings
    Pop-Location
}
