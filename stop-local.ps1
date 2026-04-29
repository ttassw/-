$ErrorActionPreference = 'Stop'

$projectRoot = $PSScriptRoot
$preferredPort = 4188
$bridgePort = 3211
$serverStateFile = Join-Path $projectRoot '.local-dev-server.json'
$portFile = Join-Path $projectRoot '.local-port'

function Remove-FileIfExists {
  param(
    [string]$Path
  )

  if (Test-Path $Path -PathType Leaf) {
    Remove-Item $Path -Force
  }
}

function Get-StateProcessId {
  param(
    [switch]$Bridge
  )

  if (-not (Test-Path $serverStateFile -PathType Leaf)) {
    return $null
  }

  try {
    $state = Get-Content $serverStateFile -Raw | ConvertFrom-Json
    $trackedProcessId = if ($Bridge) { $state.bridgeProcessId } else { $state.processId }

    if ($trackedProcessId) {
      return [int]$trackedProcessId
    }
  } catch {
  }

  return $null
}

function Stop-ProcessTreeById {
  param(
    [int]$ProcessId
  )

  try {
    taskkill /PID $ProcessId /T /F | Out-Null
    return $true
  } catch {
    return $false
  }
}

function Stop-ListenerOnPreferredPort {
  param(
    [int]$Port,
    [string[]]$CommandPatterns
  )

  $listeners = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique

  foreach ($processId in $listeners) {
    try {
      $process = Get-CimInstance Win32_Process -Filter "ProcessId = $processId" -ErrorAction Stop
    } catch {
      continue
    }

    $matchesPattern = $false

    foreach ($pattern in $CommandPatterns) {
      if ($process.CommandLine -like $pattern) {
        $matchesPattern = $true
        break
      }
    }

    if ($process.CommandLine -and $process.CommandLine -like "*$projectRoot*" -and $matchesPattern) {
      Stop-ProcessTreeById -ProcessId ([int]$processId) | Out-Null
    }
  }
}

$stateProcessId = Get-StateProcessId
$bridgeStateProcessId = Get-StateProcessId -Bridge

if ($stateProcessId) {
  Stop-ProcessTreeById -ProcessId $stateProcessId | Out-Null
}

if ($bridgeStateProcessId) {
  Stop-ProcessTreeById -ProcessId $bridgeStateProcessId | Out-Null
}

Stop-ListenerOnPreferredPort -Port $preferredPort -CommandPatterns @('*vite*', '*npm*')
Stop-ListenerOnPreferredPort -Port $bridgePort -CommandPatterns @('*minimax-bridge*', '*node*')
Remove-FileIfExists -Path $serverStateFile
Remove-FileIfExists -Path $portFile
