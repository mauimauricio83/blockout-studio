# Blockout Studio

A 3D motion blockout maker for directing video models such as Seedance and Wan. Build a simple grey scene, keyframe the camera, people, objects, lens and lights, then export a 720p MP4 to use as a motion reference.

![Blockout Studio with a rooftop chase open: the camera view in the middle, camera and lens settings on the left, top and side views on the right, and the keyframes on the timeline below](screenshots/editor.png)

*A camera move being edited: every zip of the camera is a pair of keyframes on the timeline, and its path shows in the top and side views.*

| Motion capture | The result |
| --- | --- |
| [![The capture window with two runners selected in the picture, and the choice between everything, people and environment](screenshots/capture.png)](screenshots/capture.png) | [![A captured bridge: two blocky runners, one blue and one orange, in front of a railing, with the original clip in the reference panel](screenshots/scenery.png)](screenshots/scenery.png) |
| One window reads people, camera and environment from a reference clip. Click a person to select or deselect them. | The same kind of clip turned into a blockout: people, camera and railing, read in one pass from the video in the panel on the left. |

## Download

| Computer | Installer | Size |
| --- | --- | --- |
| **Windows** (64-bit) | [**Blockout Studio.exe**](https://github.com/mauimauricio83/blockout-studio/raw/main/dist/Blockout%20Studio.exe) | 141 MB |
| **Mac with Apple silicon** (M1 and later) | [**Blockout-Studio-mac-arm64.dmg**](https://github.com/mauimauricio83/blockout-studio/releases/latest/download/Blockout-Studio-mac-arm64.dmg) | 148 MB |
| **Mac with Intel** | [**Blockout-Studio-mac-x64.dmg**](https://github.com/mauimauricio83/blockout-studio/releases/latest/download/Blockout-Studio-mac-x64.dmg) | 155 MB |

It works offline. The apps are not code-signed, so the first launch needs one extra step:

- **Windows:** there is nothing to install, just open the file. If Windows shows a warning, choose More info, then Run anyway.
- **Mac:** drag the app to Applications and open it once. Then open System Settings, Privacy & Security, and choose Open Anyway.

There is also a [single web page](dist/Blockout%20Studio.html) for Chrome and Edge, without motion capture: download it with the button at the top right of its page, then open it.

**New here? Read the [manual](MANUAL.md).** It starts with a first shot in ten minutes.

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

A 15-second scene with hard cuts between six cameras: a knock knock joke in mid shots, a silence, then a kicked table and two fighting stances in slow motion. Each cut is a camera layer with its own start and end, and Happy Wan kept all five cuts on the same frames. [Get the full video, with sound](samples/cafe-knock-knock-side-by-side.mp4?raw=true), open the [project file](samples/cafe-knock-knock.blockout.json) in Blockout Studio, or read the [prompt](samples/cafe-knock-knock-prompt.txt).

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

## Use it from Claude

[`plugin/`](plugin) connects Blockout Studio to Claude Code on Windows. Claude can build a scene from a description, look at frames of it, capture motion from a clip and export the video, then take it on to Seedance, Wan or another model through the Higgsfield connector. You approve the blockout, the characters and the environment or starting frame along the way, or bring your own pictures. It asks before each paid render.

```
claude plugin marketplace add mauimauricio83/blockout-studio --sparse .claude-plugin plugin
claude plugin install blockout-studio@blockout-studio
```

It needs [Node.js](https://nodejs.org) 22 or later, and Blockout Studio opened once on the same computer.

## What it does

- Several projects open at once, each in its own tab with its own undo history. A blue dot marks changes that are not saved to a file, and layers can be copied from one project to another
- Timeline with keyframes and easing, shot view, properties, and top and side 3D views
- Posable people with 16 poses, and automatic walking and running that follows measured human movement: steps change with speed, planted feet stay put, and there are six walking styles. Simple block people can stand and sit
- Shape library with 42 everyday objects at real size: furniture, vehicles, buildings, props and animals
- Several cameras in one shot, with a row that shows the cuts and lets you drag them
- Scene speed: one curve that slows or speeds up people, objects and camera together
- Dialogue lines on the timeline. They go into the prompt, with a warning when a line does not fit its time or crosses a cut
- Curves and timing window with ten curves such as bounce, elastic and back, plus tools to reverse, space, stretch and stagger keyframes
- Comparison with a finished render: finds its cuts, flags those that do not match, and saves both side by side
- Cut detection for reference clips: splits a clip with several shots into cameras or separate shots, and captures each part by itself
- Project bin for clips, renders, pictures, sounds and 3D models. Renders can be laid over their cut as takes, with every version kept and selectable
- Start and end frames for each cut: import pictures, or save the blockout's own frames as a layout for them
- Sound workspace: the picture as one strip, with tracks for imported sounds and recordings of your voice. It plays with the shot and goes into the exported video, or stays out of it as a guide. Each sound has volume, balance, fades, tone and echo
- Steps for a new project: from scratch or from one or more clips, with cuts found, the frame and length fitted, and the capture window opened for you
- Asks to save when you close the window with unsaved changes
- Nine picture shapes from 21:9 to 9:16
- Settings for graphics card and processor use, new projects, microphone and storage
- One .zip with the project and all its files, for another computer or as a backup
- Reference clip panel that follows the timeline, with markers and a see-through overlay (never exported)
- Motion capture from the reference clip, in one window: people, the camera move and the environment, together or one at a time. All of it shares one camera and one scale. Click people in the picture to select or deselect them
  - People get editable keyframes for the path across the floor, the direction they face, the lean of the body and the head. Arms and legs use the built-in walk by default, and can be read from the clip too, which can be jittery. Works best with the full body in view. Jumps, fingers and faces are not captured, and the path is an estimate
  - The camera's pan, tilt and travel are copied to the shot camera, smoothed or with the handheld shake. It needs fixed detail in the background and a lens that does not zoom. The size in metres is an estimate
  - The environment becomes rough grey walls, blocks and a distant backdrop. The camera of the clip has to travel for this. Plain walls, glass, water and moving things are often missed
- Several shots per project, continued from the last frame or duplicated
- One video, or a separate clip for each camera in a folder of its own, with heads, tails and a shortest length for models that need one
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

## Credits

- Walking is based on data from Fukuchi, Fukuchi and Duarte, [A public dataset of overground and treadmill walking kinematics and kinetics in healthy individuals](https://doi.org/10.7717/peerj.4640), PeerJ, 2018 (CC BY 4.0). Running is based on data from the same authors, [A public dataset of running biomechanics and the effects of running speed on lower extremity kinematics and kinetics](https://doi.org/10.7717/peerj.3298), PeerJ, 2017 (CC BY 4.0). The averages were simplified and adapted to a blocky figure
- The ten extra curves follow Robert Penner's easing equations
- [Three.js](https://threejs.org), [Mediabunny](https://mediabunny.dev), [Electron](https://www.electronjs.org) and [MediaPipe](https://github.com/google-ai-edge/mediapipe)
