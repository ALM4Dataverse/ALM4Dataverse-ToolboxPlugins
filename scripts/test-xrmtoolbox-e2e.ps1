<#
.SYNOPSIS
End-to-end test for the ALM4Dataverse XrmToolBox tool.

.DESCRIPTION
Builds the plugin and worker packages, starts a local private NuGet feed and
custom XrmToolBox repository, installs the plugin through the real XrmToolBox
Tool Library code, launches an isolated XrmToolBox instance and drives the
WebView2 UI through its CDP endpoint.

Live mode uses the current GitHub CLI sign-in and starts a real setup wizard
without applying changes. Mock mode uses local setup scripts and is suitable
for CI.

.PARAMETER Mode
Live (default) or Mock.

.PARAMETER SkipBuild
Use existing artifacts instead of rebuilding the UI, plugin and worker.

.PARAMETER KeepArtifacts
Keep the isolated XrmToolBox root and screenshots after the test.

.PARAMETER DebugPort
WebView2 remote debugging port. Defaults to 9333.

.PARAMETER RepositoryFullName
GitHub repository to use in live mode. Defaults to rnwood/ALM4DataverseTest5.

.PARAMETER XrmToolBoxVersion
XrmToolBox release version to download. Defaults to 1.2026.9.78.
#>
[CmdletBinding()]
param(
    [ValidateSet("live", "mock")]
    [string]$Mode = "live",
    [switch]$SkipBuild,
    [switch]$KeepArtifacts,
    [int]$DebugPort = 9333,
    [string]$RepositoryFullName = "rnwood/ALM4DataverseTest5",
    [string]$XrmToolBoxVersion = "1.2026.9.78"
)

$ErrorActionPreference = "Stop"
$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$artifacts = Join-Path $repositoryRoot "artifacts\xrmtoolbox-e2e"
$feed = Join-Path $artifacts "feed"
$root = Join-Path $artifacts "root"
$screenshots = Join-Path $artifacts "screenshots"
$xrmToolBoxDir = Join-Path $artifacts "xrmtoolbox"
$feedServer = $null
$xrmToolBoxProcess = $null

function Get-FreePort {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
    $listener.Start()
    try {
        return ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
    }
    finally {
        $listener.Stop()
    }
}

function Wait-ForHttp([string]$Url, [int]$TimeoutSeconds = 30) {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $response = Invoke-WebRequest $Url -UseBasicParsing -TimeoutSec 3
            if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 500) {
                return
            }
        }
        catch {
            Start-Sleep -Milliseconds 500
        }
    }
    throw "Timed out waiting for $Url."
}

function Initialize-WindowCapture {
    if ("XrmToolBoxE2EWindow" -as [type]) {
        return
    }
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class XrmToolBoxE2EWindow
{
    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);

    public struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }
}
"@
}

function Maximize-XrmToolBoxWindow($Process) {
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        $Process.Refresh()
        if ($Process.MainWindowHandle -ne 0) {
            break
        }
        Start-Sleep -Milliseconds 500
    }
    if ($Process.MainWindowHandle -eq 0) {
        return
    }

    Initialize-WindowCapture
    [XrmToolBoxE2EWindow]::ShowWindow($Process.MainWindowHandle, 3) | Out-Null
    [XrmToolBoxE2EWindow]::SetForegroundWindow($Process.MainWindowHandle) | Out-Null
    Start-Sleep -Seconds 1
}

