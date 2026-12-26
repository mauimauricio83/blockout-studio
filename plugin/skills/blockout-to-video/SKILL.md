---
name: blockout-to-video
description: Direct the motion of an AI video with a 3D blockout. Use when the user wants to plan or control camera moves, blocking or timing for Seedance, Wan, Happy Wan or another video model, wants a previs or blockout, wants to copy the motion or camera of a clip, or wants to turn a Blockout Studio scene into a finished shot with Higgsfield.
---

# From blockout to finished shot

The user approves three things, in this order: the blockout (motion), the look (characters, then environment and starting frame), and the paid render. A yes to one is not a yes to the next. They can skip the look step or give several approvals at once, if they say so.

A blockout is a simple grey 3D scene with labelled people and objects. Exported as a video, it shows a video model where everyone is, how they move and what the camera does. The prompt and any reference images decide how it looks.

## 1. Build the blockout

1. Settle the shot from what the user said: who, where, what happens, how the camera moves, how long. Fill small gaps yourself and say what you chose.
2. `new_scene` with all layers in one call. Set `target` for the model you will use (`seedance2`, `wanvace`, `wan5b`); leave it out for others.
3. `preview` at five or six moments, and look at the picture. Check that people are in frame, face the right way and do not pass through things, and that the camera move reads. Fix with `edit_scene`, then preview again.
4. **Approval 1: the blockout.** Show it and ask whether the motion, timing and camera are right. In the same message, ask how to settle the look (section 4). The app window stays open, so they can adjust the scene by hand. Call `get_scene` first if they may have.

Layout: metres, seconds, y up. The default camera stands at z = 7 looking towards z = 0. People face +z at rotation 0, +x at 90, away at 180. Shapes and people stand on their position.

What works well:

- For action (running, jumping, sliding, fighting, chases), give people `body: "simple"`. See "Action with simple bodies" below.
- For calm shots and exact gestures, use `posed` bodies. Give people keyframes on `position` and set `face_travel`; they walk or run by themselves according to speed (about 1.4 m/s walks, 3 m/s and up runs).
- Aim the camera at a person with `aim` and move only its `position`. Use `free` and `rotation` for whip pans.
- Two to four camera keyframes are usually enough. `smooth` in the middle keeps the move flowing.
- Label the things the prompt will name, in capitals: HERO, CAR, DOOR.
- Keep the set simple. A few boxes for walls and furniture are enough. Everyday objects (chair, table, car, door, sword and so on) are ready-made kinds at their real size.
- Slow motion: put the action at normal speed and keyframe `speed` in `set`, for example 100 before, 25 during, 100 after. People, objects and camera slow down together, and the video gets longer: check the length in the result against the limit of the video model.
- Dialogue: put every line in `lines`. It lands in the draft prompt at the right second. Act on the warnings: give a line more time, shorten it, or move the cut. When the tone matters, say it in `delivery`.
- Seated people: `pose: "Sit"` works for simple and posed bodies. Keyframe `sit` from 0 to 100 to sit down.
- Cuts: give each camera its own `from` and `to`. The result lists the cuts as the video will show them.
- Mechanical, comic or stylised moves: add a `curve` such as back, bounce or expo to a keyframe. Leave it out for natural movement.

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

## 4. Approve the look

The blockout decides nothing about faces, clothes, place, light or style. Settle those on still images, which cost far less than a video. Offer these choices once, when you show the blockout:

- **Make look images (suggested).** You make them, the user approves them.
- **Use the user's own images:** a starting frame, character pictures, pictures of the place, or a mix. Make only what is missing.
- **Skip it.** Describe the look in words, and go to the render.

Making images needs the Higgsfield connector. Before the first paid image, give the number of images and their credits (`estimate_image_cost`) and wait for a yes. Ask again before a paid redo, unless the user already approved a number of tries.

**Approval 2a: characters.** Describe each person in a line first: age, face, hair, clothes, colours. Then make one image per person, full length and chest-up on a plain background. Show them all together and wait for a yes or for changes. Redo only what the user wants changed. Skip this when the shot has no recognisable people.

**Approval 2b: environment and starting frame.** Once the characters are approved, make one starting frame: the first moment of the shot as it should look when finished, with place, light, colours, style and the approved characters in position. Use the first still from `export_video` with `stills` as the layout reference and the character images as references. Say that the grey still is only for layout. Check that it matches the blockout's framing before you show it. Then ask about the environment and the style.

- If the first moment does not show the place well, use a `preview` moment that does, and call it a look frame.
- For cuts, make one look frame for each different place or direction of view, not one for each cut.
- If the user wants to approve only the place, make it without people.

**When the user brings a starting frame,** compare it with the first frame of the blockout: camera height, angle, lens, and where people stand. If they differ, say how, and offer to fit the blockout to their picture. Fitting the blockout is free.

**How the approved images go into the render.** Check the roles of the video model with `models_explore`. Some models do not accept an exact first frame together with a reference video: on Happy Wan, `start_image` cannot be combined with reference media. There, send the blockout as `video_references` and all approved images as `image_references`, and say in the prompt what each image is for, for example "Image 1 is the woman, image 2 is the man, image 3 is the opening frame: match its place, light and colours." Tell the user that the video will then follow the starting frame closely, but not pixel for pixel.

Keep the approved images and use the same ones for every later render of the scene. If the user changes the blockout after approving the look, check whether the starting frame still fits.

## 5. Render with Higgsfield

This needs the Higgsfield connector. If its tools are missing, give the user the MP4, the prompt and any approved images, and stop there.

1. Find the model with `models_explore`, and check that it takes a reference video, for how many seconds, and under which role. Do not rely on memory: models and limits change. Happy Wan has worked with the blockout as `video_references`.
2. Upload the MP4 and any images the user supplied: `media_upload`, then send the file to the address it returns with `curl -X PUT` and the headers it asks for, then `media_confirm`. Uploading puts the files on Higgsfield's servers. Images made there need no upload: use their job id.
3. `estimate_video_cost` with the exact settings.
4. **Approval 3: the render.** Say which approved images go in. Give the model, length, resolution and credits, and wait for a yes. Ask again for each further paid render, unless the user already approved that many.
5. `generate_video`, then `jobs_wait`.
6. Download the render and use `compare_render`: it checks the cuts and the length, and saves both side by side if you give it a path. A jump that is not in the blockout is worth telling the user about. Then compare the pictures yourself at the same moments, and with the approved characters and environment. If the camera, the positions or the look are off, say so and suggest one change, such as a simpler move or a shorter shot, before asking about another render.
