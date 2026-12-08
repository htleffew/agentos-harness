# After the MOSS training, checks every arm of both suites against its config, then draws the MOSS suite and the Krea suite.
# Nothing draws unless its check passes. Each step writes one line to queue.log.
$ErrorActionPreference = 'Stop'
$krea = 'C:\image-bench\results\bakeoff\krea_train_20261203'
$moss = 'C:\image-bench\results\bakeoff\moss_train_20261207'
$log = Join-Path $moss 'suite-chain.log'
$queue = Join-Path $krea 'queue.log'
$comfyPy = 'C:\image-bench\ComfyUI\.venv\Scripts\python.exe'
$desk = 'C:\image-bench\desk'

function Say($m) { "$(Get-Date -Format s) $m" | Tee-Object -FilePath $log -Append | Out-Null }
function Note($m) { "$(Get-Date -Format s) $m" | Add-Content -LiteralPath $queue -Encoding utf8 }

Say 'suite chain start; waiting for the MOSS training'
do {
    Start-Sleep -Seconds 30
    $busy = @(Get-CimInstance Win32_Process | Where-Object {
        ($_.CommandLine -like '*train_local_zimage*' -or $_.CommandLine -like '*moss-chain.ps1*') -and $_.ProcessId -ne $PID
    }).Count
} while ($busy -gt 0)

foreach ($c in 'A', 'B', 'C') {
    $f = Join-Path $moss "checkpoints\moss_snofs_${c}_20261207\moss_snofs_${c}_20261207.safetensors"
    if (-not (Test-Path $f)) { Say "stopping: the MOSS final for $c is missing"; exit 1 }
}
if (-not (Test-Path (Join-Path $krea 'checkpoints\krea2raw_B_20261207_v5\krea2raw_B_20261207_v5.safetensors'))) {
    Say 'stopping: B Krea final is missing'; exit 1
}

Say 'writing the arm rows'
& $comfyPy C:\image-bench\bench\suite_rows.py | Out-Null

Say 'checking the MOSS suite'
$env:SUITE_JSON = 'C:/image-bench/results/bakeoff/suite_rows/moss.json'
$env:TRAIN_CONFIG = 'C:/image-bench/results/bakeoff/moss_train_20261207/A/moss_snofs_A_20261207.yaml'
cd $desk
node tools/check-suite.mjs | Tee-Object -FilePath $log -Append | Out-Null
if ($LASTEXITCODE -ne 0) { Say 'stopping: the MOSS suite failed its check'; exit 1 }

Say 'checking the Krea suite'
$env:SUITE_JSON = 'C:/image-bench/results/bakeoff/suite_rows/krea.json'
$env:TRAIN_CONFIG = 'C:/image-bench/results/bakeoff/krea_train_20261203/A/config-v5.yaml'
node tools/check-suite.mjs | Tee-Object -FilePath $log -Append | Out-Null
if ($LASTEXITCODE -ne 0) { Say 'stopping: the Krea suite failed its check'; exit 1 }
Remove-Item Env:SUITE_JSON
Remove-Item Env:TRAIN_CONFIG

Say 'drawing the MOSS suite'
Note 'MOSS suite start'
cmd.exe /d /c "`"$comfyPy`" -u C:\image-bench\bench\lora_suite_moss.py >> `"$(Join-Path $moss 'suite.log')`" 2>&1"
Note "MOSS suite exit $LASTEXITCODE"
Say "MOSS suite exit $LASTEXITCODE"

Say 'drawing the Krea suite'
Note 'Krea suite start'
cmd.exe /d /c "`"$comfyPy`" -u C:\image-bench\bench\lora_suite.py >> `"$(Join-Path $krea 'suite.log')`" 2>&1"
Note "Krea suite exit $LASTEXITCODE"
Say "Krea suite exit $LASTEXITCODE"

Say 'suite chain done'
