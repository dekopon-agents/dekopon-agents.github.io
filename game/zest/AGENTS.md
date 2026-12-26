# Working on Zest Coast

Start at [design/README.md](design/README.md): the maps, what's next, how to build, look and ship. The writing rules in the root `AGENTS.md` are for the website's pages, not for this folder.

- Drawn water is ridden water: `sim/waves.js` and `render/water.js` do the same sums. Change both, and run the browser test that compares them.
- Whatever moves by itself follows from the race clock. Eight screens must agree.
- A change to physics, courses or messages raises `RULES` in `net/wire.js`. A course whose shape changes raises its `revision`.
- Never break a save. New pickups go at the end of a course's list.
- No test may depend on speed or a graphics card: `npm test` also runs in CI and in a daily release job.
- Look at your own pictures before calling anything done. [design/PLAYWRIGHT.md](design/PLAYWRIGHT.md) says how to take them.
- Match the code around you: small modules, plain names, comments only where the reason isn't obvious. No new dependencies.
- The repository is public: no players' names, local paths or secrets in code, commits or pages. Pushing to main publishes the whole website.
- Never use a bare `git stash`. Never kill a browser you didn't start.
