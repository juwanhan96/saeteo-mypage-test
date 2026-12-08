param(
    [ValidateSet('start', 'stop')]
    [string]$Action = 'start'
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$stateDir = Join-Path $projectRoot '.saeteo-dev'
$statePath = Join-Path $stateDir 'servers.json'
$services = @(
    @{ Name = 'api'; Path = 'node_modules/wrangler/bin/wrangler.js'; Arguments = 'dev --local --port 8787'; Port = 8787 },
    @{ Name = 'web'; Path = 'node_modules/vite/bin/vite.js'; Arguments = ''; Port = 5173 }
)

function Get-ManagedProcess($server) {
    $process = Get-Process -Id $server.Id -ErrorAction SilentlyContinue
    if ($process -and $process.StartTime.ToFileTimeUtc() -eq [long]$server.StartTime) {
        $process
    }
}

function Stop-ManagedServers($servers) {
    foreach ($server in $servers) {
        $process = Get-ManagedProcess $server
        if ($process) {
            try {
                if ($PSVersionTable.PSEdition -eq 'Core') {
                    $process.Kill($true)
                } else {
                    & taskkill.exe /PID $process.Id /T /F | Out-Null
                    if ($LASTEXITCODE -ne 0) { throw 'taskkill failed.' }
                }
                [void]$process.WaitForExit(5000)
            } catch {
                if (Get-ManagedProcess $server) { throw }
            }
        }
    }
}

New-Item -ItemType Directory -Path $stateDir -Force | Out-Null
$lock = [IO.File]::Open((Join-Path $stateDir 'launcher.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
$previousConfigHome = $env:XDG_CONFIG_HOME
try {
    $servers = @()
    if (Test-Path -LiteralPath $statePath) {
        $servers = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    }

    if ($Action -eq 'stop') {
        Stop-ManagedServers $servers
        if (Test-Path -LiteralPath $statePath) { Remove-Item -LiteralPath $statePath }
        Write-Host 'Local servers stopped.'
        return
    }

    if ($servers | Where-Object { Get-ManagedProcess $_ }) {
        throw 'A managed server is already running. From the project root, run .\script-tools\run-local.ps1 stop before restarting.'
    }

    $listeners = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    foreach ($service in $services) {
        if ($listeners.Port -contains $service.Port) { throw "Port $($service.Port) is already in use." }
        if (!(Test-Path -LiteralPath (Join-Path $projectRoot $service.Path))) {
            throw 'Run npm install from the project root first.'
        }
    }

    $env:XDG_CONFIG_HOME = Join-Path $stateDir 'config'
    Push-Location -LiteralPath $projectRoot
    try {
        & npm.cmd run db:migrate:local
        if ($LASTEXITCODE -ne 0) { throw 'Local D1 migration failed.' }
    } finally {
        Pop-Location
    }

    $servers = @()
    try {
        foreach ($service in $services) {
            $entryPoint = Join-Path $projectRoot $service.Path
            $process = Start-Process -FilePath 'node.exe' -ArgumentList "`"$entryPoint`" $($service.Arguments)" `
                -WorkingDirectory (Join-Path $projectRoot "apps/$($service.Name)") -WindowStyle Hidden -PassThru `
                -RedirectStandardOutput (Join-Path $stateDir "$($service.Name).log") `
                -RedirectStandardError (Join-Path $stateDir "$($service.Name).err.log")
            $servers += @{ Name = $service.Name; Id = $process.Id; StartTime = "$($process.StartTime.ToFileTimeUtc())" }
            ConvertTo-Json -InputObject $servers | Set-Content -LiteralPath $statePath -Encoding UTF8
        }

        $deadline = [DateTime]::UtcNow.AddSeconds(30)
        do {
            foreach ($server in $servers) {
                if (!(Get-ManagedProcess $server)) { throw "$($server.Name) exited. See its logs in .saeteo-dev." }
            }
            $ports = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port
            $ready = ($ports -contains 8787) -and ($ports -contains 5173)
            if (!$ready) { Start-Sleep -Milliseconds 250 }
        } until ($ready -or [DateTime]::UtcNow -ge $deadline)
        if (!$ready) { throw 'Startup timed out. See the logs in .saeteo-dev.' }
    } catch {
        Stop-ManagedServers $servers
        if (Test-Path -LiteralPath $statePath) { Remove-Item -LiteralPath $statePath }
        throw
    }

    Write-Host 'API: http://localhost:8787 | Web: http://localhost:5173'
    Write-Host 'Logs: .saeteo-dev | Stop from the project root: .\script-tools\run-local.ps1 stop'
} finally {
    $env:XDG_CONFIG_HOME = $previousConfigHome
    $lock.Dispose()
}
