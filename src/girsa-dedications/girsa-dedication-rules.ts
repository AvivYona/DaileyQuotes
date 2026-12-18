/**
 * The rules of Girsa's dedications, apart from the database so they can be
 * tested. The kinds and their wording are the Girsa app's
 * (Girsa/constants/strings.ts, dedicationLine) and its site's
 * (Girsa/public/dedicate.js): change them together.
 */
export const GIRSA_KINDS = [
  'refuah', 'neshama', 'hatzlacha', 'zivug', 'bracha', 'zera', 'zchut', 'parnasa', 'shalom_bayit', 'other',
] as const;
export type GirsaKind = (typeof GIRSA_KINDS)[number];
/** The kinds written as a name and a mother's name; "other" is the whole line in the giver's own words. */
export type GirsaNamedKind = Exclude<GirsaKind, 'other'>;
/** The longest own-words line: about as long as the longest named one, so it fits the app's strip. */
export const MAX_CUSTOM = 60;

/** A day can be asked for up to a week ahead. */
export const MAX_DAYS_AHEAD = 7;
/** A request waits this long for its payment; past it the day is free again. */
export const PENDING_HOLD_MS = 3 * 24 * 60 * 60 * 1000;
/** Requests one address may send in a day. */
export const MAX_REQUESTS_PER_DAY = 3;

export type GirsaInput =
  | { date: string; kind: GirsaNamedKind; gender: 'm' | 'f'; name: string; parent: string; contact: string }
  | { date: string; kind: 'other'; custom: string; contact: string };

/** The reason a request is refused: the site says it in Hebrew. */
export type GirsaRefusal = 'bad_date' | 'bad_kind' | 'bad_gender' | 'bad_name' | 'bad_parent' | 'bad_custom' | 'bad_contact';

export class GirsaRequestError extends Error {
  constructor(readonly code: GirsaRefusal) {
    super(code);
  }
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const NAME = /^[\p{L}\p{M}][\p{L}\p{M} '"׳״.\-]*$/u;
/** Own words: letters first, then letters, digits and the punctuation of a dedication; no links or markup. */
const CUSTOM = /^[\p{L}\p{M}][\p{L}\p{M}\d '"׳״.,:!()\-]*$/u;
const PHONE = /^\+?[\d\s\-()]{7,20}$/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,100}\.[^\s@]{2,20}$/;

/** Today in Israel, YYYY-MM-DD. */
export function israelToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function isRealDay(day: unknown): day is string {
  return typeof day === 'string' && DAY.test(day) && addDays(day, 0) === day;
}

/** A name as it will be shown: spaces tidied, 2 to 24 characters, letters first. */
export function cleanName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (s.length < 2 || s.length > 24 || !NAME.test(s)) return null;
  return s;
}

/** A line in the giver's own words: spaces tidied, 4 to MAX_CUSTOM characters. */
export function cleanCustom(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (s.length < 4 || s.length > MAX_CUSTOM || !CUSTOM.test(s)) return null;
  return s;
}

export function cleanContact(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (s.length > 120) return null;
  return PHONE.test(s) || EMAIL.test(s) ? s : null;
}

/** The request as the site sent it, checked: a day from yesterday (abroad) to a week ahead. */
export function parseGirsaRequest(body: unknown, today: string): GirsaInput {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const date = b.date;
  if (!isRealDay(date) || date < addDays(today, -1) || date > addDays(today, MAX_DAYS_AHEAD)) throw new GirsaRequestError('bad_date');
  if (typeof b.kind !== 'string' || !(GIRSA_KINDS as readonly string[]).includes(b.kind)) throw new GirsaRequestError('bad_kind');
  if (b.kind === 'other') {
    const custom = cleanCustom(b.text);
    if (!custom) throw new GirsaRequestError('bad_custom');
    const contact = cleanContact(b.contact);
    if (!contact) throw new GirsaRequestError('bad_contact');
    return { date, kind: 'other', custom, contact };
  }
  if (b.gender !== 'm' && b.gender !== 'f') throw new GirsaRequestError('bad_gender');
  const name = cleanName(b.name);
  if (!name) throw new GirsaRequestError('bad_name');
  const parent = cleanName(b.parent);
  if (!parent) throw new GirsaRequestError('bad_parent');
  const contact = cleanContact(b.contact);
  if (!contact) throw new GirsaRequestError('bad_contact');
  return { date, kind: b.kind as GirsaNamedKind, gender: b.gender, name, parent, contact };
}

/** The line in Hebrew, as the app shows it after "הלימוד היום מוקדש". */
export function girsaLine(kind: GirsaNamedKind, gender: 'm' | 'f', name: string, parent: string): string {
  const who = `${name} ${gender === 'f' ? 'בת' : 'בן'} ${parent}${kind === 'neshama' ? (gender === 'f' ? ' ע״ה' : ' ז״ל') : ''}`;
  switch (kind) {
    case 'refuah': return `לרפואה שלמה של ${who}`;
    case 'neshama': return `לעילוי נשמת ${who}`;
    case 'hatzlacha': return `להצלחת ${who}`;
    case 'zivug': return `לזיווג הגון ל${who}`;
    case 'bracha': return `לברכה ולשמירה של ${who}`;
    case 'zera': return `לזרע של קיימא ל${who}`;
    case 'zchut': return `לזכות ${who}`;
    case 'parnasa': return `לפרנסה טובה ל${who}`;
    case 'shalom_bayit': return `לשלום בית ל${who}`;
  }
}

/**
 * Whether a record keeps its day from being asked for: approved, or waiting
 * for its payment within the hold. Rejected, or unpaid past the hold, frees it.
 */
export function holdsDay(rec: { status?: unknown; createdAt?: unknown } | null | undefined, now: number): boolean {
  if (!rec) return false;
  if (rec.status === 'approved') return true;
  if (rec.status !== 'pending') return false;
  const at = rec.createdAt instanceof Date ? rec.createdAt.getTime() : typeof rec.createdAt === 'string' ? Date.parse(rec.createdAt) : 0;
  return now - at < PENDING_HOLD_MS;
}

/**
 * An admin's edit of a dedication, checked. A named one keeps its kind and is
 * edited by its gender, name and parent (any of them; the rest stay), and its
 * line is worded again, so the app and the admin list agree. "other" is edited
 * by its whole line.
 */
export function parseGirsaEdit(
  current: { kind: string; gender?: unknown; name?: unknown; parent?: unknown },
  body: unknown,
): { gender: 'm' | 'f'; name: string; parent: string; text: string } | { text: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  if (current.kind === 'other') {
    const text = cleanCustom(b.text);
    if (!text) throw new GirsaRequestError('bad_custom');
    return { text };
  }
  if (!(GIRSA_KINDS as readonly string[]).includes(current.kind)) throw new GirsaRequestError('bad_kind');
  const gender = b.gender ?? current.gender;
  if (gender !== 'm' && gender !== 'f') throw new GirsaRequestError('bad_gender');
  const name = cleanName(b.name ?? current.name);
  if (!name) throw new GirsaRequestError('bad_name');
  const parent = cleanName(b.parent ?? current.parent);
  if (!parent) throw new GirsaRequestError('bad_parent');
  return { gender, name, parent, text: girsaLine(current.kind as GirsaNamedKind, gender, name, parent) };
}
