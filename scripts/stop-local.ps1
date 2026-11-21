$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$workspaceRoot = Split-Path -Parent $project
$runtime = Join-Path $workspaceRoot '.codepath-local'
foreach ($name in @('ui', 'server')) {
    $pidFile = Join-Path $runtime ($name + '.pid')
    if (Test-Path -LiteralPath $pidFile) {
        $serviceProcessId = [int](Get-Content -LiteralPath $pidFile)
        $process = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $serviceProcessId)
        $entry = if ($name -eq 'ui') { Join-Path $project 'node_modules\vite\bin\vite.js' } else { Join-Path $project 'server\index.mjs' }
        if ($process -and $process.CommandLine -and $process.CommandLine.IndexOf($entry, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
            $modelRoots = @('CodePathAI-native-resources', 'native-resources') | ForEach-Object {
                [IO.Path]::GetFullPath((Join-Path $workspaceRoot $_)) + [IO.Path]::DirectorySeparatorChar
            }
            $engines = @(Get-CimInstance Win32_Process -Filter ('ParentProcessId=' + $serviceProcessId) | Where-Object {
                $_.Name -eq 'llama-server.exe' -and $_.ExecutablePath -and
                ($enginePath = [IO.Path]::GetFullPath($_.ExecutablePath)) -and
                @($modelRoots | Where-Object { $enginePath.StartsWith($_, [StringComparison]::OrdinalIgnoreCase) }).Count -gt 0
            })
            Stop-Process -Id $serviceProcessId
            foreach ($engine in $engines) {
                $currentEngine = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $engine.ProcessId)
                if ($currentEngine -and $currentEngine.CreationDate -eq $engine.CreationDate -and $currentEngine.ExecutablePath -eq $engine.ExecutablePath) {
                    Stop-Process -Id $engine.ProcessId -ErrorAction SilentlyContinue
                }
            }
        }
        Remove-Item -LiteralPath $pidFile
    }
}
Write-Output 'codepath local services stopped.'
