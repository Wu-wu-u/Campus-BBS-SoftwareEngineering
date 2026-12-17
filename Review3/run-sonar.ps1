param(
    [string]$ScannerCommand = 'npx.cmd'
)
$ErrorActionPreference = 'Stop'
$taskRepo = Split-Path $PSScriptRoot -Parent
Push-Location $taskRepo
try {
    if (-not $env:SONAR_TOKEN -or -not $env:SONAR_ORGANIZATION -or -not $env:SONAR_PROJECT_KEY) {
        throw 'SonarQube Cloud requires SONAR_TOKEN, SONAR_ORGANIZATION, and SONAR_PROJECT_KEY. Create/access the Cloud project first; no scan was run.'
    }
    # Pass properties explicitly: the NPM scanner does not read project.settings.
    # Authentication is read from SONAR_TOKEN, never placed on the command line.
    $taskArguments = @()
    foreach ($taskLine in Get-Content -LiteralPath (Join-Path $PSScriptRoot 'sonar-project.properties') -Encoding UTF8) {
        $taskProperty = $taskLine.Trim()
        if ($taskProperty -and -not $taskProperty.StartsWith('#')) {
            $taskArguments += '-D' + $taskProperty
        }
    }
    if ($env:SONAR_HOST_URL) {
        $taskArguments += '-Dsonar.host.url=' + $env:SONAR_HOST_URL
    }
    if ($env:SONAR_ORGANIZATION) {
        $taskArguments += '-Dsonar.organization=' + $env:SONAR_ORGANIZATION
    }
    if ($env:SONAR_PROJECT_KEY) {
        $taskArguments += '-Dsonar.projectKey=' + $env:SONAR_PROJECT_KEY
    }
    if ($ScannerCommand -eq 'npx.cmd') {
        & $ScannerCommand --yes --package '@sonar/scan@5.1.0' sonar-scanner-npm @taskArguments
    } else {
        & $ScannerCommand @taskArguments
    }
    if ($LASTEXITCODE -ne 0) { throw "SonarScanner exited with code $LASTEXITCODE" }
} finally {
    Pop-Location
}
