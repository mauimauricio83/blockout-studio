# Blockout Studio

A 3D motion blockout maker for directing video models such as Seedance and Wan. Build a simple grey scene, keyframe the camera, people, objects, lens and lights, then export a 720p MP4 to use as a motion reference.

![Blockout Studio with a rooftop chase open: the camera view in the middle, camera and lens settings on the left, top and side views on the right, and the keyframes on the timeline below](screenshots/editor.png)

*A camera move being edited: every zip of the camera is a pair of keyframes on the timeline, and its path shows in the top and side views.*

| Motion and camera capture | Scenery capture |
| --- | --- |
| [![The capture window follows a runner, with a blue skeleton over the body and yellow points on the background](screenshots/capture.png)](screenshots/capture.png) | [![A captured bridge: two blocky runners, one blue and one orange, beside a railing, with the original clip in the reference panel](screenshots/scenery.png)](screenshots/scenery.png) |
| Reading a runner and the camera move from a reference clip. Blue is the body, yellow the fixed points in the background. | The same kind of clip turned into a blockout: people, camera and railing, all read from the video in the panel on the left. |

## Samples

The previews have no sound.

### Blockout to finished shot

Each shows a blockout beside the 720p render that Happy Wan made from it.

#### Detective

[![Grey blockout on the left, the finished cyberpunk detective scene on the right](samples/detective-side-by-side.gif)](samples/detective-side-by-side.mp4?raw=true)

[Get the full video](samples/detective-side-by-side.mp4?raw=true)

#### Ninja rooftop chase

[![Grey blockout on the left, two ninjas chasing across rooftops at dusk on the right](samples/ninja-chase-side-by-side.gif)](samples/ninja-chase-side-by-side.mp4?raw=true)

One continuous shot with six fast camera moves. [Get the full video](samples/ninja-chase-side-by-side.mp4?raw=true), or open the [project file](samples/ninja-chase.blockout.json) in Blockout Studio.

#### Ninja corridor chase

[![A blockout with plain blocks on the left, a blue ninja chased by a yellow ninja through a curved corridor on the right](samples/ninja-corridor-simple-side-by-side.gif)](samples/ninja-corridor-simple-side-by-side.mp4?raw=true)

One continuous 10-second shot: a leap over a pipe, a wall run, two slides and a near miss. The people are simple blocks, so the blockout sets only the path, timing and camera, and the prompt describes how they sprint. [Get the full video](samples/ninja-corridor-simple-side-by-side.mp4?raw=true), or open the [project file](samples/ninja-corridor-simple.blockout.json) in Blockout Studio.

These two reference images set the look of the characters:

| Blue ninja | Yellow ninja |
| --- | --- |
| ![Blue ninja from the front, the back and close up](samples/ninja-corridor-blue.jpg) | ![Yellow ninja from the front, the back and close up](samples/ninja-corridor-yellow.jpg) |

**Alternate: the same chase with posed figures**

[![A blockout with jointed figures on the left, the same ninja chase on the right](samples/ninja-corridor-side-by-side.gif)](samples/ninja-corridor-side-by-side.mp4?raw=true)

Here the blockout also sets the arms and legs. The render copies the poses closely, but the running looks stiffer. [Get the full video](samples/ninja-corridor-side-by-side.mp4?raw=true), or open the [project file](samples/ninja-corridor.blockout.json).

#### Café knock knock

[![A blockout with a pink and a green block at a café table on the left, a frilly 1890s Paris couple leaping up as he kicks the table away on the right](samples/cafe-knock-knock-side-by-side.gif)](samples/cafe-knock-knock-side-by-side.mp4?raw=true)

A 15-second scene with hard cuts between six cameras: a knock knock joke in mid shots, a silence, then a kicked table and two fighting stances in slow motion. Each cut is a camera layer with its own start and end, and Happy Wan kept all five cuts on the same frames. It also added a small jump to a wider framing at the kick, which is not in the blockout. [Get the full video, with sound](samples/cafe-knock-knock-side-by-side.mp4?raw=true), open the [project file](samples/cafe-knock-knock.blockout.json) in Blockout Studio, or read the [prompt](samples/cafe-knock-knock-prompt.txt).

