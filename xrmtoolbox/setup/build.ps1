<#
.SYNOPSIS
Builds the shared web UI, builds the XrmToolBox plugin and creates the NuGet package.

.DESCRIPTION
The package version is read from pptb/setup/package.json so the PPTB tool and
the XrmToolBox companion share the repository release version and v* tag.

.PARAMETER Version
Optional version override. Defaults to pptb/setup/package.json.

.PARAMETER Configuration
Build configuration. Defaults to Release.

.PARAMETER SkipWebUi
Skip the npm build and use the existing Alm4Dataverse.XrmToolBox/ui folder.

.PARAMETER OutputDirectory
Where to write the .nupkg. Defaults to artifacts/xrmtoolbox at the repository root.
#>
[CmdletBinding()]
param(
    [string]$Version,
    [string]$Configuration = "Release",
    [switch]$SkipWebUi,
    [string]$OutputDirectory
)

$ErrorActionPreference = "Stop"
$setupRoot = $PSScriptRoot
$repositoryRoot = (Resolve-Path (Join-Path $setupRoot "..\..")).Path
$projectDirectory = Join-Path $setupRoot "Alm4Dataverse.XrmToolBox"
$projectPath = Join-Path $projectDirectory "Alm4Dataverse.XrmToolBox.csproj"
$uiPath = Join-Path $projectDirectory "ui"

if (-not $Version) {
    $packageJson = Get-Content (Join-Path $repositoryRoot "pptb\setup\package.json") -Raw | ConvertFrom-Json
    $Version = $packageJson.version
}
if ($Version -notmatch '^\d+\.\d+\.\d+$') {
    throw "Version '$Version' must be a stable major.minor.patch version."
}

$project = Get-Content $projectPath -Raw
$xrmToolBoxVersion = [regex]::Match(
    $project,
    '<PackageReference Include="XrmToolBoxPackage" Version="([^"]+)"'
).Groups[1].Value
if (-not $xrmToolBoxVersion) {
    throw "The XrmToolBoxPackage version could not be read from $projectPath."
}

if (-not $OutputDirectory) {
    $OutputDirectory = Join-Path $repositoryRoot "artifacts\xrmtoolbox"
}
New-Item -ItemType Directory -Force $OutputDirectory | Out-Null

if (-not $SkipWebUi) {
    Write-Host "Building the shared ALM4Dataverse web UI..."
    Push-Location $repositoryRoot
    try {
        & npm run build --workspace "@alm4dataverse/powerplatformtoolbox-setup"
        if ($LASTEXITCODE -ne 0) {
            throw "The web UI build failed with exit code $LASTEXITCODE."
        }
    }
    finally {
        Pop-Location
    }

    $distPath = Join-Path $repositoryRoot "pptb\setup\dist"
    if (-not (Test-Path (Join-Path $distPath "index.html"))) {
        throw "The web UI build did not produce $distPath\index.html."
    }

    if (Test-Path $uiPath) {
        Remove-Item -Recurse -Force $uiPath
    }
    New-Item -ItemType Directory -Force $uiPath | Out-Null
    Copy-Item -Recurse -Force (Join-Path $distPath "*") $uiPath
}

if (-not (Test-Path (Join-Path $uiPath "index.html"))) {
    throw "The plugin UI folder is missing index.html. Run without -SkipWebUi or build the UI first."
}

Write-Host "Building Alm4Dataverse.XrmToolBox $Version..."
& dotnet build $projectPath -c $Configuration -p:Version=$Version --nologo
if ($LASTEXITCODE -ne 0) {
    throw "The XrmToolBox plugin build failed with exit code $LASTEXITCODE."
}

$template = Get-Content (Join-Path $setupRoot "Alm4Dataverse.XrmToolBox.nuspec.template") -Raw
$nuspec = $template
$nuspec = $nuspec.Replace('$version$', $Version)
$nuspec = $nuspec.Replace('$xrmToolBoxVersion$', $xrmToolBoxVersion)
$nuspec = $nuspec.Replace('$configuration$', $Configuration)
$generatedNuspec = Join-Path $OutputDirectory "Alm4Dataverse.XrmToolBox.nuspec"
[System.IO.File]::WriteAllText($generatedNuspec, $nuspec, [System.Text.UTF8Encoding]::new($false))

Write-Host "Packing Alm4Dataverse.XrmToolBox $Version..."
& dotnet pack $projectPath -c $Configuration -p:NuspecFile=$generatedNuspec -p:NuspecBasePath=$setupRoot -p:NoBuild=true -o $OutputDirectory --nologo
if ($LASTEXITCODE -ne 0) {
    throw "The XrmToolBox package failed with exit code $LASTEXITCODE."
}

$packagePath = Join-Path $OutputDirectory "Alm4Dataverse.XrmToolBox.$Version.nupkg"
if (-not (Test-Path $packagePath)) {
    throw "The expected package $packagePath was not created."
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead($packagePath)
try {
    $required = @(
        "lib/net48/Plugins/Alm4Dataverse.XrmToolBox.dll",
        "lib/net48/Plugins/Alm4Dataverse.XrmToolBox/Alm4Dataverse.Toolbox.Core.dll",
        "lib/net48/Plugins/Alm4Dataverse.XrmToolBox/ui/index.html"
    )
    foreach ($entry in $required) {
        if (-not ($archive.Entries | Where-Object { $_.FullName -eq $entry })) {
            throw "The package is missing $entry."
        }
    }

    $nuspecEntry = $archive.Entries | Where-Object { $_.FullName -like "*.nuspec" } | Select-Object -First 1
    $reader = [System.IO.StreamReader]::new($nuspecEntry.Open())
    try {
        $packedNuspec = $reader.ReadToEnd()
    }
    finally {
        $reader.Dispose()
    }
    if ($packedNuspec -notmatch "<id>Alm4Dataverse\.XrmToolBox</id>") {
        throw "The package id is not Alm4Dataverse.XrmToolBox."
    }
    if ($packedNuspec -notmatch "<version>$([regex]::Escape($Version))</version>") {
        throw "The package version is not $Version."
    }
    if ($packedNuspec -notmatch 'dependency id="XrmToolBoxPackage"') {
        throw "The package does not depend on XrmToolBoxPackage."
    }
}
finally {
    $archive.Dispose()
}

Write-Host "Created $packagePath"
Write-Output $packagePath
