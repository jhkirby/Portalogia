# Project: Portalogia
# Owner: Joshua H. Kirby
# Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
# Last Modified: 2026-12-18

<#
.SYNOPSIS
    Builds Portalogia and assembles a runnable Windows app folder.

.DESCRIPTION
    Runs the production build, then lays the app out the way Electron expects
    a packaged app: Electron's own runtime files, with electron.exe renamed to
    Portalogia.exe and the app's code in resources\app.asar.

    The result is hardened (SEC-006, harden.mjs): the app is packed into one
    archive whose hash is written into Portalogia.exe, and Electron's fuses
    are set so the executable runs only that archive, never runs as plain
    Node, ignores NODE_OPTIONS and --inspect, gives file: pages no extra
    rights, and encrypts cookies. Every program file is then signed with this
    computer's own code-signing certificate (made on first use, kept in the
    current user's certificate store, its private key not exportable), so
    install.ps1 can refuse a build that was changed after it was made.

    This replaces electron-builder, which was removed over its build-time
    advisories (SEC-007 in security\security-report-2026-10-06.md). It needs
    nothing beyond Node, npm, and the dev dependencies already installed.

    The output is %LOCALAPPDATA%\Portalogia-Build\Portalogia-win32-x64, outside
    the repository: a sync client (OneDrive) holds a large file it is
    uploading, which stops the next build from replacing it. Run install.ps1
    to install it, or launch Portalogia.exe in place.

.PARAMETER Clean
    Reinstall the dev dependencies from the lockfile (npm ci) before
    building, instead of reusing node_modules.

.PARAMETER SkipChecks
    Skip the typecheck that runs before the build.

.PARAMETER OutputDir
    Where to assemble the app instead. Everything in it is replaced.

.PARAMETER SkipSigning
    Leave the build unsigned. install.ps1 refuses an unsigned build unless
    it is given -AllowUnsigned.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\windows\build.ps1
#>

[CmdletBinding()]
param(
    [switch]$Clean,
    [switch]$SkipChecks,
    [switch]$SkipSigning,
    [string]$OutputDir = (Join-Path $env:LOCALAPPDATA 'Portalogia-Build\Portalogia-win32-x64')
)

$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$appName = 'Portalogia'
$outputDir = [IO.Path]::GetFullPath($OutputDir)
# This computer's signing certificate, found by name in the current user's store.
$signingSubject = 'CN=Portalogia Local Code Signing'

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

function Write-Step([string]$message) {
    Write-Host "==> $message" -ForegroundColor Cyan
}

# Finds this computer's code-signing certificate, or makes it. Self-signed
# and only for this computer: it proves a build wasn't changed since this
# computer made it, not who made it, so it's checked by thumbprint
# (install.ps1), never added to the trusted roots.
function Get-SigningCertificate {
    $existing = Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert |
        Where-Object { $_.Subject -eq $signingSubject -and $_.HasPrivateKey -and $_.NotAfter -gt (Get-Date).AddDays(30) } |
        Sort-Object NotAfter -Descending |
        Select-Object -First 1
    if ($existing) {
        return $existing
    }
    Write-Host "    Making a code-signing certificate ($signingSubject) in your certificate store"
    return New-SelfSignedCertificate -Type CodeSigningCert -Subject $signingSubject `
        -CertStoreLocation Cert:\CurrentUser\My -KeyExportPolicy NonExportable `
        -KeyAlgorithm RSA -KeyLength 3072 -HashAlgorithm SHA256 -NotAfter (Get-Date).AddYears(5)
}

# Whether a file is a Windows program (starts "MZ"): the only kind Authenticode
# signs. Dependencies also ship native files for macOS and Linux, which can't
# be signed and never run here.
function Test-WindowsProgram([string]$path) {
    $stream = [IO.File]::OpenRead($path)
    try {
        return $stream.ReadByte() -eq 0x4D -and $stream.ReadByte() -eq 0x5A
    }
    finally {
        $stream.Dispose()
    }
}

