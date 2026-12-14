# Native Windows launcher, compatible with Windows PowerShell 5.1.
# Dot-source to load functions without installing anything or starting the server.
param([switch]$NoOpen)
$ErrorActionPreference = 'Stop'

function Add-ToolPath {
    param([string]$Directory)
    if ($Directory -and (Test-Path -LiteralPath $Directory -PathType Container)) {
        if (($env:Path -split ';') -notcontains $Directory) { $env:Path = "$Directory;$env:Path" }
    }
}

function Refresh-ToolPaths {
    foreach ($scope in @('Machine', 'User')) {
        $savedPath = [Environment]::GetEnvironmentVariable('Path', $scope)
        foreach ($directory in ($savedPath -split ';')) { Add-ToolPath $directory }
    }
    foreach ($directory in @(
        "$env:ProgramFiles\nodejs", "$env:LOCALAPPDATA\Programs\nodejs",
        "$env:LOCALAPPDATA\Microsoft\WinGet\Links", "$env:LOCALAPPDATA\Python\bin",
        "$env:ProgramFiles\Cloudflare\Cloudflare WARP", 'C:\ffmpeg\bin'
    )) { Add-ToolPath $directory }
    foreach ($pattern in @(
        "$env:LOCALAPPDATA\Programs\Python\Python*",
        "$env:LOCALAPPDATA\Python\pythoncore-*",
        "$env:APPDATA\Python\Python*"
    )) {
        foreach ($directory in (Get-Item -Path $pattern -ErrorAction SilentlyContinue)) {
            Add-ToolPath $directory.FullName
            Add-ToolPath (Join-Path $directory.FullName 'Scripts')
        }
    }
    $packages = "$env:LOCALAPPDATA\Microsoft\WinGet\Packages"
    if (Test-Path -LiteralPath $packages) {
        foreach ($pattern in @('Gyan.FFmpeg_*', 'yt-dlp.yt-dlp_*', 'Rclone.Rclone_*')) {
            foreach ($package in (Get-ChildItem -Path (Join-Path $packages $pattern) -Directory -ErrorAction SilentlyContinue)) {
                foreach ($tool in (Get-ChildItem -LiteralPath $package.FullName -Filter '*.exe' -File -Recurse -ErrorAction SilentlyContinue)) {
                    if ($tool.Name -in @('ffmpeg.exe', 'ffprobe.exe', 'yt-dlp.exe', 'rclone.exe')) { Add-ToolPath $tool.DirectoryName }
                }
            }
        }
    }
}

function Find-WorkingTool {
    param([string]$Name, [string[]]$VersionArgs = @('--version'))
    foreach ($command in (Get-Command $Name -All -CommandType Application -ErrorAction SilentlyContinue)) {
        try {
            & $command.Source @VersionArgs *> $null
            if ($LASTEXITCODE -eq 0) { return $command.Source }
        } catch { continue }
    }
    return $null
}

function Invoke-Tool {
    param([string]$File, [string[]]$ToolArgs)
    & $File @ToolArgs
    if ($LASTEXITCODE -ne 0) { throw "Command failed ($LASTEXITCODE): $([IO.Path]::GetFileName($File))" }
}

function Install-WingetPackage {
    param([string]$Id)
    $winget = Find-WorkingTool 'winget.exe'
    if (-not $winget) { throw 'Missing winget. Install App Installer from Microsoft Store, then double-click start-windows.bat again.' }
    Write-Host "[SETUP] Installing $Id ..."
    # Let Windows show UAC/license prompts; do not elevate the entire application.
    Invoke-Tool $winget @('install', '--exact', '--id', $Id, '--source', 'winget')
    Refresh-ToolPaths
}

function Ensure-OptionalTool {
    param([string]$Name, [string]$Package, [string[]]$VersionArgs = @('--version'))
    if (Find-WorkingTool $Name $VersionArgs) { return }
    try {
        Install-WingetPackage $Package
        if (-not (Find-WorkingTool $Name $VersionArgs)) { throw "$Name is not available after installation. Reopen the launcher if Windows requests a restart." }
    } catch { Write-Host "[WARN] $($_.Exception.Message)" -ForegroundColor Yellow }
}

function Ensure-GalleryDl {
    if (Find-WorkingTool 'gallery-dl.exe') { return }
    try {
        $python = Find-WorkingTool 'python.exe'
        if (-not $python) {
            Install-WingetPackage 'Python.Python.3.13'
            $python = Find-WorkingTool 'python.exe'
        }
        if (-not $python) { throw 'Python is not available. Reopen the launcher to finish Python setup.' }
        Invoke-Tool $python @('-m', 'pip', 'install', '--user', '--upgrade', 'gallery-dl', 'pysocks')
        Refresh-ToolPaths
        if (-not (Find-WorkingTool 'gallery-dl.exe')) { throw 'gallery-dl is not available after installation.' }
    } catch { Write-Host "[WARN] Image downloads: $($_.Exception.Message)" -ForegroundColor Yellow }
}

