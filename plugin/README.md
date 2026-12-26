# Blockout Studio for Claude

Lets Claude build, preview and export 3D blockouts in [Blockout Studio](https://github.com/mauimauricio83/blockout-studio), and use them to direct video models through the Higgsfield connector.

Needs Windows, [Node.js](https://nodejs.org) 22 or later, and Blockout Studio: download `dist/Blockout Studio.exe` from the repository and open it once.

```
claude plugin marketplace add mauimauricio83/blockout-studio --sparse .claude-plugin plugin
claude plugin install blockout-studio@blockout-studio
```

Then ask, for example: "Block out a 5-second shot where a detective walks towards a woman under a street lamp while the camera circles them, then render it with Happy Wan."

- For running, jumping and other action, Claude uses simple bodies without arms and legs. The blockout then sets the path, timing and camera, and the prompt describes the movement, which looks more natural. Ask for posed figures when an exact pose matters
- You approve each stage: the blockout, then the characters, then the environment and starting frame, then the paid render. You can bring your own starting frame, character or location pictures, or skip the look step
- From a clip, Claude can capture people, the camera move and, separately, rough scenery
- Claude works in its own Blockout Studio window with its own storage, so the projects in your usual window are left alone. You can edit in Claude's window too
- While that window is open, other programs on your computer could control it through a local port. It is not reachable from the network
- Files are only written where you say, and existing files are not replaced unless you agree
- Uploading to Higgsfield and rendering there happen through your own Higgsfield connector. Claude is told to show the credits and ask before paid images and each paid render
