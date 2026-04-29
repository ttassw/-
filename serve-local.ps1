$ErrorActionPreference = 'Stop'

$preferredPort = 4188
$projectRoot = $PSScriptRoot
$portFile = Join-Path $projectRoot '.local-port'
$outputDir = Join-Path $projectRoot 'output\local-dev'
$serverStateFile = Join-Path $projectRoot '.local-dev-server.json'
$stdoutLog = Join-Path $outputDir 'vite-dev.out.log'
$stderrLog = Join-Path $outputDir 'vite-dev.err.log'
$bridgeStdoutLog = Join-Path $outputDir 'minimax-bridge.out.log'
$bridgeStderrLog = Join-Path $outputDir 'minimax-bridge.err.log'
$baseUrl = "http://127.0.0.1:$preferredPort"
$editorUrl = "$baseUrl/flow?id=character-design-map"
$bridgeUrl = 'http://127.0.0.1:3211/status'

New-Item -ItemType Directory -Force -Path $outputDir | Out-Null

function Show-ErrorMessage {
  param(
    [string]$Message
  )

  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show($Message, 'Flow Whiteboard', 'OK', 'Error') | Out-Null
}

function Test-HttpReady {
  param(
    [string]$Url
  )

  try {
    Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 2 | Out-Null
    return $true
  } catch {
    return $false
  }
}

function Get-ServerState {
  if (-not (Test-Path $serverStateFile -PathType Leaf)) {
    return $null
  }

  try {
    return Get-Content $serverStateFile -Raw | ConvertFrom-Json
  } catch {
    return $null
  }
}

function Save-ServerState {
  param(
    [int]$ProcessId,
    [string]$Url,
    [Nullable[int]]$BridgeProcessId = $null
  )

  [pscustomobject]@{
    processId = $ProcessId
    bridgeProcessId = $BridgeProcessId
    url = $Url
    startedAt = (Get-Date).ToString('o')
  } | ConvertTo-Json | Set-Content -Path $serverStateFile -Encoding UTF8
}

function Clear-ServerState {
  if (Test-Path $serverStateFile -PathType Leaf) {
    Remove-Item $serverStateFile -Force
  }
}

function Get-TrackedProcess {
  param(
    [switch]$Bridge
  )

  $state = Get-ServerState

  $trackedProcessId = if ($Bridge) { $state.bridgeProcessId } else { $state.processId }

  if (-not $state -or -not $trackedProcessId) {
    return $null
  }

  try {
    return Get-Process -Id ([int]$trackedProcessId) -ErrorAction Stop
  } catch {
    if (-not $Bridge) {
      Clear-ServerState
    }
    return $null
  }
}

function Get-ListeningProcess {
  param(
    [int]$Port
  )

  try {
    $processId = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction Stop |
      Select-Object -ExpandProperty OwningProcess -Unique |
      Select-Object -First 1

    if (-not $processId) {
      return $null
    }

    return Get-Process -Id ([int]$processId) -ErrorAction Stop
  } catch {
    return $null
  }
}

function Start-DevServer {
  if (-not (Test-Path (Join-Path $projectRoot 'node_modules') -PathType Container)) {
    throw "Missing node_modules. Run 'npm install' in $projectRoot first."
  }

  if (Test-Path $stdoutLog -PathType Leaf) {
    Clear-Content $stdoutLog
  }

  if (Test-Path $stderrLog -PathType Leaf) {
    Clear-Content $stderrLog
  }

  $process = Start-Process `
    -FilePath 'cmd.exe' `
    -ArgumentList '/c', "npm.cmd run dev -- --host 127.0.0.1 --port $preferredPort --strictPort" `
    -WorkingDirectory $projectRoot `
    -RedirectStandardOutput $stdoutLog `
    -RedirectStandardError $stderrLog `
    -WindowStyle Hidden `
    -PassThru

  for ($attempt = 0; $attempt -lt 60; $attempt += 1) {
    if ($process.HasExited) {
      $stderr = if (Test-Path $stderrLog) { Get-Content $stderrLog -Raw } else { '' }
      $stdout = if (Test-Path $stdoutLog) { Get-Content $stdoutLog -Raw } else { '' }
      throw "Dev server exited early.`n`nSTDERR:`n$stderr`nSTDOUT:`n$stdout"
    }

    if (Test-HttpReady -Url $baseUrl) {
      Save-ServerState -ProcessId $process.Id -Url $editorUrl
      return $process
    }

    Start-Sleep -Milliseconds 500
  }

  throw "Dev server did not become ready on $baseUrl in time."
}

