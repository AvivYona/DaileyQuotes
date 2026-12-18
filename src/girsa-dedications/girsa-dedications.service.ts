import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { formatDedicationDay, notifyAdmin } from '../push/admin-notify';
import { GirsaDedication, GirsaDedicationDocument } from '../schemas/girsa-dedication.schema';
import {
  GirsaRefusal,
  GirsaRequestError,
  MAX_CUSTOM,
  MAX_DAYS_AHEAD,
  MAX_REQUESTS_PER_DAY,
  PENDING_HOLD_MS,
  addDays,
  girsaLine,
  holdsDay,
  isRealDay,
  israelToday,
  parseGirsaEdit,
  parseGirsaRequest,
} from './girsa-dedication-rules';

/** The admin app shows these as they are. */
const EDIT_REFUSAL: Record<GirsaRefusal, string> = {
  bad_date: 'תאריך לא תקין',
  bad_kind: 'סוג ההקדשה לא תקין',
  bad_gender: 'צריך לבחור בן או בת',
  bad_name: 'השם לא תקין (2–24 אותיות)',
  bad_parent: 'שם ההורה לא תקין (2–24 אותיות)',
  bad_custom: `הנוסח לא תקין (4–${MAX_CUSTOM} תווים, אותיות וסימני פיסוק בלבד)`,
  bad_contact: 'פרטי הקשר לא תקינים',
};

@Injectable()
export class GirsaDedicationsService {
  constructor(
    @InjectModel(GirsaDedication.name)
    private model: Model<GirsaDedicationDocument>,
  ) {}

  /** Records that may hold their day: approved, or pending and recent. */
  private holdingFilter() {
    return {
      $or: [{ status: 'approved' }, { status: 'pending', createdAt: { $gt: new Date(Date.now() - PENDING_HOLD_MS) } }],
    };
  }

  /** The days taken or held, from yesterday to a week ahead. Nothing of who. */
  async calendar() {
    const today = israelToday();
    const found = await this.model
      .find({ date: { $gte: addDays(today, -1), $lte: addDays(today, MAX_DAYS_AHEAD) }, ...this.holdingFilter() }, { date: 1 })
      .lean()
      .exec();
    return { today, last: addDays(today, MAX_DAYS_AHEAD), taken: [...new Set(found.map((d) => d.date))].sort() };
  }

  /** A day's approved dedication for the app, without the contact. */
  async ofDay(date: unknown) {
    const day = isRealDay(date) ? date : israelToday();
    const found = await this.model.findOne({ date: day, status: 'approved' }, { kind: 1, gender: 1, name: 1, parent: 1, text: 1 }).lean().exec();
    if (!found) return { date: day, dedication: null };
    // "other" is the giver's own line; the rest the app words itself, in its language (an app that does not know a
    // kind yet shows nothing for it, never a wrong line)
    return {
      date: day,
      dedication:
        found.kind === 'other' ? { kind: found.kind, text: found.text }
        : { kind: found.kind, gender: found.gender, name: found.name, parent: found.parent },
    };
  }

  async request(body: unknown, address: string) {
    const today = israelToday();
    let input;
    try {
      input = parseGirsaRequest(body, today);
    } catch (e) {
      if (e instanceof GirsaRequestError) throw new BadRequestException(e.code);
      throw e;
    }
    const ipHash = createHash('sha256').update(`${address}|${today}`).digest('hex').slice(0, 32);
    const sent = await this.model.countDocuments({ ipHash, createdAt: { $gt: new Date(Date.now() - 24 * 60 * 60 * 1000) } }).exec();
    if (sent >= MAX_REQUESTS_PER_DAY) throw new HttpException('too_many', 429);
    const current = await this.model.find({ date: input.date, ...this.holdingFilter() }).lean().exec();
    if (current.some((d) => holdsDay(d, Date.now()))) throw new ConflictException('taken');
    const record =
      input.kind === 'other' ?
        { date: input.date, kind: input.kind, text: input.custom, contact: input.contact }
      : { ...input, text: girsaLine(input.kind, input.gender, input.name, input.parent) };
    await this.model.create({ ...record, ipHash, status: 'pending' });
    await notifyAdmin('בקשת הקדשה חדשה בגירסא 📖', `${formatDedicationDay(input.date)}: ${record.text}`, {
      topic: 'girsa-dedication-request',
    });
    return { ok: true, date: input.date };
  }

  // ------------------------------------------------------------ admin

  /** pending: waiting for approval (newest first); upcoming: approved from today; all: everything. */
  async list(scope: unknown) {
    const today = israelToday();
    const filter =
      scope === 'upcoming' ? { status: 'approved', date: { $gte: today } }
      : scope === 'all' ? {}
      : { status: 'pending' };
    const sort: Record<string, 1 | -1> = scope === 'upcoming' || scope === 'all' ? { date: 1 } : { createdAt: -1 };
    const items = await this.model.find(filter, { ipHash: 0 }).sort(sort).limit(500).lean().exec();
    const now = Date.now();
    return items.map((item) => ({
      ...item,
      id: String(item._id),
      /** Pending past its day, or unpaid past the hold: the day is free again. */
      expired: item.status === 'pending' && (item.date < today || !holdsDay(item, now)),
    }));
  }

  async approve(id: string) {
    const item = await this.model.findById(id).exec();
    if (!item) throw new NotFoundException('לא נמצא');
    const other = await this.model.exists({ _id: { $ne: item._id }, date: item.date, status: 'approved' });
    if (other) throw new ConflictException('כבר יש הקדשה מאושרת לתאריך הזה');
    item.status = 'approved';
    item.decidedAt = new Date();
    await item.save();
    return { ok: true };
  }

  /** An admin's fix of the line (a typo, a name): approved or not, it keeps its day and status. */
  async update(id: string, body: unknown) {
    const item = await this.model.findById(id).exec();
    if (!item) throw new NotFoundException('לא נמצא');
    let changes;
    try {
      changes = parseGirsaEdit(item, body);
    } catch (e) {
      if (e instanceof GirsaRequestError) throw new BadRequestException(EDIT_REFUSAL[e.code]);
      throw e;
    }
    item.set(changes);
    await item.save();
    return { ok: true, text: item.text };
  }

  async reject(id: string) {
    const item = await this.model.findByIdAndUpdate(id, { status: 'rejected', decidedAt: new Date() }, { new: true }).exec();
    if (!item) throw new NotFoundException('לא נמצא');
    return { ok: true };
  }
}
