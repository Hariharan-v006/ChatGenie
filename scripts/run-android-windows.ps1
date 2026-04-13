# Sets JAVA_HOME from common install locations, then runs expo run:android.
# Use: npm run android:win   or   powershell -File scripts/run-android-windows.ps1

$ErrorActionPreference = "Stop"

function Test-JavaHome([string]$root) {
  if (-not $root) { return $false }
  $java = Join-Path $root "bin\java.exe"
  return (Test-Path -LiteralPath $java)
}

function Find-JavaHome {
  if ($env:JAVA_HOME -and (Test-JavaHome $env:JAVA_HOME)) {
    return $env:JAVA_HOME
  }

  $candidates = @(
    "${env:ProgramFiles}\Android\Android Studio\jbr",
    "${env:ProgramFiles}\JetBrains\Android Studio\jbr"
  )

  $msJdks = Get-ChildItem "${env:ProgramFiles}\Microsoft\jdk-*" -Directory -ErrorAction SilentlyContinue |
    Sort-Object { $_.Name } -Descending
  foreach ($d in $msJdks) {
    $candidates += $d.FullName
  }

  $adopt = Get-ChildItem "${env:ProgramFiles}\Eclipse Adoptium\jdk-*" -Directory -ErrorAction SilentlyContinue |
    Sort-Object { $_.Name } -Descending
  foreach ($d in $adopt) {
    $candidates += $d.FullName
  }

  foreach ($p in $candidates) {
    if (Test-JavaHome $p) { return $p }
  }

  return $null
}

$jdk = Find-JavaHome
if (-not $jdk) {
  Write-Host ""
  Write-Host "No JDK found. Install JDK 17, then either:" -ForegroundColor Yellow
  Write-Host "  1) Set user env JAVA_HOME to the JDK folder (the one that contains bin\java.exe), and add %JAVA_HOME%\bin to PATH" -ForegroundColor Yellow
  Write-Host "  2) Or run: winget install Microsoft.OpenJDK.17" -ForegroundColor Yellow
  Write-Host ""
  exit 1
}

$env:JAVA_HOME = $jdk
$bin = Join-Path $jdk "bin"
if ($env:Path -notlike "*$bin*") {
  $env:Path = "$bin;$env:Path"
}

Write-Host "Using JAVA_HOME=$jdk" -ForegroundColor Green
Set-Location (Join-Path $PSScriptRoot '..')

function Ensure-AndroidSdk {
  $sdk = $env:ANDROID_HOME
  if ($sdk -and (Test-Path (Join-Path $sdk 'platform-tools'))) {
    return $sdk
  }
  $sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
  if (-not (Test-Path (Join-Path $sdk 'platform-tools'))) {
    Write-Host ""
    Write-Host "Android SDK not found at $sdk" -ForegroundColor Yellow
    Write-Host "Install Android Studio (SDK Manager) or set ANDROID_HOME to your SDK root." -ForegroundColor Yellow
    Write-Host ""
    exit 1
  }
  return $sdk
}

$sdkRoot = Ensure-AndroidSdk
$env:ANDROID_HOME = $sdkRoot
$propsPath = Join-Path (Get-Location) 'android\local.properties'
$line = 'sdk.dir=' + ($sdkRoot -replace '\\', '/')
$needsWrite = $true
if (Test-Path -LiteralPath $propsPath) {
  $existing = Get-Content -LiteralPath $propsPath -Raw
  if ($existing -match 'sdk\.dir\s*=\s*(\S+)' ) {
    $old = $Matches[1].Trim() -replace '\\', '/'
    $new = ($sdkRoot -replace '\\', '/')
    if ($old -eq $new) { $needsWrite = $false }
  }
}
if ($needsWrite) {
  Set-Content -LiteralPath $propsPath -Value $line -Encoding utf8
  Write-Host "Wrote android\local.properties ($line)" -ForegroundColor Green
}

npx expo run:android @args
