import { connectToDatabase } from '../database/connection';
import { isShabbatOrYomTov } from '../common/shabbat-restriction';
import {
  PushBroadcastDocument,
  getPushBroadcastModel,
} from '../schemas/push-broadcast.schema';
import {
  deletePushSettingsByTokens,
  listAllPushTokens,
} from './device-push-settings.service';
import {
  EXPO_CHUNK_SIZE,
  EXPO_SEND_CONCURRENCY,
  SendResult,
  getExpoReceipts,
  sendExpoChunk,
  sleep,
} from './expo';

/** A broadcast still 'sending' after this long had its Lambda die midway. */
const STALE_SENDING_MS = 20 * 60_000;
/** Receipts are ready a few seconds after Expo hands the push to Apple/Google. */
const RECEIPTS_DELAY_MS = 20_000;
const PROGRESS_EVERY_CHUNKS = 10;

/**
 * The announcement as the app receives it. Like the saved ones in
 * scripts/announce.js: the daily-quotes channel, so Android pops it up; tapping
 * it opens the app (pre-2.0 apps show the body in their quote modal).
 */
export const buildAnnouncement = (
  to: string,
  title: string,
  body: string,
  broadcastId: string,
) => ({
  to,
  title,
  body,
  sound: 'default',
  priority: 'high',
  channelId: 'daily-quotes',
  data: { kind: 'announcement', topic: `broadcast-${broadcastId}` },
});

/** Sends to every registered device, in chunks, and records the progress on the broadcast. */
const sendToAll = async (broadcast: PushBroadcastDocument) => {
  const model = getPushBroadcastModel();
  const id = String(broadcast._id);
  const tokens = await listAllPushTokens();
  await model.updateOne({ _id: broadcast._id }, { total: tokens.length }).exec();

  const chunks: string[][] = [];
  for (let i = 0; i < tokens.length; i += EXPO_CHUNK_SIZE) {
    chunks.push(tokens.slice(i, i + EXPO_CHUNK_SIZE));
  }

  let sent = 0;
  let failed = 0;
  let done = 0;
  const dead: string[] = [];
  const tickets = new Map<string, string>(); // ticket id -> token

  let cursor = 0;
  const worker = async () => {
    while (cursor < chunks.length) {
      const chunk = chunks[cursor++];
      const results: SendResult[] = await sendExpoChunk(
        chunk.map((to) => buildAnnouncement(to, broadcast.title, broadcast.body, id)),
      );
      results.forEach((result, index) => {
        if (result.ok) {
          sent++;
          if (result.ticketId) tickets.set(result.ticketId, chunk[index]);
        } else {
          failed++;
          if (result.unregistered) dead.push(chunk[index]);
        }
      });
      if (++done % PROGRESS_EVERY_CHUNKS === 0) {
        await model.updateOne({ _id: broadcast._id }, { sent, failed }).exec();
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(EXPO_SEND_CONCURRENCY, chunks.length) }, () => worker()),
  );
  await model.updateOne({ _id: broadcast._id }, { sent, failed }).exec();
  console.log(`[push:broadcast] ${id} sent=${sent} failed=${failed}`);

  // Receipts: how many arrived, and which tokens are dead (most dead tokens
  // only show up here, not on the ticket).
  let delivered = 0;
  if (tickets.size) {
    await sleep(RECEIPTS_DELAY_MS);
    const receipts = await getExpoReceipts([...tickets.keys()]);
    for (const [ticketId, result] of receipts) {
      if (result === 'ok') delivered++;
      else if (result === 'unregistered') dead.push(tickets.get(ticketId)!);
    }
  }
  const pruned = await deletePushSettingsByTokens(dead);
  console.log(`[push:broadcast] ${id} delivered=${delivered} pruned=${pruned}`);

  return { sent, failed, delivered, unregistered: dead.length };
};

/**
 * Run by the sendBroadcasts job every minute: takes the oldest queued
 * broadcast and sends it. Not on Shabbat or Yom Tov: it stays queued and goes
 * out when they end.
 */
export const processQueuedBroadcast = async (now = new Date()) => {
  await connectToDatabase();
  const model = getPushBroadcastModel();

  await model
    .updateMany(
      { status: 'sending', startedAt: { $lt: new Date(now.getTime() - STALE_SENDING_MS) } },
      { status: 'failed', error: 'stopped midway', finishedAt: now },
    )
    .exec();

  const restriction = await isShabbatOrYomTov(now);
  if (restriction) {
    console.log(`[push:broadcast] waiting for the end of ${restriction.title}`);
    return null;
  }

  // Claimed atomically, so two overlapping runs never send the same one.
  const broadcast = await model
    .findOneAndUpdate(
      { status: 'queued', target: 'all' },
      { status: 'sending', startedAt: now },
      { sort: { createdAt: 1 }, new: true },
    )
    .exec();
  if (!broadcast) return null;

  try {
    const counts = await sendToAll(broadcast);
    await model
      .updateOne({ _id: broadcast._id }, { ...counts, status: 'done', finishedAt: new Date() })
      .exec();
    return String(broadcast._id);
  } catch (error) {
    console.error('[push:broadcast] ERR', error);
    await model
      .updateOne(
        { _id: broadcast._id },
        {
          status: 'failed',
          error: error instanceof Error ? error.message : String(error),
          finishedAt: new Date(),
        },
      )
      .exec();
    return String(broadcast._id);
  }
};