| Woman | Man |
| --- | --- |
| ![The woman, in a rose-covered bonnet and a ruffled blush pink gown, full length and close up](samples/cafe-knock-knock-woman.jpg) | ![The man, in a pistachio green top hat and tailcoat with a lace cravat, full length and close up](samples/cafe-knock-knock-man.jpg) |

#### Cliff push

[![A blockout with a red and a blue block on the left, a villain shoving the hero off a cliff in a storm on the right](samples/cliff-push-side-by-side.gif)](samples/cliff-push-side-by-side.mp4?raw=true)

One continuous 12-second shot: the camera flies in for the villain's line, back out for the shove, then over the edge to look straight down on a slow-motion fall. The people are simple blocks again; the time ramp, the timing and the camera come from the blockout, the acting, storm and sound from the prompt. [Get the full video, with sound](samples/cliff-push-side-by-side.mp4?raw=true), open the [project file](samples/cliff-push.blockout.json) in Blockout Studio, or read the [prompt](samples/cliff-push-prompt.txt).

| Villain | Hero |
| --- | --- |
| ![The villain, grey-haired in a long black leather coat, full length and close up](samples/cliff-push-villain.jpg) | ![The hero, in a worn tan jacket and jeans, full length and close up](samples/cliff-push-hero.jpg) |

#### Couple, captured from a clip

[![The original clip of a couple walking, the grey blockout captured from it, and the same walk in a neon cyberpunk street](samples/couple-cyberpunk-side-by-side.gif)](samples/couple-cyberpunk-side-by-side.mp4?raw=true)

Left to right: the original clip, the blockout captured from it, and the new scene directed with that blockout. [Get the full video](samples/couple-cyberpunk-side-by-side.mp4?raw=true).

### Clip to blockout

Each shows a clip on the left and the blockout that motion capture and camera tracking made from it on the right, with nothing adjusted by hand.

#### Runner, moving camera

[![A runner filmed from a moving camera on the left, the captured blockout on the right](samples/runner-side-by-side.gif)](samples/runner-side-by-side.mp4?raw=true)

Arms and legs off: the built-in run is used. [Get the full video](samples/runner-side-by-side.mp4?raw=true)

[![The same runner on the left, the blockout with captured arms and legs on the right](samples/runner-limbs-side-by-side.gif)](samples/runner-limbs-side-by-side.mp4?raw=true)

Arms and legs captured from the clip. [Get the full video](samples/runner-limbs-side-by-side.mp4?raw=true)

#### Two runners on a bridge

[![Two people running across a bridge on the left, both captured in one blockout on the right](samples/bridge-runners-side-by-side.gif)](samples/bridge-runners-side-by-side.mp4?raw=true)

Two people captured one after the other in the same space, arms and legs off. [Get the full video](samples/bridge-runners-side-by-side.mp4?raw=true)

[![The same two runners on the left, the blockout with captured arms and legs on the right](samples/bridge-runners-limbs-side-by-side.gif)](samples/bridge-runners-limbs-side-by-side.mp4?raw=true)

Arms and legs captured from the clip. [Get the full video](samples/bridge-runners-limbs-side-by-side.mp4?raw=true)

## Run it

Download [`dist/Blockout Studio.exe`](dist/Blockout%20Studio.exe) and open it. It is one self-contained file for 64-bit Windows: there is nothing to install, and it works offline. It is not code-signed, so Windows may show a warning the first time.

