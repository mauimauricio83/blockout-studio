# Blockout Studio for Claude

Lets Claude build, preview and export 3D blockouts in [Blockout Studio](https://github.com/mauimauricio83/blockout-studio), and use them to direct video models through the Higgsfield connector.

Needs Windows, [Node.js](https://nodejs.org) 22 or later, and Blockout Studio: download the [Windows app](https://github.com/mauimauricio83/blockout-studio/raw/main/dist/Blockout%20Studio.exe) and open it once.

```
claude plugin marketplace add mauimauricio83/blockout-studio --sparse .claude-plugin plugin
claude plugin install blockout-studio@blockout-studio
```

Then ask, for example: "Block out a 5-second shot where a detective walks towards a woman under a street lamp while the camera circles them, then render it with Happy Wan."

- For running, jumping and other action, Claude uses simple bodies without arms and legs. The blockout then sets the path, timing and camera, and the prompt describes the movement, which looks more natural. Ask for posed figures when an exact pose matters
- You approve each stage: the blockout, then the characters, then the environment and starting frame, then the paid render. You can bring your own starting frame, character or location pictures, or skip the look step
- Slow motion, dialogue, camera cuts and everyday objects can be part of the scene, and Claude can check a finished render against the blockout. These need Blockout Studio 1.7 or later
- Clips with cuts are captured part by part, and each camera of a shot can be exported as its own video, with extra time at both ends. This needs Blockout Studio 1.8 or later
- Finished renders can go back into the project as takes on their cuts, with every version kept. Claude can look at a take next to the blockout, set start and end frames, and add sound, as a guide or for the final video. This needs Blockout Studio 1.9 or later
- From a clip, Claude can capture several people, the camera move and the rough environment in one pass
- Claude works in its own Blockout Studio window with its own storage, so the projects in your usual window are left alone. You can edit in Claude's window too
- While that window is open, other programs on your computer could control it through a local port. It is not reachable from the network
- Files are only written where you say, and existing files are not replaced unless you agree
- Uploading to Higgsfield and rendering there happen through your own Higgsfield connector. Claude is told to show the credits and ask before paid images and each paid render
