#!/bin/sh
# Downloads the speech models for Nova.SpeechCheck on Linux or Mac. Usage: ./get-models.sh <folder>
set -eu
mkdir -p "$1"
base=https://github.com/k2-fsa/sherpa-onnx/releases/download
for model in kws-models/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01 asr-models/sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8; do
  [ -f "$1/$(basename "$model")/tokens.txt" ] || curl -fL "$base/$model.tar.bz2" | tar -xj -C "$1"
done
