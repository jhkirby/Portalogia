# Project: Portalogia
# Owner: Joshua H. Kirby
# Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
# Last Modified: 2026-12-18

<#
.SYNOPSIS
    Updates Portalogia on this computer in one run: Electron, the build, and
    the installed app.

.DESCRIPTION
    The one script to run for an update (SEC-006, SEC-008, SEC-012). In order:

    1. Electron: moves to the newest release of the major version in use, the
       one that gets security fixes without code changes, and says if a newer
       major version is out (that move is left to a person: it can need code
       changes).
    2. Dependencies: installs them from the lockfile, then lists any known
       advisories (npm audit). -StrictAudit stops the update on a high or
       critical one in what the app ships.
    3. Ad-block lists: moves their pin to the newest commit of the
       repository they come from (adblock-lock.json), so the build ships
       current lists (SEC-012).
    4. Tests: the unit tests, and with -FullTests the end-to-end suite too
       (about 16 minutes).
    5. Build: build.ps1, which typechecks, builds, packs the app into
       app.asar, sets Electron's fuses, and signs every program file.
    6. Smoke test: starts the built app on a throwaway profile and opens a tab
       of every kind (smoke.mjs). The end-to-end suite runs the unbuilt app,
       so this is the only test of the hardened build itself.
    7. Install: install.ps1, which checks the signatures and installs over
       the old version. Browsing data is kept.

    Stops at the first step that fails, leaving the installed app as it was.

.PARAMETER SkipElectronUpdate
    Keep the Electron version in package.json.

.PARAMETER SkipAdblockUpdate
    Keep the ad-block lists pinned where adblock-lock.json has them.

.PARAMETER StrictAudit
    Stop if npm audit finds a high or critical advisory in a dependency the
    app ships.

.PARAMETER FullTests
    Run the end-to-end suite as well as the unit tests.

.PARAMETER SkipInstall
    Build and test, but don't install.

.PARAMETER InstallDir
    Where to install. Defaults to %LOCALAPPDATA%\Programs\Portalogia.

.PARAMETER DesktopShortcut
    Also put a shortcut on the desktop.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\windows\update.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\windows\update.ps1 -FullTests -StrictAudit
#>

[CmdletBinding()]
param(
    [switch]$SkipElectronUpdate,
    [switch]$SkipAdblockUpdate,
    [switch]$StrictAudit,
    [switch]$FullTests,
    [switch]$SkipInstall,
    [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Programs\Portalogia'),
    [switch]$DesktopShortcut
)

$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$appName = 'Portalogia'
# Outside the repository: see build.ps1.
$buildDir = Join-Path $env:LOCALAPPDATA "$appName-Build\$appName-win32-x64"
$builtExe = Join-Path $buildDir "$appName.exe"
$startedAt = Get-Date

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

function Write-Step([string]$message) {
    Write-Host ''
    Write-Host "==> $message" -ForegroundColor Cyan
}

# Runs a native command in the repository and stops the update if it fails.
function Invoke-Checked([string]$program, [string[]]$arguments) {
    Push-Location $repoRoot
    try {
        & $program @arguments
        if ($LASTEXITCODE -ne 0) {
            throw "$program $($arguments -join ' ') failed with exit code $LASTEXITCODE."
        }
    }
    finally {
        Pop-Location
    }
}

# Runs a native command in the repository and returns what it printed.
function Get-Output([string]$program, [string[]]$arguments) {
    Push-Location $repoRoot
    try {
        $text = & $program @arguments 2>$null
        if ($LASTEXITCODE -ne 0) {
            throw "$program $($arguments -join ' ') failed with exit code $LASTEXITCODE."
        }
        return ($text -join "`n")
    }
    finally {
        Pop-Location
    }
}

# ---------------------------------------------------------------------------
# Preconditions
# ---------------------------------------------------------------------------

if ($env:OS -ne 'Windows_NT') {
    throw 'This script updates the Windows app and must run on Windows.'
}
foreach ($tool in 'node.exe', 'npm.cmd') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "$tool was not found on PATH. Install Node.js (https://nodejs.org) first."
    }
}
# npm can't replace Electron's files while a copy of it runs from node_modules
# (the dev app, or tests), and the installer can't replace a running app.
$electronDir = Join-Path $repoRoot 'node_modules\electron\dist'
$busy = Get-Process -ErrorAction SilentlyContinue | Where-Object {
    $_.Path -and (
        $_.Path.StartsWith($electronDir, [StringComparison]::OrdinalIgnoreCase) -or
        ($_.Name -eq $appName -and $_.Path.StartsWith($InstallDir, [StringComparison]::OrdinalIgnoreCase)))
}
if ($busy) {
    $list = ($busy | Select-Object -ExpandProperty Path -Unique) -join "`n  "
    throw "Close these first (the dev app, a test run, or Portalogia itself):`n  $list"
}

# ---------------------------------------------------------------------------
# 1. Electron
# ---------------------------------------------------------------------------