# Native commands don't throw on failure, so every npm call goes through here
# to stop the build at the first failing step.
function Invoke-Npm([string]$workingDir, [string[]]$arguments) {
    Push-Location $workingDir
    try {
        # npm.cmd rather than npm: the npm.ps1 shim is subject to the
        # execution policy, the .cmd one is not.
        & npm.cmd @arguments
        if ($LASTEXITCODE -ne 0) {
            throw "npm $($arguments -join ' ') failed with exit code $LASTEXITCODE."
        }
    }
    finally {
        Pop-Location
    }
}

# ---------------------------------------------------------------------------
# Build
# ---------------------------------------------------------------------------

if ($env:OS -ne 'Windows_NT') {
    throw 'This script builds the Windows app and must run on Windows.'
}
if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
    throw 'npm was not found on PATH. Install Node.js (https://nodejs.org) first.'
}

if ($Clean -or -not (Test-Path (Join-Path $repoRoot 'node_modules'))) {
    Write-Step 'Installing dependencies (npm ci)'
    Invoke-Npm $repoRoot @('ci', '--no-audit', '--no-fund')
}

if (-not $SkipChecks) {
    Write-Step 'Typechecking'
    Invoke-Npm $repoRoot @('run', 'typecheck')
}

# Site tracing's location databases aren't in git: fetch the edition geo-lock.json pins, checked against its hashes
# (a no-op when they're already here and match). A failed or mismatched download stops the build.
Write-Step 'Fetching location databases (npm run geo:fetch)'
Invoke-Npm $repoRoot @('run', 'geo:fetch')

# The ad blocker's engine, built from the lists and script library
# adblock-lock.json pins, each checked against its hash (SEC-012). A failed or
# mismatched download stops the build.
Write-Step 'Fetching and building the ad-block lists (npm run adblock:fetch)'
Invoke-Npm $repoRoot @('run', 'adblock:fetch')

Write-Step 'Regenerating THIRD_PARTY_NOTICES.txt'
Invoke-Npm $repoRoot @('run', 'notices')

Write-Step 'Building (electron-vite build)'
Invoke-Npm $repoRoot @('run', 'build')

# ---------------------------------------------------------------------------
# Assemble the app folder
# ---------------------------------------------------------------------------

Write-Step "Assembling $outputDir"

$electronDist = Join-Path $repoRoot 'node_modules\electron\dist'
if (-not (Test-Path (Join-Path $electronDist 'electron.exe'))) {
    throw "Electron's runtime is missing from $electronDist. Run with -Clean to reinstall it."
}

if (Test-Path $outputDir) {
    try {
        Remove-Item $outputDir -Recurse -Force
    }
    catch {
        throw "Could not clear $outputDir. Close any Portalogia running from it and try again."
    }
}
New-Item -ItemType Directory -Path $outputDir -Force | Out-Null

Copy-Item (Join-Path $electronDist '*') $outputDir -Recurse

# A renamed executable is what makes app.isPackaged true, so the app loads
# its built pages from disk instead of looking for the dev server.
Rename-Item (Join-Path $outputDir 'electron.exe') "$appName.exe"
# Electron's own license, renamed so it doesn't read as Portalogia's.
Rename-Item (Join-Path $outputDir 'LICENSE') 'LICENSE.electron.txt'
# Electron's placeholder app. Electron prefers resources\app anyway, but
# shipping it serves no purpose.
$defaultApp = Join-Path $outputDir 'resources\default_app.asar'
if (Test-Path $defaultApp) {
    Remove-Item $defaultApp -Force
}

$appDir = Join-Path $outputDir 'resources\app'
New-Item -ItemType Directory -Path $appDir -Force | Out-Null
Copy-Item (Join-Path $repoRoot 'out') $appDir -Recurse
Copy-Item (Join-Path $repoRoot 'package.json') $appDir
Copy-Item (Join-Path $repoRoot 'package-lock.json') $appDir
# Inside the app, so app.asar's integrity check covers the engine and the
# script library it runs in pages (SEC-012).
$adblockDir = Join-Path $appDir 'adblock'
New-Item -ItemType Directory -Path $adblockDir -Force | Out-Null
foreach ($file in 'engine.bin', 'resources.json') {
    Copy-Item (Join-Path $repoRoot "resources\adblock\$file") $adblockDir
}

