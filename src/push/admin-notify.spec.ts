/* eslint-disable @typescript-eslint/no-explicit-any */
const isShabbatOrYomTov = jest.fn().mockResolvedValue(null);
jest.mock('../common/shabbat-restriction', () => ({
  isShabbatOrYomTov: (...args: any[]) => isShabbatOrYomTov(...args),
}));
const sendExpoChunk = jest.fn();
jest.mock('./expo', () => ({
  ...jest.requireActual('./expo'),
  sendExpoChunk: (...args: any[]) => sendExpoChunk(...args),
}));

let pushTokens: unknown = [];
jest.mock('../database/connection', () => ({
  connectToDatabase: jest.fn(async () => ({
    connection: { db: { collection: () => ({ findOne: async () => ({ key: 'admin', pushTokens }) }) } },
  })),
}));

import { formatDedicationDay, notifyAdmin } from './admin-notify';

const TOKEN = 'ExponentPushToken[admin]';

beforeEach(() => {
  jest.clearAllMocks();
  isShabbatOrYomTov.mockResolvedValue(null);
  sendExpoChunk.mockResolvedValue([{ ok: true }]);
  pushTokens = [` ${TOKEN} `, 'not-a-token'];
});

it('pushes to the admin tokens, skipping malformed ones', async () => {
  await notifyAdmin('כותרת', 'תוכן', { topic: 't' });
  expect(sendExpoChunk).toHaveBeenCalledWith([
    expect.objectContaining({ to: TOKEN, title: 'כותרת', body: 'תוכן', data: { kind: 'admin', topic: 't' } }),
  ]);
});

it('sends nothing without tokens', async () => {
  pushTokens = undefined;
  await notifyAdmin('כותרת', 'תוכן');
  expect(sendExpoChunk).not.toHaveBeenCalled();
});

it('sends nothing on Shabbat', async () => {
  isShabbatOrYomTov.mockResolvedValue({ title: 'שבת' });
  await notifyAdmin('כותרת', 'תוכן');
  expect(sendExpoChunk).not.toHaveBeenCalled();
});

it('never throws', async () => {
  sendExpoChunk.mockRejectedValue(new Error('boom'));
  await expect(notifyAdmin('כותרת', 'תוכן')).resolves.toBeUndefined();
});

it('formats the day', () => {
  expect(formatDedicationDay('2026-12-17')).toBe('יום חמישי 17.12');
});
