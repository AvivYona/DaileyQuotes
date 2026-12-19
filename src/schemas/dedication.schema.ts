import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type DedicationDocument = Dedication & Document;

export const DEDICATION_KINDS = [
  'neshama',
  'refua',
  'hatzlacha',
  'zivug',
  'zchut',
  'bracha',
  'zera',
  'parnasa',
  'shalomBayit',
  'other',
] as const;
export type DedicationKind = (typeof DEDICATION_KINDS)[number];

export const DEDICATION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type DedicationStatus = (typeof DEDICATION_STATUSES)[number];

/**
 * One day of the app dedicated by someone: "the merit of the app today goes
 * to ...". Asked for on the site; the date is held while the request is
 * pending and taken once the admin approves it (after the payment arrived).
 */
@Schema({ collection: 'dedications', versionKey: false, timestamps: true })
export class Dedication {
  /** The day in Israel, YYYY-MM-DD. */
  @Prop({ required: true, index: true })
  date: string;

  @Prop({ required: true, enum: DEDICATION_KINDS })
  kind: DedicationKind;

  /** Who it is for, as it will be shown ("יוסף בן שרה"). For "other", the whole line. */
  @Prop({ required: true })
  names: string;

  /** The line the app shows: "לעילוי נשמת יוסף בן שרה". */
  @Prop({ required: true })
  text: string;

  /** Who asked: for the admin only, never shown or sent to the app. */
  @Prop({ required: true })
  requesterName: string;

  /** Optional since mail became the way back to them (older requests have only a phone). */
  @Prop()
  phone?: string;

  @Prop()
  email?: string;

  @Prop()
  note?: string;

  @Prop({ required: true, enum: DEDICATION_STATUSES, default: 'pending', index: true })
  status: DedicationStatus;

  @Prop()
  decidedAt?: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export const DedicationSchema = SchemaFactory.createForClass(Dedication);
