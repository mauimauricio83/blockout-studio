---
name: blockout-to-video
description: Direct the motion of an AI video with a 3D blockout. Use when the user wants to plan or control camera moves, blocking or timing for Seedance, Wan, Happy Wan or another video model, wants a previs or blockout, wants to copy the motion or camera of a clip, or wants to turn a Blockout Studio scene into a finished shot with Higgsfield.
---

# From blockout to finished shot

A blockout is a simple grey 3D scene with labelled people and objects. Exported as a video, it shows a video model where everyone is, how they move and what the camera does. The prompt and any reference images decide how it looks.

## 1. Build the blockout

1. Settle the shot from what the user said: who, where, what happens, how the camera moves, how long. Fill small gaps yourself and say what you chose.
2. `new_scene` with all layers in one call. Set `target` for the model you will use (`seedance2`, `wanvace`, `wan5b`); leave it out for others.
3. `preview` at five or six moments, and look at the picture. Check that people are in frame, face the right way and do not pass through things, and that the camera move reads. Fix with `edit_scene`, then preview again.
4. Show the user before spending anything on a render. The app window stays open, so they can adjust the scene by hand. Call `get_scene` first if they may have.

Layout: metres, seconds, y up. The default camera stands at z = 7 looking towards z = 0. People face +z at rotation 0, +x at 90, away at 180. Shapes and people stand on their position.

What works well:

- For action (running, jumping, sliding, fighting, chases), give people `body: "simple"`. See "Action with simple bodies" below.
- For calm shots and exact gestures, use `posed` bodies. Give people keyframes on `position` and set `face_travel`; they walk or run by themselves according to speed (about 1.4 m/s walks, 3 m/s and up runs).
- Aim the camera at a person with `aim` and move only its `position`. Use `free` and `rotation` for whip pans.
- Two to four camera keyframes are usually enough. `smooth` in the middle keeps the move flowing.
- Label the things the prompt will name, in capitals: HERO, CAR, DOOR.
- Keep the set simple. A few boxes for walls and furniture are enough.

### Action with simple bodies

A posed figure's built-in run looks stiff, and video models copy that. A simple body is a block with a head, so the model takes only the path, timing, height and lean from it, and the prompt decides how the body moves. Unless the user asks for posed figures, use it for all fast action.

- Run: `position` keyframes at the real speed, about 5 m/s for a sprint, with `face_travel` or a `rotation` that follows the path. Lean forward about 8 degrees: `rotation` is [lean, turn, roll], and lean is forward when positive.
- Jump: raise y in one smooth arc, about 0.9 s from take-off to landing. Keep obstacles low enough for a person, about knee height.
- Slide or duck: lean back to about -65 with the feet leading, then upright again. Check in `preview` that the block clears the obstacle.
- Lunge or dodge: lean 20 to 35 degrees for about half a second.
- Wall run: raise y, move to the wall and roll away from it about 45 degrees.
- Turn the head with `headTurn` for a glance.

In the prompt, say that the blocks are stand-ins without arms or legs, used only for camera, timing and position, and that their stiffness and gliding must not be copied. Then describe the movement in detail: stride, knees, arms, weight, clothing, and each action with its seconds.

## 2. Or start from a clip

`use_clip` with `match_length`, then `capture_motion` for each person, or `camera_only`. It needs one shot without cuts, fixed detail in the background, and mostly full bodies. Leave `limbs` off for smooth results; turn it on when gestures matter. It takes minutes, so tell the user, and keep calling `job_status`. The result is an estimate: preview it against the clip.

When the place matters too, call `capture_scenery` after the people. It turns the background into rough walls, blocks and a backdrop in the same space. It only works when the camera of the clip travels, and it misses plain walls, glass and water, so preview it, remove what is wrong and add what is missing with `edit_scene`. The pieces are named Wall 1, Block 1 and so on: say in the prompt what they stand for.

Only capture clips the user has given you.

## 3. Export

Ask where to save if the user has not said. `export_video` with the full pass is the usual reference. Add `depth` for models that take a depth video, `clean` if labels leak into the render, and `stills` for models that take a first or last frame. `save_project` keeps the scene editable.

The result includes a draft prompt for the action and camera. Add the look to it: who the people are, the place, light, lens and style. Say that the blockout is only for motion and layout, for example: "Follow the camera move, timing and positions of the reference video exactly. Do not show grey figures, labels or a grid."

## 4. Render with Higgsfield

This needs the Higgsfield connector. If its tools are missing, give the user the MP4 and the prompt and stop there.

1. Find the model with `models_explore`, and check that it takes a reference video, for how many seconds, and under which role. Do not rely on memory: models and limits change. Happy Wan has worked with the blockout as `video_references`.
2. Upload the MP4: `media_upload`, then send the file to the address it returns with `curl -X PUT` and the headers it asks for, then `media_confirm`. Uploading puts the file on Higgsfield's servers.
3. `estimate_video_cost` with the exact settings.
4. **Ask before rendering.** Give the model, length, resolution and credits, and wait for a yes. Ask again for each further paid render, unless the user already approved that many.
5. `generate_video`, then `jobs_wait`.
6. Compare the render with the blockout at the same moments. If the camera or the positions are off, say so and suggest one change, such as a simpler move or a shorter shot, before asking about another render.

To compare side by side, if ffmpeg is installed:

```
ffmpeg -i blockout.mp4 -i render.mp4 -filter_complex "[0:v]fps=24,scale=960:540,setsar=1[a];[1:v]fps=24,scale=960:540,setsar=1[b];[a][b]hstack" -an side-by-side.mp4
```