function Ensure-WindowsWarp {
    if (Find-WorkingTool 'warp-cli.exe') {
        Write-Host '[INFO] WARP is already installed; keeping existing settings.'
        return
    }
    try {
        Install-WingetPackage 'Cloudflare.Warp'
        $warp = Find-WorkingTool 'warp-cli.exe'
        if (-not $warp) { throw 'WARP was installed. Open Cloudflare WARP to complete first-run setup, then enable Local proxy port 40000.' }
        Write-Host '[INFO] Complete any first-run WARP terms shown below.'
        & $warp registration show *> $null
        if ($LASTEXITCODE -ne 0) { Invoke-Tool $warp @('registration', 'new') }
        Invoke-Tool $warp @('mode', 'proxy')
        Invoke-Tool $warp @('proxy', 'port', '40000')
        Invoke-Tool $warp @('connect')
        Write-Host '[INFO] WARP connection requested. Use Check WARP in the app to verify it.'
    } catch { Write-Host "[WARN] WARP: $($_.Exception.Message)" -ForegroundColor Yellow }
}

function Start-WindowsApp {
    param([string]$ProjectRoot, [switch]$WithoutBrowser)
    $appDirectory = Join-Path $ProjectRoot 'yophoon-x20-converter'
    if (-not (Test-Path -LiteralPath (Join-Path $appDirectory 'src\server.js'))) { throw 'Missing app files. Extract the whole project before running start-windows.bat.' }
    Refresh-ToolPaths
    $node = Find-WorkingTool 'node.exe'
    $nodeMajor = 0
    if ($node) { $nodeMajor = [int](((& $node --version) -replace '^v', '').Split('.')[0]) }
    if ($nodeMajor -lt 18) {
        Install-WingetPackage 'OpenJS.NodeJS.LTS'
        $node = Find-WorkingTool 'node.exe'
        if ($node) { $nodeMajor = [int](((& $node --version) -replace '^v', '').Split('.')[0]) }
    }
    if (-not $node -or $nodeMajor -lt 18) { throw 'Node.js >= 18 is required. Finish its installation, then double-click the launcher again.' }
    Write-Host '[INFO] Node.js is ready.'
    if (-not (Test-Path -LiteralPath (Join-Path $ProjectRoot '.optional-tools-disabled'))) {
        Ensure-OptionalTool 'ffmpeg.exe' 'Gyan.FFmpeg' @('-version')
        if (-not (Find-WorkingTool 'ffprobe.exe' @('-version'))) { Write-Host '[WARN] FFprobe is missing; video scanning is unavailable.' -ForegroundColor Yellow }
        Ensure-OptionalTool 'yt-dlp.exe' 'yt-dlp.yt-dlp'
        Ensure-GalleryDl
        Ensure-OptionalTool 'rclone.exe' 'Rclone.Rclone' @('version')
        Ensure-WindowsWarp
    } else { Write-Host '[INFO] Web-only mode: optional tool installation is disabled.' }
    Push-Location -LiteralPath $appDirectory
    try {
        foreach ($dependency in @('mupdf', 'adm-zip', 'node-unrar-js', 'teleproto')) {
            if (-not (Test-Path -LiteralPath (Join-Path $appDirectory "node_modules\$dependency\package.json"))) {
                $npm = Get-Command 'npm.cmd' -CommandType Application -ErrorAction SilentlyContinue
                if (-not $npm) { throw 'npm is missing. Repair the Node.js installation and reopen the launcher.' }
                Invoke-Tool $npm.Source @('install')
                break
            }
        }
        Write-Host ''
        Write-Host 'Starting Player Toolkit. Your browser will open automatically.' -ForegroundColor Cyan
        Write-Host 'Keep this window open while using the app. Press Ctrl+C to stop.'
        $serverArgs = @('src/server.js')
        if ($WithoutBrowser) { $serverArgs += '--no-open' }
        Invoke-Tool $node $serverArgs
    } finally { Pop-Location }
}

if ($MyInvocation.InvocationName -ne '.') {
    try {
        $projectRoot = Split-Path -Parent $PSScriptRoot
        Start-WindowsApp -ProjectRoot $projectRoot -WithoutBrowser:$NoOpen
        exit 0
    } catch {
        Write-Host ''
        Write-Host "[ERROR] $($_.Exception.Message)" -ForegroundColor Red
        Write-Host 'Read the message above. No need to type commands manually.'
        exit 1
    }
}
