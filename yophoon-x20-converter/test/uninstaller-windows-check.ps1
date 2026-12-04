param([string]$UninstallerPath, [string]$FixtureRoot)
$ErrorActionPreference = 'Stop'
$tokens = $null; $parseErrors = $null
[System.Management.Automation.Language.Parser]::ParseFile($UninstallerPath, [ref]$tokens, [ref]$parseErrors) | Out-Null
if ($parseErrors.Count) { throw ($parseErrors | Out-String) }
. $UninstallerPath
$env:LOCALAPPDATA = $FixtureRoot
$env:ProgramFiles = $FixtureRoot
$script:answer = 'CANCEL'
function Read-Host { param($Prompt); return $script:answer }
function Get-Command {
    param($Name, $CommandType, [switch]$All, $ErrorAction)
    if ($Name -eq 'winget.exe') { return [pscustomobject]@{ Source = $env:MOCK_WINGET } }
    return $null
}
Remove-OptionalWindowsTools -ProjectRoot $FixtureRoot
$marker = Join-Path $FixtureRoot '.optional-tools-disabled'
if (Test-Path $marker) { throw 'Cancellation changed project state' }
if (Test-Path $env:MOCK_LOG) { throw 'Cancellation invoked installer' }
$script:answer = 'REMOVE'
Remove-OptionalWindowsTools -ProjectRoot $FixtureRoot
if (-not (Test-Path $marker)) { throw 'Missing web-only marker' }
$log = Get-Content $env:MOCK_LOG -Raw
foreach ($id in @('Cloudflare.Warp', 'yt-dlp.yt-dlp', 'Rclone.Rclone', 'Gyan.FFmpeg')) {
    if (-not $log.Contains("uninstall --exact --id $id --source winget")) { throw "Missing uninstall: $id" }
}
if ($log -match 'NodeJS|Python|npm|autoremove') { throw 'Removed web dependencies' }
$env:MOCK_FAIL = '1'
$caught = $false
try { Remove-OptionalWindowsTools -ProjectRoot $FixtureRoot } catch { $caught = $true }
if (-not $caught) { throw 'Uninstall failures were hidden' }
Write-Host 'PASS: cancel, exact removal, keep web dependencies, failure reporting'
