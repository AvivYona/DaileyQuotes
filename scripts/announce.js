#!/usr/bin/env node
// Sends a saved announcement (see MESSAGES), then checks delivery receipts.
// --message=<name> is required: android, v2, girsa, hanukkah, story, ideas, update.
// story and ideas also have their own scripts: announce-story.js, announce-ideas.js.
//
// Usage:
//   node scripts/announce.js "ExponentPushToken[xxxx]" [...]   send to specific tokens
//   node scripts/announce.js --all --dry-run                    count devices, send nothing
//   node scripts/announce.js --all [--from=N]                   send to every device in
//                                                                       device_push_settings, starting at chunk N
//
// Expo allows 100 messages per request and ~600/sec per project, so --all sends
// 100 at a time with a pause between requests, and backs off on 429/5xx.

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

// Pick with --message=<name> (required, so nothing is sent by mistake).
const MESSAGES = {};

// Saved for later (2026-11-29): the 2.0 release. Title + body only, no description.
MESSAGES.v2 = {
  title: 'אמונה 2.0 כאן! ✨',
  body: 'פיד ציטוטים שגוללים בלי סוף, עד 4 ציטוטים ביום, ווידג׳טים בעיצוב שלכם ושיתוף מעוצב. הכל בחינם, עדכנו עכשיו מהחנות 💙',
  sound: 'default',
  priority: 'high',
  channelId: 'daily-quotes',
  data: { kind: 'announcement', topic: 'v2-release' },
};

// Saved for later (2026-11-29): launch of Girsa, the free AI learning app.
// Tapping opens Emuna, so the text tells people to search the store.
MESSAGES.girsa = {
  title: 'לאמונה יש אחות חדשה 💫',
  body: 'גירסא: ללמוד בנוחות, עם יונה שמסביר לכם כל קטע. חפשו "גירסא" בחנות ✨',
  sound: 'default',
  priority: 'high',
  channelId: 'daily-quotes',
  data: { kind: 'announcement', topic: 'girsa-launch' },
};

// Saved for later (2026-12-05): Motzei Shabbat greeting during Hanukkah.
// Points to the 2.0 features (feed + widgets), so title + body only like v2.
MESSAGES.hanukkah = {
  title: 'שבוע טוב וחנוכה שמח! 🕎',
  body: 'היכנסו לגלול בציטוטים ולבנות ווידג׳טים שיאירו לכם את המסך בכל יום 💙',
  sound: 'default',
  priority: 'high',
  channelId: 'daily-quotes',
  data: { kind: 'announcement', topic: 'hanukkah-2026' },
};

// Saved for later (2026-12-05): "ספרו לנו", how Emuna strengthened people.
// Send with scripts/announce-story.js. On 2.0.2+ a tap opens the story form
// (data.kind 'feedback-story'); 2.0–2.0.1 open Home; pre-2.0 apps show the
// description in a modal. Send once most users are on 2.0.2.
MESSAGES.story = {
  title: 'ספרו לנו 💙',
  body: 'איך אמונה חיזקה אתכם? הקישו כאן וכתבו לנו, אנחנו קוראים כל מילה',
  sound: 'default',
  priority: 'high',
  channelId: 'daily-quotes',
  data: {
    kind: 'feedback-story',
    topic: 'feedback-story-2026-12',
    author: 'אמונה',
    description:
      'נשמח לשמוע איך אמונה חיזקה אתכם: ציטוט שנגע בכם, רגע או תקופה שבהם היא הייתה שם בשבילכם.\n' +
      'כתבו לנו ל־emunaapp@gmail.com, אנחנו קוראים כל מילה 💙',
  },
};

// Saved for later (2026-12-05): suggestions to improve Emuna.
// Send with scripts/announce-ideas.js. On 2.0.2+ a tap opens the ideas form
// (data.kind 'feedback-ideas'); older apps as above. Send separately from
// the story message, on another day.
MESSAGES.ideas = {
  title: 'מה הדבר הבא באמונה? 🤔',
  body: 'אם אתם הייתם מחליטים, מה היה נכנס לעדכון הבא? הקישו וספרו לנו',
  sound: 'default',
  priority: 'high',
  channelId: 'daily-quotes',
  data: {
    kind: 'feedback-ideas',
    topic: 'feedback-ideas-2026-12',
    author: 'אמונה',
    description:
      'אם אתם הייתם מחליטים, מה היה נכנס לעדכון הבא של אמונה?\n' +
      'כתבו לנו ל־emunaapp@gmail.com, כל הצעה נקראת',
  },
};

// Saved for later (2026-12-09): the update built from the "ideas" suggestions
// (prayer reminders, siddur, more quotes). Title + body only, like v2.
MESSAGES.update = {
  title: 'ביקשתם, הקשבנו 🙏',
  body: 'חדש: תזכורות למודה אני, קריאת שמע ותפילה, חיזוק אישי, מצווה יומית, פנינים וסידור. עדכנו מהחנות ✨',
  sound: 'default',
  priority: 'high',
  channelId: 'daily-quotes',
  data: { kind: 'announcement', topic: 'update-2026-12-prayers' },
};