# Site tracing's offline location databases (DB-IP Lite, CC BY 4.0), which main
# reads from resources\geo when packaged (GeoLookup). Only the databases ship,
# not the lock file or notes. Their attribution is in THIRD_PARTY_NOTICES.txt.
$geoDir = Join-Path $outputDir 'resources\geo'
New-Item -ItemType Directory -Path $geoDir -Force | Out-Null
Copy-Item (Join-Path $repoRoot 'resources\geo\*.mmdb') $geoDir

# The main process loads its dependencies (node-pty, the ad blocker, ...)
# from node_modules at runtime, so the app needs the production ones. Install
# scripts are skipped: node-pty ships N-API prebuilds that Electron loads
# as-is, so there's nothing to compile.
Write-Step 'Installing production dependencies into the app'
Invoke-Npm $appDir @('ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund')

# The license requires every copy to carry its terms, and the bundled
# dependencies' licenses require their notices too, so all three ship next
# to the executable.
foreach ($file in 'license\LICENSE', 'docs\privacy.md', 'license\THIRD_PARTY_NOTICES.txt') {
    Copy-Item (Join-Path $repoRoot $file) $outputDir
}
# install.ps1 points the shortcuts at this icon. Portalogia.exe itself still
# carries Electron's icon, since changing an exe's icon needs a resource
# editor this script doesn't depend on.
Copy-Item (Join-Path $repoRoot 'resources\icon.ico') (Join-Path $outputDir "$appName.ico")

# Packs resources\app into app.asar, embeds its hash, and sets the fuses.
# Last of the changes to the files: the archive's hash and the signatures
# below are of the files as they ship.
Write-Step 'Hardening (app.asar, integrity, Electron fuses)'
Push-Location $repoRoot
try {
    & node.exe (Join-Path $PSScriptRoot 'harden.mjs') $outputDir "$appName.exe"
    if ($LASTEXITCODE -ne 0) {
        throw "harden.mjs failed with exit code $LASTEXITCODE."
    }
}
finally {
    Pop-Location
}

$signer = $null
if (-not $SkipSigning) {
    Write-Step 'Signing the program files'
    $certificate = Get-SigningCertificate
    # Every program file not already signed by its maker: Portalogia.exe,
    # and Electron's and the dependencies' unsigned DLLs and helpers.
    $programs = Get-ChildItem $outputDir -Recurse -File -Include '*.exe', '*.dll', '*.node' |
        Where-Object { (Test-WindowsProgram $_.FullName) -and (Get-AuthenticodeSignature $_.FullName).Status -eq 'NotSigned' }
    foreach ($program in $programs) {
        $result = Set-AuthenticodeSignature -FilePath $program.FullName -Certificate $certificate -HashAlgorithm SHA256
        # UnknownError: signed, by a certificate Windows doesn't trust - expected for this computer's own.
        if ($result.Status -notin 'Valid', 'UnknownError') {
            throw "Could not sign $($program.FullName): $($result.StatusMessage)"
        }
    }
    Write-Host "    Signed $($programs.Count) files with $($certificate.Thumbprint)"
    $signer = $certificate.Thumbprint
}

$version = (Get-Content (Join-Path $repoRoot 'package.json') -Raw | ConvertFrom-Json).version
$electronVersion = (Get-Content (Join-Path $electronDist 'version') -Raw).Trim()
$sizeMb = [math]::Round(((Get-ChildItem $outputDir -Recurse -File | Measure-Object Length -Sum).Sum / 1MB), 1)

# What install.ps1 reads: the version (package.json is inside app.asar now),
# and the thumbprint the build must be signed with.
[ordered]@{ version = $version; electron = $electronVersion; signer = $signer; built = (Get-Date -Format 'o') } |
    ConvertTo-Json | Set-Content (Join-Path $outputDir 'build-info.json') -Encoding UTF8

Write-Host ''
Write-Host "Built $appName $version (Electron $electronVersion), $sizeMb MB:" -ForegroundColor Green
Write-Host "  $outputDir"
Write-Host 'Install it with: powershell -ExecutionPolicy Bypass -File scripts\windows\install.ps1'
