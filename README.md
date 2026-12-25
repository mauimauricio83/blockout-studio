# Blockout Studio

A 3D motion blockout maker for directing video models such as Seedance and Wan. Build a simple grey scene, keyframe the camera, people, objects, lens and lights, then export a 720p MP4 to use as a motion reference.

## Samples

Each shows a 5-second blockout on the left and the 720p render that Happy Wan made from it on the right. The previews have no sound.

### Detective

[![Grey blockout on the left, the finished cyberpunk detective scene on the right](samples/detective-side-by-side.gif)](samples/detective-side-by-side.mp4?raw=true)

[Get the full video](samples/detective-side-by-side.mp4?raw=true)

### Ninja rooftop chase

[![Grey blockout on the left, two ninjas chasing across rooftops at dusk on the right](samples/ninja-chase-side-by-side.gif)](samples/ninja-chase-side-by-side.mp4?raw=true)

One continuous shot with six fast camera moves. [Get the full video](samples/ninja-chase-side-by-side.mp4?raw=true), or open the [project file](samples/ninja-chase.blockout.json) in Blockout Studio.

## Run it

Download [`dist/Blockout Studio.exe`](dist/Blockout%20Studio.exe) and open it. It is one self-contained file for 64-bit Windows: there is nothing to install, and it works offline. It is not code-signed, so Windows may show a warning the first time.

`dist/Blockout Studio.html` is the same app as a single page for Chrome or Edge. Motion capture there also needs `mocap.js` in the same folder, which the build below makes (it is too large to keep here).

## What it does

- Timeline with keyframes and easing, program monitor, effect controls, and top and side 3D views
- Posable people with 16 poses and automatic walking and running
- Reference clip panel that follows the timeline, with markers and a see-through overlay (never exported)
- Motion capture from the reference clip: reads one person at a time (click the one you want if there are several) and writes editable keyframes for the path across the floor, the direction they face, the lean of the body and the head. Arms and legs use the built-in walk by default; tick "Track arms and legs too" to read them from the clip, which can be jittery. Works best with the full body in view. Jumps, fingers and faces are not captured, and the path is an estimate
- Camera tracking from the reference clip: follows fixed points in the background, works out the lens, and copies the camera's pan, tilt and travel to the shot camera, smoothed or with its handheld shake. Use it with a person or on its own. It needs some fixed detail in the background, a single shot without cuts, and a lens that does not zoom. Its size in metres is an estimate
- Several shots per project, continued from the last frame or duplicated
- Exports: blockout, clean (no labels or grid) and depth video, first and last frame, and a text prompt
- Presets and warnings for Seedance 2.0, Wan VACE and Wan 5B. Their limits come from third-party sources, so check them against the service you use
- GLB model import (Draco compression is not supported)

Every save asks where to put the file.

## Build it

Needs Node.js. The .exe also needs Windows.

```
npm install
npm run build
npm run build:exe
```

Motion capture needs one download that is not in this repository: save [pose_landmarker_heavy.task](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task) (30 MB, by Google) as `vendor/mediapipe/pose_landmarker_heavy.task`. The tracker is [MediaPipe](https://github.com/google-ai-edge/mediapipe), Apache 2.0.

`build:exe` needs two more downloads that are not in this repository, placed in `vendor/`:

- `electron.zip`: Electron 33.4.11, `electron-v33.4.11-win32-x64.zip` from the [Electron releases](https://github.com/electron/electron/releases/tag/v33.4.11). The build checks its SHA-256
- `rcedit-x64.exe` from the [rcedit releases](https://github.com/electron/rcedit/releases)

`node serve.mjs` serves the built page on port 5199.
