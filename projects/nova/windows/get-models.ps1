# Downloads the two speech models (about 120 MB) next to your Nova settings. Run it once.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$folder = Join-Path $env:LOCALAPPDATA 'Nova\models'
$base = 'https://github.com/k2-fsa/sherpa-onnx/releases/download'
New-Item -ItemType Directory -Force $folder | Out-Null
foreach ($model in 'kws-models/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01', 'asr-models/sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8') {
    $name = Split-Path $model -Leaf
    if (Test-Path (Join-Path $folder "$name\tokens.txt")) { Write-Host "$name is already here"; continue }
    Write-Host "Downloading $name"
    $file = Join-Path $env:TEMP "$name.tar.bz2"
    Invoke-WebRequest "$base/$model.tar.bz2" -OutFile $file
    tar -xf $file -C $folder
    if ($LASTEXITCODE -ne 0) { throw "Could not unpack $name" }
    Remove-Item $file
}
Write-Host 'Done. Open Nova and say "Hey Nova".'
