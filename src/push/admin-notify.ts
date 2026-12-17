import { isShabbatOrYomTov } from '../common/shabbat-restriction';
import { connectToDatabase } from '../database/connection';
import { isExpoPushToken, sendExpoChunk } from './expo';

/** Don't hold up the request that triggered the notice for longer than this. */
const NOTIFY_TIMEOUT_MS = 4000;

/**
 * The admin's own devices: Expo push tokens in the private admin_settings
 * collection ({ key: 'admin', pushTokens: [...] }), kept out of this public
 * repo and never served by a public route.
 */
export const adminPushTokens = async (): Promise<string[]> => {
  const { connection } = await connectToDatabase();
  const settings = await connection.db
    ?.collection<{ key: string; pushTokens?: unknown }>('admin_settings')
    .findOne({ key: 'admin' });
  const tokens = Array.isArray(settings?.pushTokens) ? settings.pushTokens : [];
  return tokens.map((t) => (typeof t === 'string' ? t.trim() : t)).filter(isExpoPushToken);
};

const send = async (title: string, body: string, data: Record<string, unknown>) => {
  const tokens = await adminPushTokens();
  if (!tokens.length) return;
  // Like every push from this server: none on Shabbat or Yom Tov. The request
  // still waits in the admin app.
  if (await isShabbatOrYomTov()) return;
  const results = await sendExpoChunk(
    tokens.map((to) => ({ to, title, body, data, sound: 'default', priority: 'high', channelId: 'daily-quotes' })),
  );
  results.forEach((r, i) => {
    if (!r.ok) console.error(`[push:admin] failed token=…${tokens[i].slice(-6)} reason=${r.reason}`);
  });
};

/**
 * Tells the admin something happened (a new dedication request). Never throws
 * and gives up after a few seconds: the notice must not fail or slow the
 * request itself. Awaited, since Lambda freezes once the response is sent.
 */
export const notifyAdmin = async (title: string, body: string, data: Record<string, unknown> = {}) => {
  try {
    await Promise.race([
      send(title, body, { kind: 'admin', ...data }),
      new Promise((resolve) => setTimeout(resolve, NOTIFY_TIMEOUT_MS)),
    ]);
  } catch (error) {
    console.error('[push:admin] ERR', error);
  }
};

/** "יום חמישי 17.12" for a YYYY-MM-DD day. */
export const formatDedicationDay = (date: string) => {
  const d = new Date(`${date}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat('he', { timeZone: 'UTC', weekday: 'long' }).format(d);
  return `${weekday} ${d.getUTCDate()}.${d.getUTCMonth() + 1}`;
};
