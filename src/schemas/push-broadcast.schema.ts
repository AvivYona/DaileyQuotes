import mongoose, { Document, Model, Schema } from 'mongoose';

/**
 * queued: waiting for the sendBroadcasts job (it runs every minute, and holds
 *   off on Shabbat and Yom Tov).
 * sending: being sent now.
 * done / failed: finished. A one-device send is done or failed right away.
 * cancelled: taken back by the admin while still queued.
 */
export const PUSH_BROADCAST_STATUSES = [
  'queued',
  'sending',
  'done',
  'failed',
  'cancelled',
] as const;
export type PushBroadcastStatus = (typeof PUSH_BROADCAST_STATUSES)[number];

/** A push the admin sent: to every device, or to one token. */
export interface PushBroadcastDocument extends Document {
  title: string;
  body: string;
  target: 'all' | 'one';
  /** For target 'one'. */
  to?: string;
  status: PushBroadcastStatus;
  /** Devices it went to (once sending started). */
  total?: number;
  /** Accepted by Expo. */
  sent?: number;
  /** Refused by Expo when sending. */
  failed?: number;
  /** Receipts: delivered to Apple/Google. */
  delivered?: number;
  /** Tokens Expo said are dead (app removed); deleted from device_push_settings. */
  unregistered?: number;
  error?: string;
  startedAt?: Date;
  finishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const PushBroadcastSchema = new Schema<PushBroadcastDocument>(
  {
    title: { type: String, required: true },
    body: { type: String, required: true },
    target: { type: String, required: true, enum: ['all', 'one'] },
    to: { type: String },
    status: {
      type: String,
      required: true,
      enum: PUSH_BROADCAST_STATUSES,
      default: 'queued',
      index: true,
    },
    total: { type: Number },
    sent: { type: Number },
    failed: { type: Number },
    delivered: { type: Number },
    unregistered: { type: Number },
    error: { type: String },
    startedAt: { type: Date },
    finishedAt: { type: Date },
  },
  { collection: 'push_broadcasts', versionKey: false, timestamps: true },
);

export const PUSH_BROADCAST_MODEL = 'PushBroadcast';

/** For the Lambda handlers, outside Nest. */
export const getPushBroadcastModel = (): Model<PushBroadcastDocument> =>
  (mongoose.models[PUSH_BROADCAST_MODEL] as
    | Model<PushBroadcastDocument>
    | undefined) ||
  mongoose.model<PushBroadcastDocument>(
    PUSH_BROADCAST_MODEL,
    PushBroadcastSchema,
  );