function Save-XrmToolBoxWindowScreenshot($Process, [string]$Path) {
    try {
        $Process.Refresh()
        if ($Process.MainWindowHandle -eq 0) {
            return
        }
        Initialize-WindowCapture
        Add-Type -AssemblyName System.Drawing
        [XrmToolBoxE2EWindow]::SetForegroundWindow($Process.MainWindowHandle) | Out-Null
        Start-Sleep -Milliseconds 500

        $rect = New-Object XrmToolBoxE2EWindow+RECT
        [XrmToolBoxE2EWindow]::GetWindowRect($Process.MainWindowHandle, [ref]$rect) | Out-Null
        $width = [Math]::Max(1, $rect.Right - $rect.Left)
        $height = [Math]::Max(1, $rect.Bottom - $rect.Top)
        $bitmap = [System.Drawing.Bitmap]::new($width, $height)
        $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
        try {
            $graphics.CopyFromScreen($rect.Left, $rect.Top, 0, 0, [System.Drawing.Size]::new($width, $height))
            $bitmap.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
        }
        finally {
            $graphics.Dispose()
            $bitmap.Dispose()
        }
    }
    catch {
        Write-Warning "The XrmToolBox window screenshot could not be captured: $($_.Exception.Message)"
    }
}

function Stop-XrmToolBox {
    Get-Process XrmToolBox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    $deadline = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $deadline) {
        if (-not (Get-Process XrmToolBox -ErrorAction SilentlyContinue)) {
            break
        }
        Start-Sleep -Milliseconds 500
    }

    if ($root) {
        Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" -ErrorAction SilentlyContinue |
            Where-Object { $_.CommandLine -and $_.CommandLine.Contains($root) } |
            ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    }
    Start-Sleep -Seconds 2
}

