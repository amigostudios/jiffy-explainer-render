# JiffyLearning explainer render

The code that renders the JiffyLearning explainer **"Why is there traffic for no reason?"**
Finished video: https://youtu.be/uTPDxqwzWAw

![A frame from the render](docs/frame.jpg)

Nothing here is keyframed in an editor. Every frame is drawn by JavaScript on an HTML5 Canvas, and the picture is a pure function of time: `Jiffy.draw(t)` paints the frame for second `t`, with no timers. That makes the render frame-accurate however slow a frame is to draw.

## What it renders

A 55 second explainer in two formats from the same code: 9:16 (1080x1920) and 16:9 (1920x1080), 30 fps.

- `code/film.js` is the engine: the opening search field with typed text, the wormhole transition, captions, the lesson header, the call to action, motion blur and grain.
- `code/scenes/traffic.js` is the topic scene: a ring road of cars, the brake wave, the speed readout and labels.
- `code/kit.js` is the shared drawing kit: palette, easing curves, text wrapping, the logo mark.

## What drives the output

- `code/script.json` holds the words, the cue times and the total length. Change a cue and the picture moves with it.
- `code/beats.json` and `code/pace.py` set the pacing. `pace.py` turns phrases and pauses into cue times at a measured speech rate and writes them back into `script.json`.
- `code/sim.py` is a car-following traffic simulation with driver reaction delay. It writes `code/sim.json`, and the scene draws the cars from that data, so the jam on screen is simulated, not animated by hand.
- `?fmt=tall|wide` picks the layout.

## How it becomes a video file

`code/capture.mjs` opens `code/stage.html` in headless Chrome, calls `Jiffy.draw(frame / 30)` for each frame, screenshots the canvas as PNG and pipes the PNGs into FFmpeg (H.264, CRF 12, yuv420p, BT.709 tagged, faststart). `code/render.sh` renders five time segments in parallel and joins them with FFmpeg's concat demuxer.

```bash
npm install
node code/capture.mjs wide out.mp4 20 22      # two seconds of the 16:9 film
./code/render.sh wide v1                       # the whole film, in parallel segments
```

Needs Node 18+, FFmpeg on the path and Google Chrome (macOS path in `capture.mjs`).

## Process example: After Effects expression rig

`process/after-effects-message-rig.mp4` is a 30 second screen recording of a separate job: a message-bubble rig for on-screen phone graphics in a TV series, built in After Effects with expressions. The input field and the sent bubble resize themselves to any text, one line or several, and the send animation follows.

## Credit

Design, direction and motion by Austin Faure (austinfaure.com). The code was built with an AI coding assistant under my direction and review.

Fonts: Inter and DM Mono, both under the SIL Open Font License. Everything else © JiffyLearning. Shared for review; not licensed for reuse.
