# Product film pipeline

Makes `demo/kneadly-product-film.mp4` (1080p60, voice-over, original score, SFX, captions) from the real app.
Run against a server on the **test** database: the capture places and completes a real order.

```bash
# 0. test DB + server on :3100 (separate build folder, no emails)
DATABASE_URL=postgresql://kneadly:kneadly@localhost:6543/kneadly_test?schema=public pnpm exec tsx --conditions=react-server prisma/seed/index.ts
DATABASE_URL=… APP_URL=http://localhost:3100 NEXT_DIST_DIR=.next-e2e RESEND_API_KEY= pnpm exec next dev -p 3100

# 1. voice-over (Kokoro, local; needs kokoro-onnx + model files)
python scripts/film/tts.py scripts/film/narration.json demo/film/vo <models_dir>
# 2. capture: deterministic frames at 2x density + cursor/camera/event log
node scripts/film/capture.mjs demo/film http://localhost:3100
# 3. picture: window, camera, cursor, click pulses, captions, dissolves -> demo/film/picture.mp4
python scripts/film/compositor.py demo/film scripts/film/narration.json <ffmpeg>
# 4. sound: original score + SFX + ducked voice -> demo/film/mix.wav
python scripts/film/mix.py demo/film
# 5. mux at -14 LUFS
ffmpeg -i demo/film/picture.mp4 -i demo/film/mix.wav -map 0:v -map 1:a -c:v copy -af loudnorm=I=-14:TP=-1.5:LRA=11 -c:a aac -b:a 192k -shortest demo/kneadly-product-film.mp4
```

Python needs `numpy pillow scipy soundfile kokoro-onnx`; ffmpeg from `imageio-ffmpeg` works.
Method adapted from Screen-Studio-style demo pipelines (deterministic frames, camera in post) listed in
awesome-claude-video-skills; all code here is original.
