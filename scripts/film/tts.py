"""Generates the voice-over clips with Kokoro (local, no API key). Usage: python tts.py <narration.json> <outdir> <models_dir>"""
import json, sys
from pathlib import Path
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

spec = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
out = Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
models = Path(sys.argv[3])
k = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin"))
durations = {}
for line in spec["lines"]:
    audio, sr = k.create(line["text"], voice=spec["voice"], speed=spec["speed"], lang="en-us")
    audio = np.asarray(audio, dtype=np.float32)
    # trim leading/trailing silence, keep 60 ms of air
    nz = np.where(np.abs(audio) > 0.01)[0]
    if len(nz):
        a, b = max(0, nz[0] - int(0.06 * sr)), min(len(audio), nz[-1] + int(0.06 * sr))
        audio = audio[a:b]
    peak = float(np.max(np.abs(audio))) or 1.0
    audio = audio / peak * 0.89
    sf.write(out / f"{line['id']}.wav", audio, sr)
    durations[line["id"]] = round(len(audio) / sr, 3)
    print(line["id"], durations[line["id"]], "s")
(out / "durations.json").write_text(json.dumps({"sample_rate": sr, "durations": durations}, indent=2))
print("total", round(sum(durations.values()), 1), "s")