On a Mac, download the `.dmg` for your computer from the [latest release](https://github.com/mauimauricio83/blockout-studio/releases/latest): `arm64` for Apple silicon (M1 and later), `x64` for Intel. Open it and drag Blockout Studio to Applications. It is not signed with an Apple developer account, so macOS blocks the first launch: open System Settings, Privacy & Security, and choose Open Anyway.

`dist/Blockout Studio.html` is the same app as a single page for Chrome or Edge. Motion capture there also needs `mocap.js` in the same folder, which the build below makes (it is too large to keep here).

## Use it from Claude

[`plugin/`](plugin) connects Blockout Studio to Claude Code on Windows. Claude can build a scene from a description, look at frames of it, capture motion from a clip and export the video, then take it on to Seedance, Wan or another model through the Higgsfield connector. You approve the blockout, the characters and the environment or starting frame along the way, or bring your own pictures. It asks before each paid render.

```
claude plugin marketplace add mauimauricio83/blockout-studio --sparse .claude-plugin plugin
claude plugin install blockout-studio@blockout-studio
```

It needs [Node.js](https://nodejs.org) 22 or later, and Blockout Studio opened once on the same computer.

## What it does

- Several projects open at once, each in its own tab with its own undo history. A blue dot marks changes that are not saved to a file, and layers can be copied from one project to another
- Timeline with keyframes and easing, program monitor, effect controls, and top and side 3D views
- Posable people with 16 poses and automatic walking and running
- Reference clip panel that follows the timeline, with markers and a see-through overlay (never exported)
- Motion capture from the reference clip: reads one person at a time (click the one you want if there are several) and writes editable keyframes for the path across the floor, the direction they face, the lean of the body and the head. Arms and legs use the built-in walk by default; tick "Track arms and legs too" to read them from the clip, which can be jittery. Running is recognised from the bend of the knees and arms, also in slow motion. Several people from one clip share the same space. Works best with the full body in view. Jumps, fingers and faces are not captured, and the path is an estimate
- Camera tracking from the reference clip: follows fixed points in the background, works out the lens, and copies the camera's pan, tilt and travel to the shot camera, smoothed or with its handheld shake. Use it with a person or on its own. It needs some fixed detail in the background, a single shot without cuts, and a lens that does not zoom. Its size in metres is an estimate
- Scenery from the reference clip, with its own button: turns the background into rough grey walls, blocks and a distant backdrop, in the same space as the people and the camera. The camera of the clip has to travel, because one that stands still or only turns does not show how far away things are. Plain walls, glass, water and moving things are often missed. The pieces are ordinary boxes that you can move, resize or delete
- Several shots per project, continued from the last frame or duplicated
- Exports: blockout, clean (no labels or grid) and depth video, first and last frame, and a text prompt
- Presets and warnings for Seedance 2.0, Wan VACE and Wan 5B. Their limits come from third-party sources, so check them against the service you use
- GLB model import (Draco compression is not supported)

Every save asks where to put the file.

## Build it

Needs Node.js. The .exe has to be built on Windows and the .dmg on a Mac.

```
npm install
npm run build
npm run build:exe
npm run build:mac
```

Motion capture needs one download that is not in this repository: save [pose_landmarker_heavy.task](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task) (30 MB, by Google) as `vendor/mediapipe/pose_landmarker_heavy.task`. The tracker is [MediaPipe](https://github.com/google-ai-edge/mediapipe), Apache 2.0.

`build:exe` needs two more downloads that are not in this repository, placed in `vendor/`:

- `electron.zip`: Electron 33.4.11, `electron-v33.4.11-win32-x64.zip` from the [Electron releases](https://github.com/electron/electron/releases/tag/v33.4.11). The build checks its SHA-256
- `rcedit-x64.exe` from the [rcedit releases](https://github.com/electron/rcedit/releases)

`build:mac` downloads what it needs and makes a `.dmg` for the Mac it runs on; `node build-mac.mjs x64` or `arm64` chooses. [The workflow](.github/workflows/mac.yml) does the same on GitHub's Macs, starts each app there to check it, and adds both to the release when a version tag such as `v1.6.0` is pushed.

`node serve.mjs` serves the built page on port 5199.
