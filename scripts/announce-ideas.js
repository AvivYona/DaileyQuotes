#!/usr/bin/env node
// Sends the "ideas" message from announce.js: suggestions to improve Emuna.
// Takes the same arguments as announce.js, without --message:
//   node scripts/announce-ideas.js --all --dry-run    count devices, send nothing
//   node scripts/announce-ideas.js --all              send to every device
//   node scripts/announce-ideas.js "ExponentPushToken[xxxx]"   send to one device
process.argv = [...process.argv.filter((a) => !a.startsWith('--message=')), '--message=ideas'];
require('./announce.js');
