import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { connectToDatabase } from '../database/connection';
import { isShabbatOrYomTov } from '../common/shabbat-restriction';
import { getPushBroadcastModel } from '../schemas/push-broadcast.schema';
import { countPushTokens, deletePushSettingsByTokens } from '../push/device-push-settings.service';
import { isExpoPushToken, sendExpoChunk } from '../push/expo';
import { buildAnnouncement } from '../push/broadcast';

const MAX_TITLE = 80;
const MAX_BODY = 300;

export type SendPushRequest = {
  title?: unknown;
  body?: unknown;
  /** One device's Expo push token. */
  to?: unknown;
  /** true to send to every device; required, so a missing token never means "everyone". */
  all?: unknown;
};

const text = (value: unknown, max: number, missing: string) => {
  if (typeof value !== 'string' || !value.trim()) throw new BadRequestException(missing);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new BadRequestException(`ארוך מדי (עד ${max} תווים)`);
  return trimmed;
};

const view = (item: any) => {
  const { _id, ...rest } = item;
  return { ...rest, id: String(_id) };
};

@Injectable()
export class PushBroadcastsService {
  private async model() {
    await connectToDatabase();
    return getPushBroadcastModel();
  }

  async deviceCount() {
    return { count: await countPushTokens() };
  }

  async list() {
    const model = await this.model();
    const items = await model.find().sort({ createdAt: -1 }).limit(30).lean().exec();
    return items.map(view);
  }

  /**
   * To one device: sent now, and the answer says whether Expo took it.
   * To everyone: queued; the sendBroadcasts job sends it within a minute
   * (after Shabbat or Yom Tov, if it is one now).
   */
  async send(request: SendPushRequest) {
    const title = text(request.title, MAX_TITLE, 'חסרה כותרת');
    const body = text(request.body, MAX_BODY, 'חסר תוכן');
    const model = await this.model();

    if (request.to !== undefined && request.to !== '') {
      const to = typeof request.to === 'string' ? request.to.trim() : request.to;
      if (!isExpoPushToken(to)) throw new BadRequestException('הטוקן לא תקין (ExponentPushToken[...])');
      const restriction = await isShabbatOrYomTov();
      if (restriction) throw new ConflictException(`לא שולחים הודעות ב${restriction.title}`);

      const created = await model.create({ title, body, target: 'one', to, status: 'sending', total: 1, startedAt: new Date() });
      const [result] = await sendExpoChunk([buildAnnouncement(to, title, body, String(created._id))]);
      if (result.unregistered) await deletePushSettingsByTokens([to]);
      const saved = await model
        .findByIdAndUpdate(
          created._id,
          {
            status: result.ok ? 'done' : 'failed',
            sent: result.ok ? 1 : 0,
            failed: result.ok ? 0 : 1,
            unregistered: result.unregistered ? 1 : 0,
            error: result.ok ? undefined : result.reason,
            finishedAt: new Date(),
          },
          { new: true },
        )
        .lean()
        .exec();
      return view(saved);
    }

    if (request.all !== true) throw new BadRequestException('חסר טוקן, או all: true לשליחה לכולם');
    const pending = await model.exists({ target: 'all', status: { $in: ['queued', 'sending'] } });
    if (pending) throw new ConflictException('יש כבר הודעה לכולם שממתינה או נשלחת עכשיו');
    const created = await model.create({ title, body, target: 'all', status: 'queued' });
    return view(created.toObject());
  }

  /** Takes back a broadcast that hasn't started sending. */
  async cancel(id: string) {
    const model = await this.model();
    const item = await model
      .findOneAndUpdate({ _id: id, status: 'queued' }, { status: 'cancelled', finishedAt: new Date() }, { new: true })
      .lean()
      .exec();
    if (item) return view(item);
    if (await model.exists({ _id: id })) throw new ConflictException('ההודעה כבר נשלחת או נשלחה');
    throw new NotFoundException('לא נמצא');
  }
}
