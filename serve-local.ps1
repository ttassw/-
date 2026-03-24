$ErrorActionPreference = 'Stop'

$distRoot = Join-Path $PSScriptRoot 'dist'

if (-not (Test-Path $distRoot -PathType Container)) {
  Write-Host "Missing dist folder at $distRoot" -ForegroundColor Red
  exit 1
}

function Get-FreePort {
  param(
    [int[]]$Candidates
  )

  foreach ($candidate in $Candidates) {
    try {
      $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $candidate)
      $listener.Start()
      $listener.Stop()
      return $candidate
    } catch {
    }
  }

  throw "No free port found."
}

function Get-ContentType {
  param(
    [string]$Path
  )

  switch ([System.IO.Path]::GetExtension($Path).ToLowerInvariant()) {
    '.html' { 'text/html; charset=utf-8' }
    '.js' { 'application/javascript; charset=utf-8' }
    '.css' { 'text/css; charset=utf-8' }
    '.json' { 'application/json; charset=utf-8' }
    '.svg' { 'image/svg+xml' }
    '.png' { 'image/png' }
    '.jpg' { 'image/jpeg' }
    '.jpeg' { 'image/jpeg' }
    '.webp' { 'image/webp' }
    '.ico' { 'image/x-icon' }
    '.txt' { 'text/plain; charset=utf-8' }
    default { 'application/octet-stream' }
  }
}

function Write-FileResponse {
  param(
    [System.Net.HttpListenerResponse]$Response,
    [string]$FilePath
  )

  $bytes = [System.IO.File]::ReadAllBytes($FilePath)
  $Response.StatusCode = 200
  $Response.ContentType = Get-ContentType -Path $FilePath
  $Response.ContentLength64 = $bytes.Length
  $Response.OutputStream.Write($bytes, 0, $bytes.Length)
  $Response.OutputStream.Close()
}

$port = Get-FreePort -Candidates (4174..4190)
$listener = [System.Net.HttpListener]::new()
$prefix = "http://127.0.0.1:$port/"
$listener.Prefixes.Add($prefix)
$listener.Start()

$editorUrl = "${prefix}flow?id=character-design-map"
Write-Host "Flow Whiteboard is running from the latest local dist." -ForegroundColor Green
Write-Host "Open: $editorUrl"
Write-Host "Keep this window open while using the whiteboard." -ForegroundColor DarkGray

Start-Process $editorUrl | Out-Null

try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $requestPath = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath.TrimStart('/'))

    if ([string]::IsNullOrWhiteSpace($requestPath)) {
      $requestPath = 'index.html'
    }

    $safeRelativePath = $requestPath -replace '/', '\'
    $candidatePath = Join-Path $distRoot $safeRelativePath
    $indexPath = Join-Path $distRoot 'index.html'

    if ((Test-Path $candidatePath -PathType Leaf) -and $candidatePath.StartsWith($distRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
      Write-FileResponse -Response $context.Response -FilePath $candidatePath
      continue
    }

    Write-FileResponse -Response $context.Response -FilePath $indexPath
  }
} finally {
  if ($listener.IsListening) {
    $listener.Stop()
  }
  $listener.Close()
}
