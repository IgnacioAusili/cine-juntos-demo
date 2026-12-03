[CmdletBinding()]
param(
  [ValidateRange(1, 65535)]
  [int]$Port = 8080,
  [switch]$Remove
)

$ErrorActionPreference = "Stop"
$ruleName = "CineJuntos-Dev-LAN-TCP-$Port"
$ruleDisplayName = "Cine Juntos development server (LAN TCP $Port)"

$existingRule = $null
$ruleIsReady = $false
try {
  Import-Module NetSecurity -ErrorAction Stop
  $existingRule = Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue
  if ($existingRule) {
    $portFilter = Get-NetFirewallPortFilter -AssociatedNetFirewallRule $existingRule
    $addressFilter = Get-NetFirewallAddressFilter -AssociatedNetFirewallRule $existingRule
    $ruleIsReady = $existingRule.Enabled -eq "True" -and
      $existingRule.Direction -eq "Inbound" -and
      $existingRule.Action -eq "Allow" -and
      $existingRule.Profile -eq "Any" -and
      @($portFilter.Protocol) -contains "TCP" -and
      @($portFilter.LocalPort | ForEach-Object { "$_" }) -contains "$Port" -and
      @($addressFilter.RemoteAddress) -contains "LocalSubnet"
  }
} catch {
  $ruleIsReady = $false
}

if ($Remove -and -not $existingRule) {
  Write-Output "No existia una regla de Cine Juntos para TCP $Port."
  exit 0
}
if (-not $Remove -and $ruleIsReady) {
  Write-Output "La regla de Firewall ya esta configurada para TCP $Port desde la subred local."
  exit 0
}

$principal = [Security.Principal.WindowsPrincipal]::new(
  [Security.Principal.WindowsIdentity]::GetCurrent()
)
$isAdministrator = $principal.IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator
)

if (-not $isAdministrator) {
  $windowsPowerShell = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
  $arguments = @(
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    ('"{0}"' -f $PSCommandPath),
    "-Port",
    "$Port"
  )
  if ($Remove) { $arguments += "-Remove" }

  try {
    $elevatedProcess = Start-Process `
      -FilePath $windowsPowerShell `
      -ArgumentList $arguments `
      -Verb RunAs `
      -WindowStyle Hidden `
      -Wait `
      -PassThru
  } catch {
    Write-Error "No se pudo obtener permiso de administrador. Acepta el aviso de Windows para modificar el Firewall. $($_.Exception.Message)"
    exit 1
  }

  if ($elevatedProcess.ExitCode -ne 0) { exit $elevatedProcess.ExitCode }
  if ($Remove) {
    Write-Output "Regla de Firewall eliminada: $ruleDisplayName"
  } else {
    Write-Output "Regla de Firewall configurada: TCP $Port desde la subred local."
  }
  exit 0
}

Import-Module NetSecurity
$existingRule = Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue

if ($Remove) {
  if ($existingRule) {
    Remove-NetFirewallRule -InputObject $existingRule
    Write-Output "Regla de Firewall eliminada: $ruleDisplayName"
  } else {
    Write-Output "No existia una regla de Cine Juntos para TCP $Port."
  }
  exit 0
}

if ($existingRule) {
  Remove-NetFirewallRule -InputObject $existingRule
}

New-NetFirewallRule `
  -Name $ruleName `
  -DisplayName $ruleDisplayName `
  -Description "Permite a dispositivos de la subred local acceder al servidor de desarrollo de Cine Juntos." `
  -Direction Inbound `
  -Action Allow `
  -Enabled True `
  -Profile Any `
  -Protocol TCP `
  -LocalPort $Port `
  -RemoteAddress LocalSubnet | Out-Null

Write-Output "Regla de Firewall configurada: TCP $Port desde la subred local."