MESSAGES.android = {
  title: 'אמונה הגיעה לאנדרואיד! 🎉',
  body: 'הציטוט היומי שלך עכשיו גם בגוגל פליי! חפשו "אמונה ציטוטים" או "אמונה אפליקציה" ושתפו את מי שאתם אוהבים 💙',
  sound: 'default',
  priority: 'high',
  // Android: the app's HIGH-importance channel, so it pops up like the daily quote.
  channelId: 'daily-quotes',
  // Pre-2.0 apps open a modal on tap showing body + data.description, with
  // data.author (else the title) as the author. 2.0 ignores these and opens Home.
  data: {
    kind: 'announcement',
    topic: 'android-launch',
    author: 'אמונה',
    description:
      'אחרי הרבה בקשות, אמונה זמינה עכשיו גם למכשירי אנדרואיד! 🎉\n' +
      'יש לכם חברים או בני משפחה עם אנדרואיד? ספרו להם שיחפשו בגוגל פליי "אמונה ציטוטים" או "אמונה אפליקציה" ויורידו, כדי שגם הם יתחילו כל יום עם ציטוט של אמונה 💙',
  },
};

const messageArg = process.argv.find((a) => a.startsWith('--message='));
const messageName = messageArg ? messageArg.split('=')[1] : undefined;
const MESSAGE = messageName ? MESSAGES[messageName] : undefined;
if (!MESSAGE) {
  console.error(`${messageName ? `Unknown --message=${messageName}` : "Missing --message=<name>"}. Options: ${Object.keys(MESSAGES).join(', ')}`);
  process.exit(1);
}

const CHUNK_SIZE = 100;
const PAUSE_BETWEEN_CHUNKS_MS = 1000;
const MAX_ATTEMPTS = 5;

const args = process.argv.slice(2);
const sendAll = args.includes('--all');
const dryRun = args.includes('--dry-run');
const fromArg = args.find((a) => a.startsWith('--from='));
const fromChunk = fromArg ? Number(fromArg.split('=')[1]) : 0;
const explicitTokens = args.filter((a) => !a.startsWith('--'));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Retries only on rate limits / server errors. A 4xx other than 429 means the
// request itself is bad, and retrying would not help.
const post = async (url, body) => {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) return res.json();
    const text = await res.text();
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= MAX_ATTEMPTS) throw new Error(`${res.status} ${text}`);
    const wait = 2000 * 2 ** (attempt - 1);
    console.warn(`  ${res.status} from Expo, retrying in ${wait / 1000}s (attempt ${attempt})`);
    await sleep(wait);
  }
};

const loadAllTokens = async () => {
  const mongoose = require('mongoose');
  await mongoose.connect(process.env.MONGODB_URI);
  try {
    const tokens = await mongoose.connection.db
      .collection('device_push_settings')
      .distinct('expoPushToken');
    return tokens.filter((t) => typeof t === 'string' && t.startsWith('ExponentPushToken['));
  } finally {
    await mongoose.disconnect();
  }
};

(async () => {
  let tokens;
  if (sendAll) {
    tokens = await loadAllTokens();
  } else if (explicitTokens.length) {
    tokens = explicitTokens;
  } else {
    console.error('Usage: announce.js <token...> | --all [--dry-run] [--from=N]');
    process.exit(1);
  }

  const chunks = [];
  for (let i = 0; i < tokens.length; i += CHUNK_SIZE) chunks.push(tokens.slice(i, i + CHUNK_SIZE));
  console.log(`Message "${messageName}": ${MESSAGE.title} / ${MESSAGE.body}`);
  console.log(`${tokens.length} devices, ${chunks.length} chunk(s) of up to ${CHUNK_SIZE}`);
  if (dryRun) return;

  const ids = [];
  const sendErrors = {};
  for (let c = fromChunk; c < chunks.length; c++) {
    try {
      const { data: tickets } = await post(
        'https://exp.host/--/api/v2/push/send',
        chunks[c].map((to) => ({ to, ...MESSAGE })),
      );
      tickets.forEach((t, i) => {
        if (t.status === 'ok') ids.push(t.id);
        else {
          const key = t.details?.error || t.message || 'error';
          sendErrors[key] = (sendErrors[key] || 0) + 1;
          if (!sendAll) console.log(`send   ${chunks[c][i]} -> ${t.status} (${t.message})`);
        }
      });
      console.log(`chunk ${c + 1}/${chunks.length} sent (${ids.length} ok so far)`);
    } catch (err) {
      console.error(`chunk ${c + 1} failed: ${err.message}`);
      console.error(`Stopped. Chunks before it went out; resume with --from=${c}`);
      process.exit(1);
    }
    if (c < chunks.length - 1) await sleep(PAUSE_BETWEEN_CHUNKS_MS);
  }

  console.log(`send: ${ids.length} ok, errors: ${JSON.stringify(sendErrors)}`);
  if (ids.length === 0) return;

  // Receipts are only available after Expo hands the message to FCM/APNs.
  await sleep(sendAll ? 15000 : 5000);
  const receiptSummary = {};
  for (let i = 0; i < ids.length; i += 1000) {
    const { data: receipts } = await post('https://exp.host/--/api/v2/push/getReceipts', {
      ids: ids.slice(i, i + 1000),
    });
    for (const id of ids.slice(i, i + 1000)) {
      const r = receipts[id];
      const key = !r ? 'not ready yet' : r.status === 'ok' ? 'ok' : r.details?.error || 'error';
      receiptSummary[key] = (receiptSummary[key] || 0) + 1;
    }
  }
  console.log(`receipts: ${JSON.stringify(receiptSummary)}`);
})().catch((err) => {
  console.error('Failed:', err.message);
  process.exit(1);
});
