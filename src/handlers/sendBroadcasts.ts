import { ScheduledHandler } from 'aws-lambda';
import { processQueuedBroadcast } from '../push/broadcast';

// Sends the broadcasts the admin app queued (POST /admin/push/send with all).
// A broadcast to every device takes longer than API Gateway's 30s, so the API
// only queues it and this job, every minute, sends it.
export const handler: ScheduledHandler = async () => {
  try {
    const id = await processQueuedBroadcast();
    if (id) console.log(`[push:broadcast] finished ${id}`);
  } catch (error) {
    console.error('[push:broadcast] ERR', error);
  }
};
