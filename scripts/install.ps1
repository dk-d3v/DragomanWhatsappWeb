# Registers the native host for the current Windows user (ADR-0002).
# Run "npm run build" first. Running this script again is safe.
$ErrorActionPreference = 'Stop'

$hostName = 'com.tarayicitranslate.host'
$root = Split-Path -Parent $PSScriptRoot
$hostDir = Join-Path $root 'dist\host'
$extensionManifest = Join-Path $root 'dist\extension\manifest.json'
$hostScript = Join-Path $hostDir 'host.mjs'

foreach ($file in $hostScript, $extensionManifest) {
    if (-not (Test-Path -LiteralPath $file)) { throw "$file is missing. Run 'npm run build' first." }
}
$node = (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $node) { throw 'Node.js was not found.' }

$extensionId = & $node (Join-Path $PSScriptRoot 'extension-id.mjs') $extensionManifest
if ($LASTEXITCODE -ne 0) { throw 'The extension id could not be read.' }

# Chrome on Windows starts a .bat or .exe, not a Node.js script.
$launcher = Join-Path $hostDir 'host.bat'
$oem = [Text.Encoding]::GetEncoding([Globalization.CultureInfo]::CurrentCulture.TextInfo.OEMCodePage)
[IO.File]::WriteAllText($launcher, "@echo off`r`n`"$node`" `"%~dp0host.mjs`"`r`n", $oem)

$hostManifest = Join-Path $hostDir "$hostName.json"
$json = [ordered]@{
    name            = $hostName
    description     = 'Tarayici Translate native host'
    path            = $launcher
    type            = 'stdio'
    allowed_origins = @("chrome-extension://$extensionId/")
} | ConvertTo-Json
[IO.File]::WriteAllText($hostManifest, $json, (New-Object Text.UTF8Encoding $false))

Write-Host 'Testing the launcher...'
& $node (Join-Path $PSScriptRoot 'test-launcher.mjs') $launcher
if ($LASTEXITCODE -ne 0) { throw 'The launcher test failed. Nothing was registered.' }

$key = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName"
New-Item -Path $key -Force | Out-Null
Set-Item -Path $key -Value $hostManifest

Write-Host "Registered $hostName for extension $extensionId." -ForegroundColor Green
