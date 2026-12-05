#!/usr/bin/env node
// Sends the "story" message from announce.js: ספרו לנו (how Emuna strengthened you).
// Takes the same arguments as announce.js, without --message:
//   node scripts/announce-story.js --all --dry-run    count devices, send nothing
//   node scripts/announce-story.js --all              send to every device
//   node scripts/announce-story.js "ExponentPushToken[xxxx]"   send to one device
process.argv = [...process.argv.filter((a) => !a.startsWith('--message=')), '--message=story'];
require('./announce.js');
