// Sending to Expo's push service, shared by the daily quote and the admin's
// broadcasts.

export type SendResult = {
  ok: boolean;
  /** Expo's ticket id, for looking up the delivery receipt later. */
  ticketId?: string;
  reason?: string;
  unregistered?: boolean;
};

// Expo accepts up to 100 messages per push request.
export const EXPO_CHUNK_SIZE = 100;

// How many chunks to send to Expo at the same time. Kept low so we stay well
// under Expo's ~600 notifications/second guidance and don't self-inflict 429s
// at popular send times. Transient rate-limit hits are also retried below.
export const EXPO_SEND_CONCURRENCY = 6;

// A single chunk is retried on transient failures (network error, 429, 5xx) so
// one blip doesn't fail all 100 devices in it. Per-message ticket errors like
// DeviceNotRegistered are terminal and are NOT retried.
const MAX_SEND_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 500;
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

export const sleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

const backoffDelay = (attempt: number) =>
  BASE_BACKOFF_MS * 2 ** (attempt - 1) + Math.floor(Math.random() * 250);

export const isExpoPushToken = (token: unknown): token is string =>
  typeof token === 'string' && /^Expo(nent)?PushToken\[[^\]]+\]$/.test(token);

// Sends one chunk (<=100 messages) and returns a per-message result, aligned by
// index. Retries the whole chunk on transient failures with exponential backoff.
export const sendExpoChunk = async (
  messages: object[],
): Promise<SendResult[]> => {
  let lastReason = 'send failed';

  for (let attempt = 1; attempt <= MAX_SEND_ATTEMPTS; attempt++) {
    try {
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(messages),
      });

      if (response.ok) {
        const result = await response.json();
        const tickets = Array.isArray(result?.data) ? result.data : null;
        if (!tickets) {
          return messages.map(() => ({
            ok: false,
            reason: 'unexpected response shape',
          }));
        }

        return messages.map((_, index) => {
          const ticket = tickets[index];
          if (ticket?.status === 'ok') {
            return { ok: true, ticketId: ticket.id };
          }
          const errorCode = ticket?.details?.error;
          const reason = ticket?.message ?? errorCode ?? 'expo error';
          // A dead token: the app was uninstalled or the token expired. Terminal.
          return {
            ok: false,
            reason,
            unregistered: errorCode === 'DeviceNotRegistered',
          };
        });
      }

      // Non-2xx. Retry the transient ones (rate limit / server errors); other
      // statuses (e.g. 400) won't get better on retry, so fail fast.
      lastReason = `http ${response.status}`;
      // Drain the body so the socket can be reused.
      await response.text().catch(() => undefined);
      if (
        !RETRYABLE_STATUS.has(response.status) ||
        attempt === MAX_SEND_ATTEMPTS
      ) {
        return messages.map(() => ({ ok: false, reason: lastReason }));
      }

      const retryAfter = Number(response.headers.get('retry-after'));
      const wait =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : backoffDelay(attempt);
      await sleep(wait);
    } catch (error) {
      lastReason = error instanceof Error ? error.message : 'fetch failed';
      if (attempt === MAX_SEND_ATTEMPTS) {
        return messages.map(() => ({ ok: false, reason: lastReason }));
      }
      await sleep(backoffDelay(attempt));
    }
  }

  return messages.map(() => ({ ok: false, reason: lastReason }));
};

export type ReceiptResult = 'ok' | 'unregistered' | 'error' | 'pending';

// Delivery receipts, available once Expo handed the message to Apple/Google
// (usually within seconds). Ids missing from the answer are still 'pending'.
export const getExpoReceipts = async (
  ticketIds: string[],
): Promise<Map<string, ReceiptResult>> => {
  const results = new Map<string, ReceiptResult>();
  for (let i = 0; i < ticketIds.length; i += 1000) {
    const ids = ticketIds.slice(i, i + 1000);
    try {
      const response = await fetch(
        'https://exp.host/--/api/v2/push/getReceipts',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids }),
        },
      );
      if (!response.ok) {
        await response.text().catch(() => undefined);
        continue;
      }
      const receipts = (await response.json())?.data ?? {};
      for (const id of ids) {
        const receipt = receipts[id];
        if (!receipt) continue;
        results.set(
          id,
          receipt.status === 'ok'
            ? 'ok'
            : receipt.details?.error === 'DeviceNotRegistered'
              ? 'unregistered'
              : 'error',
        );
      }
    } catch (error) {
      console.error('[push:receipts] fetch failed', error);
    }
  }
  return results;
};