Write-Step 'Checking for an Electron update'
$package = Get-Content (Join-Path $repoRoot 'package.json') -Raw | ConvertFrom-Json
$current = ($package.devDependencies.electron -replace '^[\^~]', '')
$major = [int]($current.Split('.')[0])
# Every published version of this major, newest last; prereleases left out.
$sameMajor = (Get-Output 'npm.cmd' @('view', "electron@$major", 'version', '--json')) | ConvertFrom-Json
$newest = @($sameMajor | Where-Object { $_ -notmatch '-' } | Sort-Object { [version]$_ })[-1]
$latest = Get-Output 'npm.cmd' @('view', 'electron', 'version')
Write-Host "    In use: $current. Newest $major.x: $newest. Newest release: $latest."
if ([int]($latest.Split('.')[0]) -gt $major) {
    Write-Host "    Electron $($latest.Split('.')[0]) is out. Moving to it is a separate change: read its breaking changes first." -ForegroundColor Yellow
}
if ($SkipElectronUpdate) {
    Write-Host '    Left as it is (-SkipElectronUpdate).'
}
elseif ([version]$newest -gt [version]$current) {
    Write-Step "Updating Electron $current -> $newest"
    Invoke-Checked 'npm.cmd' @('install', '--save-dev', "electron@^$newest", '--no-audit', '--no-fund')
}
else {
    Write-Host '    Already the newest.'
}

# ---------------------------------------------------------------------------
# 2. Dependencies
# ---------------------------------------------------------------------------

Write-Step 'Installing dependencies from the lockfile (npm ci)'
Invoke-Checked 'npm.cmd' @('ci', '--no-audit', '--no-fund')
# Electron's runtime comes from its own install step, which npm has been seen
# to skip after a version change: run it if the runtime isn't there.
if (-not (Test-Path (Join-Path $electronDir 'electron.exe'))) {
    Write-Host '    Fetching Electron''s runtime'
    Invoke-Checked 'node.exe' @((Join-Path $repoRoot 'node_modules\electron\install.js'))
}

Write-Step 'Checking for known advisories (npm audit)'
Push-Location $repoRoot
try {
    # audit exits non-zero whenever it finds anything, so its exit code isn't the test here.
    $shipped = (& npm.cmd audit --omit=dev --json 2>$null) -join "`n" | ConvertFrom-Json
    $all = (& npm.cmd audit --json 2>$null) -join "`n" | ConvertFrom-Json
}
finally {
    Pop-Location
}
$counts = $shipped.metadata.vulnerabilities
Write-Host "    In what the app ships: $($counts.critical) critical, $($counts.high) high, $($counts.moderate) moderate, $($counts.low) low."
Write-Host "    Including build tools: $($all.metadata.vulnerabilities.total) in all."
if ($all.vulnerabilities) {
    foreach ($name in $all.vulnerabilities.PSObject.Properties.Name) {
        $entry = $all.vulnerabilities.$name
        Write-Host "      $name ($($entry.severity))"
    }
}
if ($StrictAudit -and ($counts.critical + $counts.high) -gt 0) {
    throw 'npm audit found a high or critical advisory in a dependency the app ships (-StrictAudit).'
}

# ---------------------------------------------------------------------------
# 3. Ad-block lists
# ---------------------------------------------------------------------------

if ($SkipAdblockUpdate) {
    Write-Step 'Keeping the ad-block lists where they are pinned (-SkipAdblockUpdate)'
}
else {
    Write-Step 'Moving the ad-block lists to their newest commit (npm run adblock:update)'
    Invoke-Checked 'npm.cmd' @('run', 'adblock:update')
}

# ---------------------------------------------------------------------------
# 4. Tests
# ---------------------------------------------------------------------------

Write-Step 'Running the unit tests'
Invoke-Checked 'npm.cmd' @('run', 'test:unit')
if ($FullTests) {
    Write-Step 'Running the end-to-end tests'
    Invoke-Checked 'npm.cmd' @('run', 'test:e2e')
}

# ---------------------------------------------------------------------------
# 5. Build
# ---------------------------------------------------------------------------

Write-Step 'Building, hardening and signing (build.ps1)'
& (Join-Path $PSScriptRoot 'build.ps1') -OutputDir $buildDir

# ---------------------------------------------------------------------------
# 6. Smoke test
# ---------------------------------------------------------------------------

Write-Step 'Smoke-testing the built app'
Invoke-Checked 'node.exe' @((Join-Path $PSScriptRoot 'smoke.mjs'), $builtExe)

# ---------------------------------------------------------------------------
# 7. Install
# ---------------------------------------------------------------------------

if ($SkipInstall) {
    Write-Host ''
    Write-Host "Built and tested, not installed (-SkipInstall): $builtExe" -ForegroundColor Green
}
else {
    Write-Step "Installing to $InstallDir"
    $installArgs = @{ SourceDir = $buildDir; InstallDir = $InstallDir }
    if ($DesktopShortcut) {
        $installArgs.DesktopShortcut = $true
    }
    & (Join-Path $PSScriptRoot 'install.ps1') @installArgs
}

$minutes = [math]::Round(((Get-Date) - $startedAt).TotalMinutes, 1)
Write-Host "Update finished in $minutes minutes." -ForegroundColor Green
