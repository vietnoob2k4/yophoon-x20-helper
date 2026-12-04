# Windows PowerShell 5.1. Dot-source for isolated tests without uninstalling.
$ErrorActionPreference = 'Stop'
function Remove-OptionalWindowsTools {
    param([string]$ProjectRoot)
    Write-Host 'Remove: Cloudflare WARP, gallery-dl, yt-dlp, rclone, FFmpeg/FFprobe.'
    Write-Host 'Other applications may also use these tools.' -ForegroundColor Yellow
    Write-Host 'Keep Node.js/npm, Python, web libraries, settings and downloaded files.'
    Write-Host 'The launcher will keep opening the web app without reinstalling these tools.'
    if ((Read-Host 'Type REMOVE to confirm') -cne 'REMOVE') { Write-Host 'Cancelled.'; return }
    New-Item -Path (Join-Path $ProjectRoot '.optional-tools-disabled') -ItemType File -Force | Out-Null
    $failed = $false
    $winget = Get-Command winget.exe -CommandType Application -ErrorAction SilentlyContinue
    $choco = Get-Command choco.exe -CommandType Application -ErrorAction SilentlyContinue
    $scoop = Get-Command scoop -ErrorAction SilentlyContinue
    $packages = @(
        @('Cloudflare.Warp', 'cloudflare-warp', 'cloudflare-warp'),
        @('yt-dlp.yt-dlp', 'yt-dlp', 'yt-dlp'),
        @('Rclone.Rclone', 'rclone', 'rclone'),
        @('Gyan.FFmpeg', 'ffmpeg', 'ffmpeg')
    )
    foreach ($package in $packages) {
        if ($winget) {
            try {
                & $winget.Source list --exact --id $package[0] --source winget *> $null
                if ($LASTEXITCODE -eq 0) {
                    & $winget.Source uninstall --exact --id $package[0] --source winget --disable-interactivity
                    if ($LASTEXITCODE -ne 0) { throw "winget uninstall failed: $($package[0])" }
                }
            } catch { Write-Host "[WARN] $($_.Exception.Message)" -ForegroundColor Yellow; $failed = $true }
        }
        # Legacy start.sh could also install tools using Chocolatey or Scoop.
        if ($choco -and $env:ChocolateyInstall -and (Test-Path -LiteralPath (Join-Path $env:ChocolateyInstall "lib\$($package[1])"))) {
            try {
                & $choco.Source uninstall $package[1] -y
                if ($LASTEXITCODE -ne 0) { throw "Chocolatey uninstall failed: $($package[1])" }
            } catch { Write-Host "[WARN] $($_.Exception.Message)" -ForegroundColor Yellow; $failed = $true }
        }
        if ($scoop) {
            try {
                & $scoop prefix $package[2] *> $null
                if ($LASTEXITCODE -eq 0) {
                    & $scoop uninstall $package[2]
                    if ($LASTEXITCODE -ne 0) { throw "Scoop uninstall failed: $($package[2])" }
                }
            } catch { Write-Host "[WARN] $($_.Exception.Message)" -ForegroundColor Yellow; $failed = $true }
        }
    }
    # Check installed Python interpreters, including user Scripts installs from the launcher.
    $pythons = @((Get-Command python.exe -All -CommandType Application -ErrorAction SilentlyContinue | ForEach-Object { $_.Source }))
    foreach ($pattern in @(
        "$env:LOCALAPPDATA\Programs\Python\Python*\python.exe",
        "$env:LOCALAPPDATA\Python\pythoncore-*\python.exe",
        "$env:ProgramFiles\Python*\python.exe"
    )) {
        $pythons += @(Get-Item -Path $pattern -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
    }
    foreach ($python in ($pythons | Sort-Object -Unique)) {
        if ($python -like '*\Microsoft\WindowsApps\*') { continue }
        foreach ($tool in @('gallery-dl', 'yt-dlp')) {
            try {
                & $python -m pip show $tool *> $null
                if ($LASTEXITCODE -eq 0) {
                    & $python -m pip uninstall -y $tool
                    if ($LASTEXITCODE -ne 0) { throw "pip uninstall failed: $tool ($python)" }
                }
            } catch { Write-Host "[WARN] $($_.Exception.Message)" -ForegroundColor Yellow; $failed = $true }
        }
    }
    foreach ($tool in @('warp-cli.exe', 'gallery-dl.exe', 'yt-dlp.exe', 'rclone.exe', 'ffmpeg.exe', 'ffprobe.exe')) {
        $remaining = Get-Command $tool -CommandType Application -ErrorAction SilentlyContinue
        if ($remaining -and (Test-Path -LiteralPath $remaining.Source)) {
            Write-Host "[WARN] Still found $($remaining.Source). May need manual removal or another package manager." -ForegroundColor Yellow
            $failed = $true
        }
    }
    Write-Host 'Optional installation is disabled. Delete .optional-tools-disabled in the project root to enable it again.'
    if ($failed) { throw 'Some tools could not be removed. Review the warnings above; the web app can still open.' }
    Write-Host '[OK] Optional tools removed.' -ForegroundColor Green
}
if ($MyInvocation.InvocationName -ne '.') {
    try {
        Remove-OptionalWindowsTools -ProjectRoot (Split-Path -Parent $PSScriptRoot)
        exit 0
    } catch {
        Write-Host "[ERROR] $($_.Exception.Message)" -ForegroundColor Red
        exit 1
    }
}
