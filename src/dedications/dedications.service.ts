import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { formatDedicationDay, notifyAdmin } from '../push/admin-notify';
import { Model } from 'mongoose';
import {
  DEDICATION_KINDS,
  Dedication,
  DedicationDocument,
  DedicationKind,
} from '../schemas/dedication.schema';

/** A date can be asked for up to a week ahead. */
export const MAX_DAYS_AHEAD = 7;
const MAX_RANGE_DAYS = 31;
/** The whole line shown in the app, prefix included: longer would be cut on the home screen's button. */
export const MAX_TEXT = 38;

/**
 * What comes before the name, with how it joins: most take a space ("לרפואת משה"),
 * the ones ending in ל join the name directly ("לשלום בית למשה").
 */
const PREFIX: Record<DedicationKind, string> = {
  neshama: 'לעילוי נשמת ',
  refua: 'לרפואת ',
  hatzlacha: 'להצלחת ',
  zivug: 'לזיווג הגון של ',
  zchut: 'לזכות ',
  bracha: 'לברכה והצלחה ל',
  zera: 'לזרע של קיימא ל',
  parnasa: 'לפרנסה טובה ל',
  shalomBayit: 'לשלום בית ל',
  other: '',
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Today in Israel, YYYY-MM-DD. */
export function israelToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isRealDate(date: unknown): date is string {
  if (typeof date !== 'string' || !DATE.test(date)) return false;
  const d = new Date(`${date}T12:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

/** Trimmed, single-spaced, without markup characters; undefined when empty. */
/** Yom tov in Israel, by Hebrew month and day: the app is closed then, as on Shabbat. */
const YOM_TOV: Record<string, number[]> = { Tishri: [1, 2, 10, 15, 22], Nisan: [15, 21], Sivan: [6] };
const hebrewParts = new Intl.DateTimeFormat('en-u-ca-hebrew', { timeZone: 'UTC', day: 'numeric', month: 'long' });

function isClosed(date: string): boolean {
  const d = new Date(`${date}T12:00:00Z`);
  if (d.getUTCDay() === 6) return true;
  const parts = hebrewParts.formatToParts(d);
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  const day = Number(parts.find((p) => p.type === 'day')?.value);
  return (YOM_TOV[month] ?? []).includes(day);
}

/** Closed all day and the next too (Rosh Hashana's first day, a chag on Friday): no one would see it. */
function unseen(date: string): boolean {
  return isClosed(date) && isClosed(addDays(date, 1));
}

function clean(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/[<>{}]/g, '').replace(/\s+/g, ' ').trim();
  if (!text) return undefined;
  return text.slice(0, max);
}

export type DedicationRequest = {
  date?: unknown;
  kind?: unknown;
  names?: unknown;
  requesterName?: unknown;
  phone?: unknown;
  email?: unknown;
  note?: unknown;
  /** A field people never see on the site: filled in only by bots. */
  company?: unknown;
};

@Injectable()
export class DedicationsService {
  constructor(
    @InjectModel(Dedication.name)
    private model: Model<DedicationDocument>,
  ) {}

  /**
   * Approved, or still waiting for approval: a request holds its date until the
   * day itself (or until it is rejected), while the payment is on its way.
   */
  private activeFilter() {
    return { status: { $in: ['approved', 'pending'] } };
  }

  /** Which days between from and to are taken or held. Nothing personal. */
  async calendar(from: unknown, to: unknown) {
    const start = isRealDate(from) ? from : israelToday();
    let end = isRealDate(to) ? to : addDays(start, MAX_DAYS_AHEAD);
    if (end < start) throw new BadRequestException('to is before from');
    if (end > addDays(start, MAX_RANGE_DAYS)) end = addDays(start, MAX_RANGE_DAYS);
    const found = await this.model
      .find({ date: { $gte: start, $lte: end }, ...this.activeFilter() }, { date: 1, status: 1 })
      .lean()
      .exec();
    const days = new Map<string, 'taken' | 'held'>();
    for (const item of found) {
      if (item.status === 'approved') days.set(item.date, 'taken');
      else if (!days.has(item.date)) days.set(item.date, 'held');
    }
    const today = israelToday();
    return {
      from: start,
      to: end,
      today,
      /** The last day that can be asked for. */
      last: addDays(today, MAX_DAYS_AHEAD),
      days: [...days].map(([date, status]) => ({ date, status })).sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  /** The approved dedication of a day (default: today in Israel), for the app. */
  async ofDay(date: unknown) {
    const day = isRealDate(date) ? date : israelToday();
    const found = await this.model.findOne({ date: day, status: 'approved' }, { text: 1 }).lean().exec();
    return { date: day, text: found?.text ?? null };
  }

  async request(body: DedicationRequest) {
    if (clean(body.company, 100)) {
      // A bot: answer as if it worked, keep nothing.
      return { ok: true };
    }
    const date = body.date;
    if (!isRealDate(date)) throw new BadRequestException('תאריך לא תקין');
    const today = israelToday();
    if (date < today) throw new BadRequestException('התאריך כבר עבר');
    if (date > addDays(today, MAX_DAYS_AHEAD)) throw new BadRequestException('אפשר לשריין עד שבוע קדימה');
    if (unseen(date)) throw new BadRequestException('ביום הזה האפליקציה סגורה כל היום. בחרו יום אחר.');
    // "other" (free text) is no longer offered; it stays in the schema only for requests made before.
    const kind = DEDICATION_KINDS.includes(body.kind as DedicationKind) ? (body.kind as DedicationKind) : null;
    if (!kind || kind === 'other') throw new BadRequestException('סוג ההקדשה לא תקין');
    const names = clean(body.names, 200);
    if (!names) throw new BadRequestException('חסר למי ההקדשה');
    const text = PREFIX[kind] + names;
    if (text.length > MAX_TEXT) {
      throw new BadRequestException(`הנוסח ארוך מדי לאפליקציה (עד ${MAX_TEXT} תווים בכל השורה). נסו לקצר.`);
    }
    const requesterName = clean(body.requesterName, 40);
    if (!requesterName) throw new BadRequestException('חסר השם שלכם');
    // Mail is how we get back to them; the phone is optional.
    const email = clean(body.email, 80);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('כתובת המייל לא תקינה');
    const phone = clean(body.phone, 20);
    if (phone && !/^[0-9+\-\s()]{7,20}$/.test(phone)) throw new BadRequestException('מספר הטלפון לא תקין');
    const note = clean(body.note, 300);

    const taken = await this.model.exists({ date, ...this.activeFilter() });
    if (taken) throw new ConflictException('התאריך הזה כבר תפוס');

    const created = await this.model.create({
      date,
      kind,
      names,
      text,
      requesterName,
      phone,
      email,
      note,
      status: 'pending',
    });
    await notifyAdmin('בקשת הקדשה חדשה באמונה 🕯️', `${formatDedicationDay(date)}: ${text} · ${requesterName}`, {
      topic: 'dedication-request',
    });
    return { ok: true, id: String(created._id), date, text };
  }

  // ------------------------------------------------------------ admin

  /** pending: waiting for approval (newest first); upcoming: approved from today; all: everything. */
  async list(scope: unknown) {
    const today = israelToday();
    const filter =
      scope === 'upcoming' ? { status: 'approved', date: { $gte: today } }
      : scope === 'all' ? {}
      : { status: 'pending' };
    const sort: Record<string, 1 | -1> = scope === 'pending' || !scope ? { createdAt: -1 } : { date: 1 };
    const items = await this.model.find(filter).sort(sort).limit(500).lean().exec();
    return items.map((item) => ({
      ...item,
      id: String(item._id),
      /** A request still pending after its day has passed: nothing to approve any more. */
      expired: item.status === 'pending' && item.date < today,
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
    return item.toObject();
  }

  async reject(id: string) {
    const item = await this.model.findByIdAndUpdate(
      id,
      { status: 'rejected', decidedAt: new Date() },
      { new: true },
    ).exec();
    if (!item) throw new NotFoundException('לא נמצא');
    return item.toObject();
  }

  /** Fixes the line shown (a typo in a name). */
  async updateText(id: string, body: { text?: unknown }) {
    const text = clean(body.text, 200);
    if (!text) throw new BadRequestException('חסר נוסח');
    if (text.length > MAX_TEXT) throw new BadRequestException(`הנוסח ארוך מדי (עד ${MAX_TEXT} תווים)`);
    const item = await this.model.findByIdAndUpdate(id, { text }, { new: true }).exec();
    if (!item) throw new NotFoundException('לא נמצא');
    return item.toObject();
  }
}
