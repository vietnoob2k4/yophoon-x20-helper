param([Parameter(Mandatory=$true)][string]$LauncherPath, [Parameter(Mandatory=$true)][string]$FixtureRoot)
$ErrorActionPreference = 'Stop'
function Assert-True { param([bool]$Condition, [string]$Message); if (-not $Condition) { throw $Message } }
$parseErrors = $null
$tokens = $null
[System.Management.Automation.Language.Parser]::ParseFile($LauncherPath, [ref]$tokens, [ref]$parseErrors) > $null
Assert-True ($parseErrors.Count -eq 0) 'PowerShell syntax errors'
. $LauncherPath

# Exercise a real executable with a space in its path before replacing installation functions.
$fakeNode = Join-Path $FixtureRoot 'fake tools/node.exe'
$toolLog = New-Object 'System.Collections.Generic.List[string]'
$installLog = New-Object 'System.Collections.Generic.List[string]'
function Refresh-ToolPaths { }
function Install-WingetPackage {
    param([string]$Id)
    $installLog.Add($Id)
    New-Item -ItemType File -Path $env:FAKE_NODE_INSTALLED -Force > $null
}
function Find-WorkingTool {
    param([string]$Name, [string[]]$VersionArgs)
    if ($Name -eq 'node.exe') { return $fakeNode }
    if ($Name -eq 'ffprobe.exe') { return $fakeNode }
    return $null
}
function Ensure-OptionalTool { param($Name, $Package, $VersionArgs); $toolLog.Add($Name) }
function Ensure-GalleryDl { $toolLog.Add('gallery-dl') }
function Ensure-WindowsWarp { $toolLog.Add('WARP') }
function Invoke-Tool {
    param([string]$File, [string[]]$ToolArgs)
    $toolLog.Add(([IO.Path]::GetFileName($File) + ':' + ($ToolArgs -join '|')))
    if ($env:FAKE_SERVER_FAIL -eq '1' -and $ToolArgs[0] -eq 'src/server.js') { throw 'simulated server failure' }
}
$appRoot = Join-Path $FixtureRoot 'project with spaces'
$appDir = Join-Path $appRoot 'yophoon-x20-converter'
New-Item -ItemType Directory -Path (Join-Path $appDir 'src') -Force > $null
New-Item -ItemType File -Path (Join-Path $appDir 'src/server.js') -Force > $null
foreach ($dependency in @('mupdf', 'adm-zip', 'node-unrar-js', 'teleproto')) {
    $folder = Join-Path $appDir "node_modules/$dependency"
    New-Item -ItemType Directory -Path $folder -Force > $null
    Set-Content -LiteralPath (Join-Path $folder 'package.json') -Value '{}'
}
$originalDirectory = (Get-Location).Path
Start-WindowsApp -ProjectRoot $appRoot
Assert-True ($installLog.Contains('OpenJS.NodeJS.LTS')) 'Old Node was not upgraded'
Assert-True ($toolLog.Contains('node.exe:src/server.js')) 'Server was not started with the default browser behavior'
Assert-True ((Get-Location).Path -eq $originalDirectory) 'Working directory was not restored'
Assert-True ($toolLog.Contains('WARP')) 'WARP setup was not invoked'
Start-WindowsApp -ProjectRoot $appRoot -WithoutBrowser
Assert-True ($toolLog.Contains('node.exe:src/server.js|--no-open')) 'NoOpen switch was lost'
Assert-True ($installLog.Count -eq 1) 'Installed Node was installed again'

New-Item -ItemType File -Path (Join-Path $appRoot '.optional-tools-disabled') -Force > $null
$toolLog.Clear()
Start-WindowsApp -ProjectRoot $appRoot
Assert-True ($toolLog.Count -eq 1 -and $toolLog[0] -eq 'node.exe:src/server.js') 'Web-only mode installed optional tools or did not start the server'

$env:FAKE_SERVER_FAIL = '1'
$failed = $false
try { Start-WindowsApp -ProjectRoot $appRoot } catch { $failed = $true }
Assert-True $failed 'Server errors were swallowed'
Assert-True ((Get-Location).Path -eq $originalDirectory) 'Server failure did not restore the working directory'
$missingRejected = $false
try { Start-WindowsApp -ProjectRoot (Join-Path $FixtureRoot 'missing') } catch { $missingRejected = $true }
Assert-True $missingRejected 'Missing app files were accepted'
Write-Host 'PASS: syntax, Node upgrade, paths with spaces, optional setup, browser/default arguments, NoOpen, repeat launch and error cleanup.'
