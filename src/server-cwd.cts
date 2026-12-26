// Node loads this first in every Node program of an npx server (`startNpx` in launch.ts). npx starts in a folder
// outside the project; npm sets npm_lifecycle_event to 'npx' only for the server itself, which moves to its own folder
// here. Kept valid as plain JavaScript: from a source checkout, Node loads this file as it is.
const folder = process.env.LOADOUT_SERVER_CWD;
if (folder && process.env.npm_lifecycle_event === 'npx') {
  // Programs the server starts inherit NODE_OPTIONS, and must stay where the server puts them.
  delete process.env.LOADOUT_SERVER_CWD;
  process.chdir(folder);
  process.env.INIT_CWD = folder;
  // Set by the shell npm uses on POSIX.
  if (process.env.PWD) process.env.PWD = folder;
}
