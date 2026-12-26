// Node loads this first in every Node program that npx starts for a library server (`startNpx` in launch.ts). npx runs in
// a folder outside the project, and the server moves to its own folder here. Kept valid as plain JavaScript: from a
// source checkout, Node loads this file as it is.
const folder = process.env.LOADOUT_SERVER_CWD;
const event = process.env.npm_lifecycle_event;
if (folder && event) {
  // Only the first program npm starts may move. The event is 'npx' for the server, but also for an npx that a package's
  // install script runs, and programs the server starts must stay where it puts them.
  delete process.env.LOADOUT_SERVER_CWD;
  if (event === 'npx') {
    process.chdir(folder);
    process.env.INIT_CWD = folder;
    // Set by the shell npm uses on POSIX.
    if (process.env.PWD) process.env.PWD = folder;
  }
}
