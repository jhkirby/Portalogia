# Project: Portalogia
# Owner: Joshua H. Kirby
# Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
# Last Modified: 2026-12-18

<#
.SYNOPSIS
    Installs the Portalogia build for the current user.

.DESCRIPTION
    Copies the build that build.ps1 made (%LOCALAPPDATA%\Portalogia-Build\
    Portalogia-win32-x64, or -SourceDir) into the install
    folder, adds a Start Menu shortcut, and registers Portalogia under
    Settings > Apps > Installed apps so it can be uninstalled from there.

    Everything is per-user (no administrator rights needed). Running it
    again upgrades in place; browsing data in %APPDATA%\Portalogia is never
    touched.

    Before copying, every program file in the build is checked: it must be
    signed with this computer's own code-signing certificate (build.ps1) and
    unchanged since, or by its maker. A build changed after it was made is
    refused.

.PARAMETER Build
    Run build.ps1 first.

.PARAMETER SourceDir
    The build to install, if build.ps1 was given -OutputDir.

.PARAMETER InstallDir
    Where to install. Defaults to %LOCALAPPDATA%\Programs\Portalogia.

.PARAMETER DesktopShortcut
    Also put a shortcut on the desktop.

.PARAMETER AllowUnsigned
    Install a build made with build.ps1 -SkipSigning. A signed file that
    was changed is still refused.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\windows\install.ps1 -Build -DesktopShortcut
#>

[CmdletBinding()]
param(
    [switch]$Build,
    [string]$SourceDir = (Join-Path $env:LOCALAPPDATA 'Portalogia-Build\Portalogia-win32-x64'),
    [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Programs\Portalogia'),
    [switch]$DesktopShortcut,
    [switch]$AllowUnsigned
)

$ErrorActionPreference = 'Stop'

$appName = 'Portalogia'
$sourceDir = [IO.Path]::GetFullPath($SourceDir)
$exeName = "$appName.exe"
$uninstallKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$appName"
$startMenuShortcut = Join-Path ([Environment]::GetFolderPath('Programs')) "$appName.lnk"
$desktopShortcutPath = Join-Path ([Environment]::GetFolderPath('Desktop')) "$appName.lnk"

function Write-Step([string]$message) {
    Write-Host "==> $message" -ForegroundColor Cyan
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

function New-Shortcut([string]$path, [string]$target, [string]$icon) {
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($path)
    $shortcut.TargetPath = $target
    $shortcut.WorkingDirectory = Split-Path $target
    $shortcut.IconLocation = "$icon,0"
    $shortcut.Description = 'Portalogia browser'
    $shortcut.Save()
}

# ---------------------------------------------------------------------------
# Preconditions
# ---------------------------------------------------------------------------

if ($Build) {
    & (Join-Path $PSScriptRoot 'build.ps1') -OutputDir $sourceDir
}

if (-not (Test-Path (Join-Path $sourceDir $exeName))) {
    throw "No build found at $sourceDir. Run scripts\windows\build.ps1 first, or pass -Build."
}

# Program files signed by this computer's certificate must still match their
# signatures; anything else must carry its maker's valid signature.
Write-Step 'Checking the build''s signatures'
$ownThumbprints = @(Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert |
        Where-Object { $_.Subject -eq 'CN=Portalogia Local Code Signing' } |
        ForEach-Object { $_.Thumbprint })
$programs = Get-ChildItem $sourceDir -Recurse -File -Include '*.exe', '*.dll', '*.node' |
    Where-Object { Test-WindowsProgram $_.FullName }
$problems = foreach ($program in $programs) {
    $signature = Get-AuthenticodeSignature $program.FullName
    $relative = $program.FullName.Substring($sourceDir.Length + 1)
    if ($signature.Status -eq 'Valid') {
        continue
    }
    if ($signature.Status -eq 'NotSigned') {
        if (-not $AllowUnsigned) {
            "$relative is not signed"
        }
        continue
    }
    # UnknownError is an untrusted chain: fine only for this computer's own certificate.
    $ours = $signature.SignerCertificate -and ($ownThumbprints -contains $signature.SignerCertificate.Thumbprint)
    if (-not ($signature.Status -eq 'UnknownError' -and $ours)) {
        "$relative - $($signature.Status): $($signature.StatusMessage)"
    }
}
if ($problems) {
    throw "The build at $sourceDir failed its signature check. Rebuild it with build.ps1.`n  $($problems -join "`n  ")"
}

$InstallDir = [IO.Path]::GetFullPath($InstallDir)

# Files in use can't be replaced, and a half-copied install is worse than none.
$running = Get-Process -Name $appName -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -and $_.Path.StartsWith($InstallDir, [StringComparison]::OrdinalIgnoreCase) }
if ($running) {
    throw "$appName is running from $InstallDir. Close it and run the installer again."
}

# The old install is deleted wholesale, so only delete a folder that is
# provably a Portalogia install - never whatever -InstallDir happens to name.
if (Test-Path $InstallDir) {
    $isOurs = Test-Path (Join-Path $InstallDir $exeName)
    $isEmpty = -not (Get-ChildItem $InstallDir -Force | Select-Object -First 1)
    if (-not $isOurs -and -not $isEmpty) {
        throw "$InstallDir already exists and is not a $appName install. Choose another -InstallDir."
    }
}

# ---------------------------------------------------------------------------
# Install
# ---------------------------------------------------------------------------

Write-Step "Copying files to $InstallDir"
if (Test-Path $InstallDir) {
    Remove-Item $InstallDir -Recurse -Force
}
New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
Copy-Item (Join-Path $sourceDir '*') $InstallDir -Recurse
Copy-Item (Join-Path $PSScriptRoot 'uninstall.ps1') $InstallDir

$exePath = Join-Path $InstallDir $exeName
$iconPath = Join-Path $InstallDir "$appName.ico"

Write-Step 'Creating shortcuts'
New-Shortcut $startMenuShortcut $exePath $iconPath
if ($DesktopShortcut) {
    New-Shortcut $desktopShortcutPath $exePath $iconPath
}

Write-Step 'Registering with Installed apps'
$version = (Get-Content (Join-Path $InstallDir 'build-info.json') -Raw | ConvertFrom-Json).version
$sizeKb = [int]((Get-ChildItem $InstallDir -Recurse -File | Measure-Object Length -Sum).Sum / 1KB)
$uninstallCommand = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $InstallDir 'uninstall.ps1')`""

New-Item -Path $uninstallKey -Force | Out-Null
$entries = @{
    DisplayName     = $appName
    DisplayVersion  = $version
    Publisher       = 'Joshua H. Kirby'
    InstallLocation = $InstallDir
    DisplayIcon     = $iconPath
    UninstallString = $uninstallCommand
    InstallDate     = (Get-Date -Format 'yyyyMMdd')
}
foreach ($name in $entries.Keys) {
    Set-ItemProperty -Path $uninstallKey -Name $name -Value $entries[$name]
}
Set-ItemProperty -Path $uninstallKey -Name EstimatedSize -Value $sizeKb -Type DWord
Set-ItemProperty -Path $uninstallKey -Name NoModify -Value 1 -Type DWord
Set-ItemProperty -Path $uninstallKey -Name NoRepair -Value 1 -Type DWord

Write-Host ''
Write-Host "Installed $appName $version to $InstallDir" -ForegroundColor Green
Write-Host 'Launch it from the Start Menu, or uninstall it from Settings > Apps > Installed apps.'