function Start-XrmToolBox {
    param([string]$RootPath, [string]$WorkerSource, [string]$DebugPort, [string]$WebViewDataPath, [switch]$AllowLocalSetup)

    $env:ALM4D_WORKER_NUGET_SOURCE = $WorkerSource
    $env:ALM4D_XRMTB_DEBUG_PORT = $DebugPort
    $env:ALM4D_XRMTB_WEBVIEW2_DATA = $WebViewDataPath
    if ($AllowLocalSetup) {
        $env:ALM4D_ALLOW_LOCAL_SETUP = "1"
    }
    else {
        Remove-Item Env:\ALM4D_ALLOW_LOCAL_SETUP -ErrorAction SilentlyContinue
    }

    $process = Start-Process -FilePath (Join-Path $xrmToolBoxDir "XrmToolBox.exe") `
        -ArgumentList "/overridepath:`"$RootPath`"", "/plugin:`"ALM4Dataverse Setup and Dashboard`"" `
        -PassThru
    try {
        Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue
        [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(10, 10)
    }
    catch {
        # The cursor move is only needed to keep automated clicks away from the tool.
    }
    Wait-ForHttp "http://127.0.0.1:$DebugPort/json" 90
    Maximize-XrmToolBoxWindow $process
    return $process
}

try {
    Stop-XrmToolBox
    if (Test-Path $artifacts) {
        if ($SkipBuild) {
            Remove-Item -Recurse -Force $root, $screenshots -ErrorAction SilentlyContinue
        }
        else {
            Remove-Item -Recurse -Force $artifacts
        }
    }
    New-Item -ItemType Directory -Force $feed, $root, $screenshots | Out-Null
    New-Item -ItemType Directory -Force (Join-Path $root "Plugins"), (Join-Path $root "Settings") | Out-Null

    $packageJson = Get-Content (Join-Path $repositoryRoot "pptb\setup\package.json") -Raw | ConvertFrom-Json
    $version = $packageJson.version

    if (-not $SkipBuild) {
        Write-Host "Building the XrmToolBox plugin and shared UI..."
        & pwsh -NoProfile -File (Join-Path $repositoryRoot "xrmtoolbox\setup\build.ps1")
        if ($LASTEXITCODE -ne 0) {
            throw "The XrmToolBox build failed."
        }

        Write-Host "Packing the setup worker..."
        & dotnet pack (Join-Path $repositoryRoot "pptb\setup\worker\Alm4Dataverse.SetupWorker\Alm4Dataverse.SetupWorker.csproj") `
            -c Release -o $feed --nologo
        if ($LASTEXITCODE -ne 0) {
            throw "The setup worker package failed."
        }
    }

    $pluginPackage = Join-Path $repositoryRoot "artifacts\xrmtoolbox\Alm4Dataverse.XrmToolBox.$version.nupkg"
    if (-not (Test-Path $pluginPackage)) {
        throw "The plugin package $pluginPackage was not found. Run without -SkipBuild first."
    }
    Copy-Item -Force $pluginPackage $feed

    $workerPackage = Join-Path $feed "Alm4Dataverse.PowerPlatformToolBox.SetupWorker.$version.nupkg"
    if (-not (Test-Path $workerPackage)) {
        Write-Host "Packing the setup worker for the skipped-build harness..."
        & dotnet pack (Join-Path $repositoryRoot "pptb\setup\worker\Alm4Dataverse.SetupWorker\Alm4Dataverse.SetupWorker.csproj") `
            -c Release -o $feed --nologo
        if ($LASTEXITCODE -ne 0) {
            throw "The setup worker package failed."
        }
    }
    if (-not (Test-Path $workerPackage)) {
        throw "The worker package $workerPackage was not found."
    }

    if (-not (Test-Path (Join-Path $xrmToolBoxDir "XrmToolBox.exe"))) {
        Write-Host "Downloading XrmToolBox $XrmToolBoxVersion..."
        $zip = Join-Path $artifacts "xrmtoolbox.zip"
        Invoke-WebRequest "https://github.com/MscrmTools/XrmToolBox/releases/download/v$XrmToolBoxVersion/Xrmtoolbox.zip" -OutFile $zip
        Expand-Archive $zip -DestinationPath $xrmToolBoxDir
    }

    $feedPort = Get-FreePort
    $feedBase = "http://127.0.0.1:$feedPort"
    $pluginUrl = "$feedBase/packages/Alm4Dataverse.XrmToolBox.$version.nupkg"
    $feedDefinition = @{
        value = @(
            @{
                mctools_pluginid = "Alm4Dataverse.XrmToolBox"
                mctools_name = "ALM4Dataverse Setup and Dashboard"
                mctools_description = "Set up ALM4Dataverse or open its project dashboard inside XrmToolBox."
                mctools_authors = "ALM4Dataverse"
                mctools_categorieslist = "ALM"
                mctools_downloadurl = $pluginUrl
                mctools_files = "lib/net48/Plugins/Alm4Dataverse.XrmToolBox.dll"
                mctools_logourl = "https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/xrmtoolbox-icon.png"
                mctools_projecturl = "https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins"
                mctools_version = $version
                mctools_nugetid = "Alm4Dataverse.XrmToolBox"
                mctools_xrmtoolboxversiondependency = $XrmToolBoxVersion
                mctools_latestreleasenote = "End-to-end test package."
                mctools_isopensource = $true
                mctools_requirelicenseacceptance = $false
            }
        )
    }
    $feedDefinition | ConvertTo-Json -Depth 10 | Set-Content (Join-Path $feed "feed.json") -Encoding UTF8

    Write-Host "Starting the local private NuGet feed on $feedBase..."
    $feedServer = Start-Process -FilePath "node" `
        -ArgumentList "scripts/xrmtoolbox-e2e-feed-server.cjs --root `"$feed`" --port $feedPort" `
        -WorkingDirectory $repositoryRoot -PassThru -WindowStyle Hidden
    Wait-ForHttp "$feedBase/feed.json"

    # Prepare optional mock setup scripts.
    $localScriptPath = ""
    if ($Mode -eq "mock") {
        $mockDirectory = Join-Path $artifacts "mock"
        New-Item -ItemType Directory -Force $mockDirectory | Out-Null
        $template = Get-Content (Join-Path $repositoryRoot "scripts\xrmtoolbox-e2e\mock-setup.ps1.template") -Raw
        $azdoScript = Join-Path $mockDirectory "mock-azdo-setup.ps1"
        $githubScript = Join-Path $mockDirectory "mock-github-setup.ps1"
        [System.IO.File]::WriteAllText($azdoScript, $template.Replace('__PROVIDER__', 'azdo'), [System.Text.UTF8Encoding]::new($false))
        [System.IO.File]::WriteAllText($githubScript, $template.Replace('__PROVIDER__', 'github'), [System.Text.UTF8Encoding]::new($false))
        $localScriptPath = $azdoScript
    }

    # Seed the plugin settings. The settings manager writes to the isolated root.
    $pluginSettingsPath = Join-Path $root "Settings\Alm4Dataverse.XrmToolBox.xml"
    $escape = { param($value) [System.Security.SecurityElement]::Escape($value) }
    $consent = if ($Mode -eq "mock") { $version } else { "" }
    $pluginSettings = @"
<?xml version="1.0" encoding="utf-8"?>
<PluginSettings xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
  <WorkerConsentAcknowledgedVersion>$( & $escape $consent )</WorkerConsentAcknowledgedVersion>
  <SavedTargets />
  <LocalSetupScriptPath>$( & $escape $localScriptPath )</LocalSetupScriptPath>
  <LocalSetupScripts />
  <AdditionalSettings />
</PluginSettings>
"@
    [System.IO.File]::WriteAllText($pluginSettingsPath, $pluginSettings, [System.Text.UTF8Encoding]::new($false))

    # Install the plugin through XrmToolBox's real Tool Library code.
    $harnessPath = Join-Path $artifacts "install-tool.ps1"
    $harness = @"
Add-Type -Path '$xrmToolBoxDir\XrmToolBox.Extensibility.dll'
Add-Type -Path '$xrmToolBoxDir\XrmToolBox.ToolLibrary.dll'
[XrmToolBox.Extensibility.Paths]::OverrideRootPath('$root')
`$settings = New-Object XrmToolBox.ToolLibrary.AppCode.ToolLibrarySettings
`$settings.RepositoryUrl = ''
`$settings.AdditionalRepositories = 'Local|$feedBase/feed.json'
`$settings.NugetSourceUrl = '$feedBase/v2'
`$repositories = New-Object 'System.Collections.Generic.Dictionary[string,string]'
`$library = New-Object XrmToolBox.ToolLibrary.ToolLibrary(`$settings, `$repositories)
try {
    `$library.LoadTools().GetAwaiter().GetResult()
}
catch {
    # The Tool Library compares against Assembly.GetEntryAssembly(), which is
    # null in a PowerShell host. The plugin list is already populated, so set
    # the install action explicitly.
    Write-Verbose `$_.Exception.Message
}
`$plugin = `$library.XrmToolBoxPlugins.Plugins | Where-Object { `$_.NugetId -eq 'Alm4Dataverse.XrmToolBox' }
if (-not `$plugin) { throw 'Alm4Dataverse.XrmToolBox was not found in the custom repository.' }
`$plugin.Action = [XrmToolBox.ToolLibrary.PackageInstallAction]::Install
`$eventArgs = New-Object XrmToolBox.ToolLibrary.AppCode.ToolOperationEventArgs(`$true, `$plugin, [Version]'$version', `$plugin.DownloadUrl)
`$library.DownloadPackage(`$eventArgs, `$library.PendingUpdates)
if (-not (`$library.PerformInstallation(`$library.PendingUpdates, `$null))) {
    throw 'The plugin files could not be copied into the isolated XrmToolBox root.'
}
"@
    [System.IO.File]::WriteAllText($harnessPath, $harness, [System.Text.UTF8Encoding]::new($false))

    Write-Host "Installing the plugin from the private feed..."
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $harnessPath
    if ($LASTEXITCODE -ne 0) {
        throw "The Tool Library installation harness failed."
    }
    if (-not (Test-Path (Join-Path $root "Plugins\Alm4Dataverse.XrmToolBox.dll"))) {
        throw "The plugin was not installed into the isolated XrmToolBox root."
    }

    $workerSource = "$feedBase/v3/index.json"
    $allowLocalSetup = $Mode -eq "mock"
    $firstDebugPort = Get-FreePort
    do {
        $secondDebugPort = Get-FreePort
    } while ($secondDebugPort -eq $firstDebugPort)
    Write-Host "Launching XrmToolBox ($Mode mode)..."
    $xrmToolBoxProcess = Start-XrmToolBox -RootPath $root -WorkerSource $workerSource -DebugPort $firstDebugPort -WebViewDataPath (Join-Path $root "WebView2-first") -AllowLocalSetup:$allowLocalSetup

    Write-Host "Testing the launcher and setup UI..."
    $uiScript = Join-Path $repositoryRoot "scripts\xrmtoolbox-e2e-ui.cjs"
    $firstOutput = & node $uiScript --debugPort $firstDebugPort --mode $Mode --phase first --repo $RepositoryFullName --screenshotDir $screenshots
    if ($LASTEXITCODE -ne 0) {
        throw "The first UI phase failed."
    }
    Write-Host $firstOutput
    $first = $firstOutput | Select-Object -Last 1 | ConvertFrom-Json
    Save-XrmToolBoxWindowScreenshot -Process $xrmToolBoxProcess -Path (Join-Path $screenshots "xrmtoolbox-window-first.png")

    Write-Host "Restarting XrmToolBox to check saved-target persistence..."
    Stop-XrmToolBox
    $xrmToolBoxProcess = Start-XrmToolBox -RootPath $root -WorkerSource $workerSource -DebugPort $secondDebugPort -WebViewDataPath (Join-Path $root "WebView2-second") -AllowLocalSetup:$allowLocalSetup
    $secondOutput = & node $uiScript --debugPort $secondDebugPort --mode $Mode --phase second --repo $RepositoryFullName --screenshotDir $screenshots
    if ($LASTEXITCODE -ne 0) {
        throw "The second UI phase failed."
    }
    Write-Host $secondOutput
    $second = $secondOutput | Select-Object -Last 1 | ConvertFrom-Json
    Save-XrmToolBoxWindowScreenshot -Process $xrmToolBoxProcess -Path (Join-Path $screenshots "xrmtoolbox-window-second.png")

    if (-not $first.savedTarget -or -not $second.savedTarget) {
        throw "Saved-target persistence was not verified."
    }
    if (-not $first.setupFrame) {
        throw "The setup wizard was not displayed."
    }

    Write-Host "XrmToolBox E2E passed."
    Write-Host "  Repositories: $($first.repositories)"
    Write-Host "  Setup frame:  $($first.setupFrame)"
    Write-Host "  Screenshots:  $screenshots"
}
finally {
    if ($xrmToolBoxProcess) {
        Stop-XrmToolBox
    }
    if ($feedServer -and -not $feedServer.HasExited) {
        Stop-Process -Id $feedServer.Id -Force -ErrorAction SilentlyContinue
    }
    Remove-Item Env:\ALM4D_WORKER_NUGET_SOURCE -ErrorAction SilentlyContinue
    Remove-Item Env:\ALM4D_XRMTB_DEBUG_PORT -ErrorAction SilentlyContinue
    Remove-Item Env:\ALM4D_XRMTB_WEBVIEW2_DATA -ErrorAction SilentlyContinue
    Remove-Item Env:\ALM4D_ALLOW_LOCAL_SETUP -ErrorAction SilentlyContinue
    if (-not $KeepArtifacts) {
        # Keep the screenshots but remove the large XrmToolBox download and isolated root.
        Remove-Item -Recurse -Force $root, $xrmToolBoxDir -ErrorAction SilentlyContinue
        Remove-Item -Recurse -Force $feed -ErrorAction SilentlyContinue
    }
}
