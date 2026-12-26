# Blockout Studio manual

For version 1.9. [Back to the project page](README.md)

A blockout is a simple grey scene that shows a video model what happens where: who moves, how fast, and what the camera does. You build it here, export it as a 720p video, and give that video to a model such as Seedance, Wan or Happy Wan together with a prompt. The prompt and your reference images decide how the result looks.

**Contents**

1. [Install and open](#1-install-and-open)
2. [Your first shot in ten minutes](#2-your-first-shot-in-ten-minutes)
3. [The window](#3-the-window)
4. [Adding things to the scene](#4-adding-things-to-the-scene)
5. [Moving and selecting](#5-moving-and-selecting)
6. [Keyframes and easing](#6-keyframes-and-easing)
7. [Curves and timing](#7-curves-and-timing)
8. [People](#8-people)
9. [Cameras and cuts](#9-cameras-and-cuts)
10. [Light and surroundings](#10-light-and-surroundings)
11. [Slow motion: scene speed](#11-slow-motion-scene-speed)
12. [Dialogue](#12-dialogue)
13. [Reference clips and motion capture](#13-reference-clips-and-motion-capture)
14. [The bin, takes and frames](#14-the-bin-takes-and-frames)
15. [Sound](#15-sound)
16. [Shots and projects](#16-shots-and-projects)
17. [The prompt](#17-the-prompt)
18. [Export](#18-export)
19. [Compare with a finished render](#19-compare-with-a-finished-render)
20. [Getting good results from video models](#20-getting-good-results-from-video-models)
21. [Use it from Claude](#21-use-it-from-claude)
22. [Keyboard shortcuts](#22-keyboard-shortcuts)
23. [Settings](#23-settings)
24. [Problems and answers](#24-problems-and-answers)

## 1. Install and open

| Computer | Download | Then |
| --- | --- | --- |
| Windows, 64-bit | [Blockout Studio.exe](https://github.com/mauimauricio83/blockout-studio/raw/main/dist/Blockout%20Studio.exe) | Open it. Nothing is installed. The file is not code-signed, so Windows may show a warning the first time: choose More info, then Run anyway. |
| Mac, Apple silicon (M1 and later) | [Blockout-Studio-mac-arm64.dmg](https://github.com/mauimauricio83/blockout-studio/releases/latest/download/Blockout-Studio-mac-arm64.dmg) | Open it and drag the app to Applications. The first launch is blocked, because the app is not signed with an Apple account: open System Settings, Privacy & Security, and choose Open Anyway. |
| Mac, Intel | [Blockout-Studio-mac-x64.dmg](https://github.com/mauimauricio83/blockout-studio/releases/latest/download/Blockout-Studio-mac-x64.dmg) | The same as above. |

The app works offline. There is also a [single web page](dist/Blockout%20Studio.html) for Chrome and Edge: download it and open it. Motion capture does not work there unless you build the project yourself.

Every save and export asks where to put the file. The app also remembers your open projects between launches, but save them to a file to keep them safe or to move them to another computer.

## 2. Your first shot in ten minutes

The app opens with a small demo shot. To start your own, click the **+** next to the project tabs. A few steps ask what you want to make:

![The first step for a new project: from scratch or from a reference clip](screenshots/manual/new-project.png)

- **From scratch** gives an empty set with a camera and a light. Choose the name, the video model, the frame, the length and the sound.
- **From a reference clip** takes one or more videos. Say whether the clip is one shot or has cuts, and what to read from it. The app then finds the cuts, sets the frame and length to fit the clip, and opens the capture window. With several files, each becomes a shot of its own.

**Skip, use my settings** makes an empty project at once. You can turn these steps off there or in [Settings](#23-settings).

The rest of this section builds a shot from scratch.

1. **Set the length.** Click the text at the top right that shows the size, frame rate and length. Choose your video model and set the seconds.
2. **Add a person.** Click Person. In the panel on the left, give them a label such as HERO.
3. **Make them walk.** Move the playhead to the start. Click the stopwatch next to Position: that makes the first keyframe. Move the playhead to 3 seconds and drag the person to a new place in the Top view. The second keyframe is made for you, and the person walks there.
4. **Turn them.** Tick "Face direction of travel".
5. **Add something to walk past.** Click Shapes and pick a car or a tree.
6. **Move the camera.** Select Camera 1. Set Aim to your person. Then click the stopwatch next to Position, move the playhead, and drag the camera in the Top view. Or use a motion preset such as Push in.
7. **Watch it.** Press Space.
8. **Export.** Click Export. Tick Blockout video and Prompt.

Give the video to the model as a motion or video reference, and add your description of the look to the prompt.

## 3. The window

![The app with a scene of six cameras. The Cuts row and the Dialogue row are at the top of the timeline](screenshots/manual/cuts.png)

- **Top bar:** File menu, undo and redo, the Select and Camera tools, buttons to add things, the reference panel, Auto-key, shot settings, Settings, Help, Prompt and Export.
- **Project tabs:** one for each open project. A blue dot means unsaved changes.
- **Properties and Bin** (left): every setting of the selected layer, and all files of the project.
- **Shot view** (middle): what the live camera sees, which is what you export. Blockout, Clean and Depth switch between the three looks.
- **3D views** (right): Top, side, front, back or free perspective. The button next to the menu fits the scene.
- **Shot tabs and timeline** (bottom): layers, bars and keyframes. The rows pinned under the ruler show the cuts, takes, frames, dialogue, the reference clip and markers when there are any. **Scene** and **Sound** switch between the layers and the sound tracks.

Under the shot view are the time, the frame number, the playback buttons, loop, thirds and safe area lines (never exported), and the button to save stills.

Distances are in metres and times in seconds. In the timeline, times are written as minutes:seconds:frames.

## 4. Adding things to the scene

| Button | What it adds |
| --- | --- |
| Person | A figure with a cube head. The small block on the head is the nose, so you can see which way they face. |
| Box | A plain box. |
| Shapes… | The shape library. |
| Text | Letters standing in the scene. |
| Camera | A new camera that takes over at the playhead. |
| Light | A sun, a spot light or a point light. |
| Helper | An invisible handle. Attach other layers to it to move them together. |
| 3D model… | A `.glb` file. Draco-compressed files are not supported. |

![The shape library with a search box and pictures of the objects](screenshots/manual/library.png)

**Shape library.** It has 42 everyday objects besides the basic shapes: furniture, doors and buildings, vehicles and street furniture, trees, props and animals. Type to search. Related words work too: "weapon" finds the sword and the guns. Objects arrive at their real size, face the camera and stand on the floor. You can change size, color and label like for any other shape. "Real size" sets the size back. The parts of an object do not move separately.

**Labels.** A label is printed on the object or floats above it. Labels tell the video model, and you, what a grey box stands for. Use the same names in the prompt.

**Pivot.** "Base" makes a shape stand on the floor. "Center" makes it turn around its middle, which is better for things that tumble.

**Parenting.** Choose a parent in the timeline or in the panel, and the layer follows it. A hat follows a head that way, and a passenger follows a car.

## 5. Moving and selecting

- **Drag an object** to move it. In perspective and in the shot view it slides over the floor. Hold Shift to lift it.
- **Drag an arrow** to move along one axis. Hold Ctrl to snap to 0.25 m.
- **Yellow dot in the Top view:** turns the object. Hold Shift to snap to 15°.
- **Pink diamond:** the point that a camera or light is aimed at.
- **Camera tool in the shot view:** drag to orbit, right-drag to move closer or further, Shift-drag to move sideways. The wheel moves the camera, Alt with the wheel zooms the lens.
- **3D views:** the wheel zooms. Drag empty space to pan, or to orbit in Perspective.
- **Any number:** drag to change it, click to type. Shift is faster, Ctrl is finer.

In the timeline, the eye hides a layer, the dot shows only that layer, and the lock protects it. Drag a layer up or down to change its order. Drag the ends of a bar to choose when the layer is there. Drag the bar itself to move it with its keyframes. Ctrl-click selects several layers, Shift-click a range.

**Several layers at once.** Select two or more layers and Properties shows the settings they all have. A change goes to all of them, as one undo step.

- **Drag a number** to shift every layer by the same amount. Their differences stay.
- **Type a number** to give all of them the same value.
- **Mixed** means that the layers have different values.
- Stopwatches, keyframes, poses and motion presets work on all of them too.
- Locked layers are left alone. The rows in the timeline still change one layer only.

On a Mac, use Cmd where this manual says Ctrl, and Option where it says Alt.

## 6. Keyframes and easing

A keyframe says "at this time, this property has this value". Between two keyframes the app fills in the movement.

- Click the **stopwatch** next to a property to start animating it. From then on, each change at another time adds a keyframe. Click the stopwatch again to remove all its keyframes.
- With **Auto-key** on, any change adds a keyframe, also for properties that were not animated yet.
- The **diamond** between the two small arrows adds or removes a keyframe at the playhead. The arrows jump between keyframes.
- **Drag** keyframes to retime them. They snap to markers. Hold Shift to snap to the playhead. Draw a box over empty space to select several.
- **Copy and paste** with Ctrl+C and Ctrl+V. They land at the playhead, on the layer you selected.

| Easing | What it does | Use it for |
| --- | --- | --- |
| Linear | Constant speed, with a corner at the keyframe | Machines, steady camera moves |
| Ease | Slows down and stops at the keyframe | The start and end of a move |
| Ease in | Arrives gently | Landing on a pose |
| Ease out | Leaves gently | Starting to move |
| Smooth | Flows through without stopping | Points in the middle of a path |
| Hold | Stays until the next keyframe, then jumps | Sudden changes |

A usual camera move is Ease at both ends and Smooth in between.

## 7. Curves and timing

![The Curves and timing window with ten curves and the timing tools](screenshots/manual/assistant.png)

Click **Curves and timing…** above the timeline, or right-click a keyframe and choose More curves. The window stays open while you work, and you can drag it by its title.

It works on the keyframes you selected. With nothing selected, it works on all keyframes of the selected layer.

**Curves.** Sine, Quad, Cubic, Quart, Quint and Expo go from gentle to very sharp. Circ is round and abrupt. Back goes a little too far and returns. Bounce lands like a ball. Elastic swings like a spring.

- **Direction:** In starts slowly, Out ends slowly, In and out does both.
- **Apply to:** Every gap uses the curve between all keyframes. Start and end eases into the first gap and out of the last one, and leaves the middle alone. Start only changes just the first gap.
- **Strength:** below 100% is milder. Above 100% makes Back and Elastic go further.

A curve belongs to the gap after a keyframe, and such keyframes have a star shape in the timeline. A curve changes the timing only: a curved path keeps its shape. Choosing one of the six normal easings removes the curve.

**Timing tools**

| Tool | What it does |
| --- | --- |
| Remove curves | Goes back to the normal easing |
| Reverse | Plays the selected movement backwards |
| Space evenly | Puts the same time between all selected keyframes |
| Stretch to | Makes the movement longer or shorter, from its first keyframe |
| Stagger layers by | Starts each selected layer a few frames after the one above it |

## 8. People

**Body.** There are two kinds:

- **Simple block:** a block with a head. The video model takes only the path, timing, height and lean from it, and your prompt describes how the body moves. This gives the most natural results for running, jumping, fighting and other action.
- **Posable:** has arms and legs. Use it when an exact pose or gesture matters.

**Walking and running.** A posable person walks as soon as its position changes, and runs when it is fast. The change comes at about 2 to 2.5 metres per second. A normal walk is about 1.4 m/s, a jog 3 m/s, a sprint 5 m/s or more. Steps get longer and quicker with speed, planted feet stay in place, and in a run both feet leave the ground. The movement is based on measurements of real people on treadmills ([credits](README.md#credits)).

![Rows of figures: walking and running from 0.8 to 5 metres per second, then the tired, sneaking, marching and limping styles](screenshots/manual/walks.png)

- **Walking style:** Natural, Confident, Tired, Sneaking, Marching or Limping.
- **Walk or run while moving:** turn it off for people who slide, ride or fly.
- **Always run, even when slow:** a run at any speed. Use it for a slow jog.
- **Face direction of travel:** turns the person along the path.

If a sudden direction change looks wrong, use Smooth keyframes to round the path.

**Poses.** Sixteen ready poses set the arms, legs and torso at the playhead. Tick "Move into the pose over the preset length" to blend into it. Every joint can also be changed and keyframed by hand.

**Sitting.** The Sit slider works for both kinds of body: 0% stands, 100% sits. Keyframe it to make someone sit down or get up. A seated adult fits the chair in the library when both have the same position. A simple block shows knees only when Sit is used.

**Head.** Head turn and Head tilt are separate from the body. A turned head is enough for a glance.

## 9. Cameras and cuts

**Aim.** A camera can look at a fixed point, follow a layer, or be free. Following a person keeps them in frame while you move only the camera. Free uses Tilt / Pan / Roll, which is best for whip pans.

**Lens.** Focal length is for a full-frame camera. 14 to 24 mm is wide, 35 to 50 mm is normal, 85 mm and up is a close lens. Handheld shake adds a natural shake, and Shake speed sets how fast it is.

**Motion presets.** Push in, Pull out, Truck, Pedestal, Crane up, Orbit, Pan, Tilt, Dutch roll, Whip pan, Zoom, Dolly zoom and Handheld start at the playhead. Length and Strength above the buttons control them. They make ordinary keyframes that you can change.

**Cuts.** A shot can have several cameras. The highest visible camera in the timeline that covers the playhead is the live one.

1. Move the playhead to where the cut should be.
2. Click **Cut here**. A new camera takes over from that moment until the next cut.
3. Frame it.

The **Cuts** row shows which camera is live. It appears when there are two or more cameras.

- Drag the white line between two cameras to move the cut.
- Click a camera in the row to select it and jump to it.
- Right-click for more.
- A grey block that says "No camera" means that nothing is live there. Make a camera longer to fill it.

## 10. Light and surroundings

Lights have a color and an intensity. A sun shines from its direction everywhere, a spot has a cone, and a point shines all around. They matter most for the depth of the blockout and for light that changes during the shot.

The last layer, **Environment**, holds the rest: general light, background, floor and grid, and four ready looks from White studio to Dark stage. Set type chooses between an endless floor, a floor with a back wall, a room and an empty void. A visible grid helps the video model read the camera move.

## 11. Slow motion: scene speed

![Scene speed keyframes on the Environment layer: the scene slows to 25 percent and returns](screenshots/manual/speed.png)

Select **Environment** and look for **Scene speed** under Time. It slows or speeds up everything at once: people, objects and cameras. You do not have to retime anything.

- 100% is normal, 25% is four times slower, 200% is twice as fast. The range is 5% to 400%.
- Keyframe it for a time ramp: 100% before the moment, 25% during it, 100% after it.
- Or use a motion preset: Slow motion, Bullet time, Speed up and Back to normal.

Keyframes keep their place on the timeline. The finished video gets longer or shorter instead, and the app shows both lengths, for example "5 s → 9.3 s". Playback, export, the prompt, dialogue and the limits of the video model all use the finished length. A reference clip follows the same speed.

To slow only one person, retime the keyframes of that person.

## 12. Dialogue

Click **Add line** above the timeline. Choose who speaks, type the line, and describe the delivery if it matters, such as "whispering" or "firm and declarative". Leave the length alone and it is worked out from the words.

Lines appear in the **Dialogue** row. Drag a line to move it, drag its ends to change its length, and double-click to edit it.

A line turns red when:

- there is too little time to say it at a normal pace
- a cut falls in the middle of it
- it overlaps another line
- it runs past the end of the shot

These are warnings only. The estimate uses about 2.7 words a second with short pauses, so a fast talker can need less and a dramatic pause more.

The lines go into the prompt with their times. To put a voice into the video itself, record or import it: see [Sound](#15-sound).

## 13. Reference clips and motion capture

Click **Reference** and choose a video. It plays beside the shot and follows the timeline. You can set where it starts and its speed, loop it, and lay it over the shot view to compare. It is never part of an export. To change to another clip, use the menu above it: each clip keeps its own timing.

**Capture motion…** opens one window that reads people, the camera and the surroundings together.

![The capture window: two runners are selected in the picture, with the choice between everything, people and environment on the right](screenshots/capture.png)

1. Choose **Everything**, **People** or **Environment**.
2. Everyone who is found has a numbered box. Click a person in the picture to select or deselect them. If someone is missing, drag **Look at** to a moment where they are clearly visible.
3. For each person, choose which figure gets the movement: a new one, or one that is already in the scene.
4. Click **Capture**. One undo takes all of it back.

The three choices share one camera and one scale, whoever is selected. You can capture the people now and the environment later, and both land in the same place. A second capture of the same clip is quick, because the clip is not read again as long as the app stays open.

- **People** become figures with normal keyframes. It works best with the full body in view and a background with fixed detail. Arms and legs are off at first, because captured limbs can be jittery. The built-in walk is used instead.
- **Environment** becomes rough grey walls, blocks and a backdrop. The camera of the clip has to travel, because a camera that stands still or only turns gives no information about distance. Plain walls, glass and water are often missed. The pieces are ordinary boxes: move, resize or delete them.
- **More settings** has the arms and legs, the camera move (smoothed, with its shake, or left out), the lens, the number of keyframes and how much of the environment to build.
- The lens of the clip should not zoom.

### Clips with cuts

When you open a clip, the app looks for cuts in it. They appear as white lines on the clip in the timeline, and as a button such as **3 cuts…** below the clip.

![The parts of a clip with two cuts](screenshots/manual/clip-cuts.png)

Click that button to see the parts. Join two parts if something was taken for a cut. Then choose what to make:

- **One shot, with a camera for each part.** The shot becomes as long as the clip and keeps its edit.
- **A separate shot for each part.** Every part gets its own shot tab, with the clip already in the right place.

Fades and other soft transitions are not found. To add a cut yourself, move the playhead there and right-click the clip in the timeline. The same menu removes a cut.

The capture window shows the parts above the picture. Click one to choose the people in it. All parts are read one after the other unless you set **Read** to **Only the part shown here**, and each part gets its own camera.

- If the same person appears in several parts, choose the same figure for them in each. If every part shows someone else, tick **Use new figures in every part** under **More settings**.
- Each part has its own space. The app cannot tell that a wall in one part is the same wall in another, so a person jumps to a new place at the cut. You see this in the 3D views, not in the video.
- A part without a person, or with too little detail, is skipped, and a message says so.

All of this is an estimate, and it can take a few minutes. Check the result against the clip. Only use clips that you may use.

**Markers.** Press M to put a marker at the playhead, also while playing. That is a quick way to mark the beats of a clip. Keyframes, bars, cuts and lines snap to markers.

## 14. The bin, takes and frames

![A finished render as a take over its blockout, with the bin on the left](screenshots/manual/bin.png)

**The bin** is the second tab of the left panel. It keeps every file of the project: reference clips, finished renders, start and end frames, sounds and 3D models. Click **Import…**, or drop files on the window. Double-click a file to use it, right-click it for more, or drag it onto the timeline.

A blue dot means that the file is in use. A file that you take off a cut stays in the bin until you remove it. The original on your computer is never changed.

**Takes.** A take is a finished render of a cut, or of the whole shot. It plays over the blockout at its place in the timeline, so you can check the movement and see the edit grow.

- Right-click a cut in the Cuts row and choose **Import a take…**, or drag a clip onto it. The Takes row appears below.
- Each new take on a cut is a new version. Click the take in the timeline, or use the menu in the Reference panel, to go back to an older one.
- The Reference panel sets how much to skip at the start, the speed, the sound, and the strength of the overlay.
- If you exported a cut as a separate clip with a head, the take skips that head by itself.
- Takes follow their cut when you move it.

**Start and end frames.** Right-click a cut to import a picture for its first or last frame, or to save the blockout's own first or last frame as a layout for one. The camera button under the shot view can save the first and last frame of every cut at once, and pin a picture to any moment. A pinned picture shows when the playhead stops on its frame.

**What is shown.** The Reference panel shows what belongs to the playhead: a pinned frame, otherwise a take, otherwise the reference clip. Untick **Takes** there to see only the reference clip. None of it is ever part of an export.

**Saving.** A normal project file remembers which files it uses, and they stay on this computer. **Save project with its files…** in the File menu makes one .zip with everything, for another computer or as a backup. Open it like any project.

## 15. Sound

![The sound workspace: the picture as one strip, and tracks below it](screenshots/manual/sound.png)

Click **Sound** above the timeline. The layers make way for one strip of pictures, with a white line at each cut, and sound tracks below it. The ruler shows seconds of the finished video, so slow motion does not shift the sound.

- **Import sound…** takes sound files, and videos for their sound. You can also drag them from the bin.
- **Record** counts down, then records your voice while the shot plays. The red dot on a track shows where the recording goes. Wear headphones, so that the other tracks are not recorded again.
- Drag a sound to move it, also to another track. Drag its ends to trim it. It snaps to cuts, other sounds and the playhead.
- Each track has a volume, a mute button (M) and a button to hear only that track (S).
- Right-click a sound to split, duplicate or delete it.

**Properties of a sound.** While Sound is open, the Properties panel shows the selected sound and its track in place of the layer:

- **Level:** volume, left to right, fades, and a button that brings the sound to a normal loudness.
- **Tone:** bass, treble, a cut below and above a pitch, and the echo of a room. **Character** sets them together, for example for a telephone or a voice behind a wall.
- **Timing:** where it starts, how much to skip, its length, and buttons to start it at the playhead or with the cut.
- **Track:** its use, volume and balance.

**Guide or final sound.** Click **G** on a track, or set **Use** in the panel, to make it a guide. You hear a guide while you work, but it is left out of exported videos and sound files. Use it for a rough voice, or for music that only sets the timing. Guide tracks have stripes. The export window says when some are left out.

The other tracks play with the shot and go into the exported video, also into separate clips. In heads and tails that show a still picture there is no sound.

## 16. Shots and projects

A project can have several shots, each with its own length and layers. The + next to the shot tabs adds a blank shot, a copy, or one that continues from the last frame of the open shot. Right-click a tab to rename, move or delete it. Right-click a layer to copy it to the other shots.

Use shots for separate renders. Use cuts, in section 9, for camera changes inside one render.

Several projects can be open at once, each with its own undo history. Copy a layer in one project and paste it in another.

When you close the window with changes that are not saved to a file, the app asks whether to save them first. If you close without saving, the projects are still open the next time you start the app on the same computer.

**Shot settings** (the text at the top right) hold the video model, length, frame rate, and the shape of the picture: 21:9, 2:1, 16:9, 3:2, 4:3, 1:1, 3:4, 2:3 or 9:16, always 720 pixels on the short side. Pick the shape that your video model will render, because not every model offers all of them. Choosing a model shows warnings when the shot does not fit it. The limits come from third-party sources, so check them with the service you use.

## 17. The prompt

![The prompt window with the action, the cuts, the dialogue and the camera](screenshots/manual/prompt.png)

**Prompt** describes the open shot in words: framing, what people do, the lines with their times, slow motion, and the camera. With cuts it writes one paragraph per camera.

It is a draft of the action only. Add:

- who the people are, and what they wear
- the place, light, lens and style
- how the bodies move, if you used simple blocks
- one sentence that says what the blockout is for, such as: "Follow the camera move, timing and positions of the reference video exactly. Do not show grey figures, labels or a grid."

## 18. Export

Click **Export**, or press Ctrl+M.

| Choice | What you get |
| --- | --- |
| Blockout video | Labels and grid included. The usual motion reference |
| Clean video | No labels or grid. Use it if labels show up in your renders |
| Depth video | Near is white, far is black. For depth-controlled workflows such as Wan VACE |
| First and last frame | PNG pictures, for models that take a start or end image |
| Prompt | The text of section 17 |
| Sound as a WAV file | The sound tracks alone, for models that take a voice or music track. Only shown when there is sound |

Videos are H.264 MP4, in the shape set in the shot settings. If the shot has sound tracks, their sound is in the videos unless you untick **Put the sound into the videos**. You can export only part of the shot, or all shots at once. With one file you choose its name, with several you choose a folder. Existing files are not overwritten in a folder.

**Save as** decides how a shot with cuts, or a project with several shots, is saved:

| Save as | What you get |
| --- | --- |
| One video | The shot with its cuts |
| One video for each shot | A file for every shot tab |
| One video with all shots in a row | All shot tabs joined, in their order |
| A separate clip for each camera | A new folder with a numbered clip for every camera |

![The export window with a separate clip for each camera, and heads and tails](screenshots/manual/export-clips.png)

**Heads and tails.** Separate clips can have extra time before and after the part that you use. It gives you room to cut, and it helps with models that do not accept short clips.

- **Head** and **Tail** are added to every clip.
- **Shortest clip** makes short clips longer until they reach that length. It starts with the minimum of the video model in the shot settings. For Wan, the number of frames is also rounded up to one that it accepts.
- **The action carrying on** shows what happens before and after the cut, seen by the same camera. Before the start and after the end of the shot there is nothing more to show, so the picture stands still there.
- **A still picture** holds the first and last frame. Use it when people jump to another place at the cut, as they do in a captured clip with cuts.

The folder also gets **Clip list.txt**, which says which part of each clip to keep after rendering. If you tick Prompt or First and last frame, every clip gets its own.

## 19. Compare with a finished render

![A blockout and its render side by side, with a green mark for each cut that matches](screenshots/manual/compare.png)

Open the project, choose File, **Compare with a render…**, and pick the video that the model made.

- Both play side by side. Drag in the bar to look at any moment, or step by frame.
- The app finds the cuts in the render and checks them against yours: green matches, yellow is early or late, red is missing or was not planned. Click one to jump to it.
- A sudden jump inside a camera also shows up as an unplanned cut, which is worth a look.
- It tells you when the render is longer or shorter than the blockout.
- **Save side by side…** makes one video of both, with the sound of the render.

To watch a render on the timeline instead, or to keep several versions, place it as a take: see [The bin, takes and frames](#14-the-bin-takes-and-frames).

It checks timing only. It cannot tell whether the acting or the look is right. Soft transitions such as fades are not found, and a cut between two very similar pictures can be missed.

## 20. Getting good results from video models

- **Use simple blocks for action**, and describe the running, jumping or fighting in the prompt. A model copies stiff arms and legs if you show them.
- **Say that the blocks are only stand-ins,** and that their stiffness must not be copied.
- **Keep the set simple.** A few boxes for walls and large objects are enough. The more you add, the more grey boxes can leak into the picture.
- **Use real speeds.** A walk at 4 m/s looks wrong in every style.
- **Give each action enough time.** A jump takes about 0.9 s. A line of eight words takes about 3 s.
- **Name things the same way** in the labels and in the prompt.
- **Use reference images** for faces, clothes and places. The blockout says nothing about those.
- **Change one thing at a time** between renders, and compare each with the blockout.

## 21. Use it from Claude

The [plugin](plugin/README.md) lets Claude Code on Windows build scenes from a description, look at them, capture motion, export, and compare renders. With the Higgsfield connector it can also make the finished video. It can also bring finished renders back into the project as takes, switch between versions, and look at a take next to the blockout. It asks for your approval of the blockout, the characters, the look and each paid render.

```
claude plugin marketplace add mauimauricio83/blockout-studio --sparse .claude-plugin plugin
claude plugin install blockout-studio@blockout-studio
```

Example: "Block out a 5-second shot where a detective walks towards a woman under a street lamp while the camera circles them."

## 22. Keyboard shortcuts

On a Mac, use Cmd for Ctrl and Option for Alt.

| Key | Action |
| --- | --- |
| Space | Play or pause |
| ← → | One frame back or forward. With Shift: ten |
| Home / End | First or last frame |
| J / K | Previous or next keyframe |
| V / C | Select tool / Camera tool |
| P A R S T | Show position, aim, rotation, scale, opacity |
| U | Show the animated properties |
| F9 | Ease the selected keyframes |
| [ ] | Move the start or end of the layer to the playhead |
| Alt+[ ] | Trim the layer to the playhead |
| Ctrl+D | Duplicate the layer |
| Ctrl+Shift+D | Split the layer, or the selected sound |
| Ctrl+C / Ctrl+V | Copy or paste keyframes or layers |
| Ctrl+Z / Ctrl+Shift+Z | Undo or redo |
| Ctrl+N / Ctrl+O / Ctrl+S / Ctrl+W | New, open, save, close project |
| Ctrl+M | Export |
| Ctrl+Tab | Next open project (desktop app) |
| M | Add a marker, also while playing |
| F | Fit the 3D views |
| Del | Delete keyframes or layers |

In the timeline, Ctrl with the wheel zooms and Shift with the wheel scrolls.

## 23. Settings

![The settings window](screenshots/manual/settings.png)

Click **Settings** at the top right.

- **Body tracking.** Automatic uses the graphics card, which is several times faster for each frame. It takes a few seconds longer to start, so very short clips gain little. Both find the same movement to within a fraction of a percent.
- **Camera solving.** The number of processor threads that work out the camera move of a clip. The result is always the same.
- **Video encoding.** Automatic uses the video encoder of the graphics card when there is one.
- **New projects.** Whether the steps for a new project appear, and the picture shape, frame rate, length and video model for projects you start from now on.
- **Recording.** The microphone and the countdown.
- **Storage.** How much space imported files may take on this computer.

The 3D views and exported frames are always drawn by the graphics card, of any brand. There is no switch for CUDA or OpenCL, because the app reaches the graphics card through WebGL instead.

## 24. Problems and answers

**The shot view is empty or says there is no camera.** No visible camera covers the playhead. Look for a grey block in the Cuts row, and check the eye of the camera layer.

**My person slides instead of walking.** "Walk or run while moving" is off, or the body is a simple block, which never moves its legs.

**A person walks sideways or backwards.** Tick "Face direction of travel".

**The video is longer than the timeline.** Scene speed is on. Set it to 100% and remove its keyframes for normal speed.

**A clip, picture or sound is missing.** A normal project file does not contain them. Click **Find file…** and choose it again, and everything that used it works again. To avoid this, use File, **Save project with its files…**.

**Recording does not start.** Allow desktop apps to use the microphone in the privacy settings of the computer, and check the microphone under [Settings](#23-settings).

**A capture fails or looks wrong since version 1.9.** Body tracking now runs on the graphics card. Set it to Processor under [Settings](#23-settings) and try again.

**The app found a cut that is not there, or missed one.** Join the parts, or add the cut by hand: see [Clips with cuts](#clips-with-cuts).

**A clip or render does not open.** Convert it to an H.264 MP4.

**Export says that the browser cannot encode video.** Use the desktop app, or a current Chrome or Edge.

**Labels or grey boxes appear in the render.** Export the clean video, and say in the prompt that they must not be shown.

**An old project looks slightly different.** Version 1.7 changed how people walk and run. Positions, cameras and timing are the same.

**Something else?** [Open an issue](https://github.com/mauimauricio83/blockout-studio/issues) with your version, what you did and what happened.
