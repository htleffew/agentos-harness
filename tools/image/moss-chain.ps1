# Finishes the Krea round-5 LoRA for B, then trains the three MOSS LoRAs on the SNOFS checkpoint.
# The Krea LoRAs stay as the fallback and as a possible source of pictures for a later MOSS set.
# Nothing starts until the card is free, and each step writes one line to queue.log.
$ErrorActionPreference = 'Stop'
$krea = 'C:\image-bench\results\bakeoff\krea_train_20261203'
$moss = 'C:\image-bench\results\bakeoff\moss_train_20261207'
$queue = Join-Path $krea 'queue.log'
$log = Join-Path $moss 'chain.log'
$python = 'C:\image-bench\ai-toolkit\.venv\Scripts\python.exe'
$trainer = 'C:\image-bench\results\bakeoff\retrain_review_20261202\overnight\train_local_zimage.py'
$smokeLog = Join-Path $moss 'smoke-C.log'

function Say($m) { "$(Get-Date -Format s) $m" | Tee-Object -FilePath $log -Append | Out-Null }
function Note($m) { "$(Get-Date -Format s) $m" | Add-Content -LiteralPath $queue -Encoding utf8 }

Say 'moss chain start; waiting for the smoke test and the card'

do {
    Start-Sleep -Seconds 30
    $busy = @(Get-CimInstance Win32_Process | Where-Object {
        $_.CommandLine -like '*train_local_zimage*' -and $_.ProcessId -ne $PID
    }).Count
} while ($busy -gt 0)

# 1. Finish B on Krea from his last checkpoint.
Say 'training B on Krea from its last checkpoint'
Note 'B v5 resume start'
cd C:\image-bench\ai-toolkit
$env:WANDB_DISABLED = 'true'
$env:PYTHONUTF8 = '1'
$env:PYTHONIOENCODING = 'utf-8'
$env:PYTHONUNBUFFERED = '1'
$env:HF_HUB_OFFLINE = '1'
$env:TRANSFORMERS_OFFLINE = '1'
cmd.exe /d /c "`"$python`" -u `"$trainer`" `"$(Join-Path $krea 'B\config-v5.yaml')`" >> `"$(Join-Path $krea 'train-B-v5.log')`" 2>&1"
Note "B v5 resume exit $LASTEXITCODE"
Say "B Krea exit $LASTEXITCODE"
$bFinal = Join-Path $krea 'checkpoints\krea2raw_B_20261207_v5\krea2raw_B_20261207_v5.safetensors'
if (-not (Test-Path $bFinal)) { Say 'stopping: B final is missing'; exit 1 }

# 2. The smoke test decides whether the MOSS runs start.
$smoke = Get-Content $smokeLog -Raw -ErrorAction SilentlyContinue
if ($smoke -match 'OutOfMemory' -or $smoke -match 'Traceback \(most recent call last\)') {
    Say 'stopping: the MOSS smoke test failed; read smoke-C.log'
    exit 1
}
Say 'MOSS smoke passed on the card; training A, then B, then C'

# 3. The three MOSS LoRAs on the SNOFS checkpoint.
Remove-Item Env:HF_HUB_OFFLINE -ErrorAction SilentlyContinue
Remove-Item Env:TRANSFORMERS_OFFLINE -ErrorAction SilentlyContinue
foreach ($c in 'A', 'B', 'C') {
    $config = Join-Path $moss "$c\moss_snofs_${c}_20261207.yaml"
    $runLog = Join-Path $moss "train-$c.log"
    Say "training $c on MOSS"
    Note "MOSS $c start"
    cmd.exe /d /c "`"$python`" -u `"$trainer`" `"$config`" >> `"$runLog`" 2>&1"
    Note "MOSS $c exit $LASTEXITCODE"
    Say "MOSS $c exit $LASTEXITCODE"
}
Say 'moss chain done'
