$ErrorActionPreference = "Stop"

$root = $PSScriptRoot
$backendDir = Join-Path $root "space-debris-collision"
$frontendDir = Join-Path $root "frontend"

if (-not $env:JAVA_HOME) {
  $jdkCandidates = @(
    "C:\Program Files\Java",
    "C:\Program Files\Eclipse Adoptium",
    "C:\Program Files\Microsoft"
  )
  foreach ($base in $jdkCandidates) {
    if (Test-Path $base) {
      $found = Get-ChildItem $base -Directory -ErrorAction SilentlyContinue |
        Where-Object { Test-Path (Join-Path $_.FullName "bin\java.exe") } |
        Sort-Object Name -Descending |
        Select-Object -First 1
      if ($found) {
        $env:JAVA_HOME = $found.FullName
        $env:Path = "$($env:JAVA_HOME)\bin;$env:Path"
        Write-Host "Using JAVA_HOME=$($env:JAVA_HOME)"
        break
      }
    }
  }
}

if (-not (Test-Path (Join-Path $frontendDir "node_modules"))) {
  Write-Host "Installing frontend dependencies (npm install)..."
  Push-Location $frontendDir
  npm.cmd install
  Pop-Location
}

Write-Host "Starting Postgres and Redis with Docker Compose..."
Push-Location $backendDir
docker compose up -d
Pop-Location

Write-Host "Starting Spring backend on http://localhost:8080 ..."
$backendCommand = if ($env:JAVA_HOME) {
  "`$env:JAVA_HOME='$($env:JAVA_HOME)'; `$env:Path='$($env:JAVA_HOME)\bin;' + `$env:Path; .\mvnw.cmd spring-boot:run"
} else {
  ".\mvnw.cmd spring-boot:run"
}
Start-Process powershell.exe `
  -WorkingDirectory $backendDir `
  -ArgumentList "-NoExit", "-Command", $backendCommand

Write-Host "Starting Vite frontend on http://localhost:5173 ..."
Start-Process powershell.exe `
  -WorkingDirectory $frontendDir `
  -ArgumentList "-NoExit", "-Command", "npm.cmd run dev -- --host 127.0.0.1"

Write-Host ""
Write-Host "All launch commands were sent."
Write-Host "Frontend: http://localhost:5173"
Write-Host "Backend:  http://localhost:8080"
