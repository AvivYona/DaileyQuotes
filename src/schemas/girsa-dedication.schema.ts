import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { GIRSA_KINDS, type GirsaKind } from '../girsa-dedications/girsa-dedication-rules';

export type GirsaDedicationDocument = GirsaDedication & Document;

export const GIRSA_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type GirsaStatus = (typeof GIRSA_STATUSES)[number];

/**
 * One day of Girsa's learning dedicated by someone: the Girsa app shows it on
 * its home screen that day ("הלימוד היום מוקדש לרפואה שלמה של..."). Asked for
 * on Girsa's site (girsa-3d6bf.web.app/dedicate), approved in the admin app
 * once the payment arrived. Apart from Emuna's dedications (a different app,
 * different kinds and wording).
 */
@Schema({ collection: 'girsa_dedications', versionKey: false, timestamps: true })
export class GirsaDedication {
  /** The day, YYYY-MM-DD. */
  @Prop({ required: true, index: true })
  date: string;

  @Prop({ required: true, enum: GIRSA_KINDS })
  kind: GirsaKind;

  /** בן or בת. None for "other", written in the giver's own words. */
  @Prop({ enum: ['m', 'f'] })
  gender?: 'm' | 'f';

  @Prop()
  name?: string;

  /** The mother's name. */
  @Prop()
  parent?: string;

  /** The Hebrew line, for the admin app (the Girsa app builds its own, in its language, except for "other": this). */
  @Prop({ required: true })
  text: string;

  /** A phone or an email: for the admin only, never sent to the app. */
  @Prop({ required: true })
  contact: string;

  /** A one-way hash of the sender's address and day, to cap requests. Never the address. */
  @Prop({ index: true })
  ipHash?: string;

  @Prop({ required: true, enum: GIRSA_STATUSES, default: 'pending', index: true })
  status: GirsaStatus;

  @Prop()
  decidedAt?: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export const GirsaDedicationSchema = SchemaFactory.createForClass(GirsaDedication);
