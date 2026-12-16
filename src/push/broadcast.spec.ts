/* eslint-disable @typescript-eslint/no-explicit-any */
const isShabbatOrYomTov = jest.fn().mockResolvedValue(null);
jest.mock('../common/shabbat-restriction', () => ({
  isShabbatOrYomTov: (...args: any[]) => isShabbatOrYomTov(...args),
}));
jest.mock('../database/connection', () => ({
  connectToDatabase: jest.fn().mockResolvedValue(undefined),
}));

const listAllPushTokens = jest.fn();
const deletePushSettingsByTokens = jest.fn().mockResolvedValue(0);
jest.mock('./device-push-settings.service', () => ({
  listAllPushTokens: (...args: any[]) => listAllPushTokens(...args),
  deletePushSettingsByTokens: (...args: any[]) => deletePushSettingsByTokens(...args),
}));

const sendExpoChunk = jest.fn();
const getExpoReceipts = jest.fn();
jest.mock('./expo', () => ({
  ...jest.requireActual('./expo'),
  sendExpoChunk: (...args: any[]) => sendExpoChunk(...args),
  getExpoReceipts: (...args: any[]) => getExpoReceipts(...args),
  sleep: jest.fn().mockResolvedValue(undefined),
}));

const exec = (value?: unknown) => ({ exec: jest.fn().mockResolvedValue(value) });
const model = {
  updateMany: jest.fn(() => exec()),
  updateOne: jest.fn(() => exec()),
  findOneAndUpdate: jest.fn(),
};
jest.mock('../schemas/push-broadcast.schema', () => ({
  getPushBroadcastModel: () => model,
}));

import { processQueuedBroadcast } from './broadcast';

const broadcast = { _id: 'b1', title: 'כותרת', body: 'תוכן' };

beforeEach(() => {
  jest.clearAllMocks();
  isShabbatOrYomTov.mockResolvedValue(null);
});

it('waits on Shabbat without claiming anything', async () => {
  isShabbatOrYomTov.mockResolvedValue({ title: 'שבת' });
  expect(await processQueuedBroadcast()).toBeNull();
  expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  expect(sendExpoChunk).not.toHaveBeenCalled();
});

it('does nothing when no broadcast is queued', async () => {
  model.findOneAndUpdate.mockReturnValue(exec(null));
  expect(await processQueuedBroadcast()).toBeNull();
  expect(listAllPushTokens).not.toHaveBeenCalled();
});

it('sends to every token in chunks of 100, records counts and prunes dead tokens', async () => {
  model.findOneAndUpdate.mockReturnValue(exec(broadcast));
  const tokens = Array.from({ length: 150 }, (_, i) => `ExponentPushToken[t${i}]`);
  listAllPushTokens.mockResolvedValue(tokens);
  sendExpoChunk.mockImplementation(async (messages: any[]) =>
    messages.map((m) =>
      m.to === 'ExponentPushToken[t0]'
        ? { ok: false, unregistered: true }
        : { ok: true, ticketId: `ticket-${m.to}` },
    ),
  );
  getExpoReceipts.mockImplementation(async (ids: string[]) => {
    const map = new Map(ids.map((id) => [id, 'ok']));
    map.set('ticket-ExponentPushToken[t1]', 'unregistered');
    return map;
  });

  expect(await processQueuedBroadcast()).toBe('b1');

  expect(sendExpoChunk).toHaveBeenCalledTimes(2);
  const first = sendExpoChunk.mock.calls[0][0];
  expect(first).toHaveLength(100);
  expect(first[0]).toMatchObject({
    title: 'כותרת',
    body: 'תוכן',
    channelId: 'daily-quotes',
    data: { kind: 'announcement', topic: 'broadcast-b1' },
  });
  expect(deletePushSettingsByTokens).toHaveBeenCalledWith([
    'ExponentPushToken[t0]',
    'ExponentPushToken[t1]',
  ]);
  expect(model.updateOne).toHaveBeenLastCalledWith(
    { _id: 'b1' },
    expect.objectContaining({
      status: 'done',
      sent: 149,
      failed: 1,
      delivered: 148,
      unregistered: 2,
    }),
  );
});

it('marks the broadcast failed when sending throws', async () => {
  model.findOneAndUpdate.mockReturnValue(exec(broadcast));
  listAllPushTokens.mockRejectedValue(new Error('db down'));
  expect(await processQueuedBroadcast()).toBe('b1');
  expect(model.updateOne).toHaveBeenLastCalledWith(
    { _id: 'b1' },
    expect.objectContaining({ status: 'failed', error: 'db down' }),
  );
});
