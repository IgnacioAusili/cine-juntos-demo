[CmdletBinding()]
param(
  [ValidateRange(1, 65535)]
  [int]$Port = 8080
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot

function Get-SupportedNode {
  $command = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $command) { return $null }
  $versionText = (& $command.Source --version).Trim()
  if ($LASTEXITCODE -ne 0 -or $versionText -notmatch "^v(\d+)\.") { return $null }
  if ([int]$Matches[1] -lt 22) { return $null }
  if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) { return $null }
  return $command
}

function Install-PortableNode {
  $cacheDirectory = Join-Path $env:LOCALAPPDATA "CineJuntos\node"
  if (Test-Path -LiteralPath $cacheDirectory) {
    foreach ($cachedNode in Get-ChildItem -LiteralPath $cacheDirectory -Directory) {
      $cachedNodePath = Join-Path $cachedNode.FullName "node.exe"
      $cachedNpmPath = Join-Path $cachedNode.FullName "npm.cmd"
      if (-not (Test-Path -LiteralPath $cachedNodePath) -or -not (Test-Path -LiteralPath $cachedNpmPath)) { continue }
      $cachedVersion = (& $cachedNodePath --version).Trim()
      if ($LASTEXITCODE -eq 0 -and $cachedVersion -match "^v(\d+)\." -and [int]$Matches[1] -ge 22) {
        return $cachedNode.FullName
      }
    }
  }

  $architecture = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()
  switch ($architecture) {
    "X64" { $nodeArchitecture = "x64" }
    "Arm64" { $nodeArchitecture = "arm64" }
    default { throw "No hay una instalación automática de Node.js 22 para Windows/$architecture." }
  }

  $distributionUrl = "https://nodejs.org/dist/latest-v22.x"
  $checksums = (Invoke-WebRequest -Uri "$distributionUrl/SHASUMS256.txt").Content
  $pattern = "(?m)^([0-9a-fA-F]{64})\s+(node-v22\.[^\s]*-win-$nodeArchitecture\.zip)$"
  $match = [regex]::Match($checksums, $pattern)
  if (-not $match.Success) { throw "No se encontró el paquete oficial de Node.js para Windows/$nodeArchitecture." }

  $expectedHash = $match.Groups[1].Value.ToLowerInvariant()
  $archiveName = $match.Groups[2].Value
  $version = [regex]::Match($archiveName, "^node-(v22\.[0-9.]+)-").Groups[1].Value
  $cacheRoot = Join-Path $env:LOCALAPPDATA "CineJuntos\node\$version"
  $nodeExecutable = Join-Path $cacheRoot "node.exe"
  if (Test-Path -LiteralPath $nodeExecutable) { return $cacheRoot }

  $temporaryRoot = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString("N"))
  $archivePath = Join-Path $temporaryRoot $archiveName
  New-Item -ItemType Directory -Path $temporaryRoot -Force | Out-Null
  try {
    Write-Host "Node.js 22 no está disponible. Descargando la versión compatible..."
    Invoke-WebRequest -Uri "$distributionUrl/$archiveName" -OutFile $archivePath
    $actualHash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -ne $expectedHash) { throw "La verificación SHA-256 de Node.js falló; no se instalará el archivo." }

    Expand-Archive -LiteralPath $archivePath -DestinationPath $temporaryRoot
    $extractedDirectory = Join-Path $temporaryRoot ([IO.Path]::GetFileNameWithoutExtension($archiveName))
    New-Item -ItemType Directory -Path (Split-Path -Parent $cacheRoot) -Force | Out-Null
    if (Test-Path -LiteralPath $cacheRoot) {
      $cacheParent = [IO.Path]::GetFullPath((Split-Path -Parent $cacheRoot)).TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
      $resolvedCacheRoot = [IO.Path]::GetFullPath($cacheRoot)
      if (-not $resolvedCacheRoot.StartsWith($cacheParent, [StringComparison]::OrdinalIgnoreCase)) {
        throw "La ruta de instalación de Node.js no es válida."
      }
      Remove-Item -LiteralPath $resolvedCacheRoot -Recurse -Force
    }
    Move-Item -LiteralPath $extractedDirectory -Destination $cacheRoot
  } finally {
    Remove-Item -LiteralPath $temporaryRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
  return $cacheRoot
}

try {
  $node = Get-SupportedNode
  if ($node) {
    $npm = Get-Command npm.cmd -ErrorAction Stop
  } else {
    $nodeRoot = Install-PortableNode
    $env:Path = "$nodeRoot;$env:Path"
    $npmPath = Join-Path $nodeRoot "npm.cmd"
    if (-not (Test-Path -LiteralPath $npmPath)) { throw "La descarga de Node.js no incluye npm.cmd." }
    $npm = Get-Item -LiteralPath $npmPath
  }

  & $npm.Source run start:local -- --port $Port
  exit $LASTEXITCODE
} catch {
  Write-Host ""
  Write-Host $_.Exception.Message -ForegroundColor Red
  exit 1
}