function Start-MiniMaxBridge {
  $existingBridgeProcess = Get-ListeningProcess -Port 3211

  if ($existingBridgeProcess -and (Test-HttpReady -Url $bridgeUrl)) {
    return $existingBridgeProcess
  }

  if (Test-Path $bridgeStdoutLog -PathType Leaf) {
    Clear-Content $bridgeStdoutLog
  }

  if (Test-Path $bridgeStderrLog -PathType Leaf) {
    Clear-Content $bridgeStderrLog
  }

  $process = Start-Process `
    -FilePath 'node.exe' `
    -ArgumentList '.\scripts\minimax-bridge.mjs' `
    -WorkingDirectory $projectRoot `
    -RedirectStandardOutput $bridgeStdoutLog `
    -RedirectStandardError $bridgeStderrLog `
    -WindowStyle Hidden `
    -PassThru

  for ($attempt = 0; $attempt -lt 30; $attempt += 1) {
    if ($process.HasExited) {
      $stderr = if (Test-Path $bridgeStderrLog) { Get-Content $bridgeStderrLog -Raw } else { '' }
      $stdout = if (Test-Path $bridgeStdoutLog) { Get-Content $bridgeStdoutLog -Raw } else { '' }
      throw "MiniMax bridge exited early.`n`nSTDERR:`n$stderr`nSTDOUT:`n$stdout"
    }

    if (Test-HttpReady -Url $bridgeUrl) {
      return $process
    }

    Start-Sleep -Milliseconds 500
  }

  throw "MiniMax bridge did not become ready on $bridgeUrl in time."
}

try {
  $trackedProcess = Get-TrackedProcess
  $trackedBridgeProcess = Get-TrackedProcess -Bridge

  if ($trackedProcess -and (Test-HttpReady -Url $baseUrl) -and $trackedBridgeProcess -and (Test-HttpReady -Url $bridgeUrl)) {
    [System.IO.File]::WriteAllText($portFile, $editorUrl, [System.Text.Encoding]::UTF8)
    Start-Process "$editorUrl&v=$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())" | Out-Null
    exit 0
  }

  if ($trackedProcess -and -not $trackedProcess.HasExited) {
    try {
      Stop-Process -Id $trackedProcess.Id -Force -ErrorAction Stop
    } catch {
    }
  }

  if ($trackedBridgeProcess -and -not $trackedBridgeProcess.HasExited) {
    try {
      Stop-Process -Id $trackedBridgeProcess.Id -Force -ErrorAction Stop
    } catch {
    }
  }

  Clear-ServerState
  $devProcess = Start-DevServer
  $bridgeProcessId = $null

  try {
    $bridgeProcess = Start-MiniMaxBridge
    $bridgeProcessId = $bridgeProcess.Id
  } catch {
    if (Test-Path $bridgeStderrLog -PathType Leaf) {
      Add-Content -Path $bridgeStderrLog -Value "`n[serve-local] $($_.Exception.Message)"
    }
  }

  Save-ServerState -ProcessId $devProcess.Id -Url $editorUrl -BridgeProcessId $bridgeProcessId
  [System.IO.File]::WriteAllText($portFile, $editorUrl, [System.Text.Encoding]::UTF8)
  Start-Process "$editorUrl&v=$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())" | Out-Null
} catch {
  Show-ErrorMessage -Message $_.Exception.Message
  exit 1
}
