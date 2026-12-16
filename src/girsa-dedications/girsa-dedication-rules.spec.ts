import { MAX_DAYS_AHEAD, PENDING_HOLD_MS, GirsaRequestError, addDays, cleanContact, cleanName, girsaLine, holdsDay, parseGirsaRequest } from './girsa-dedication-rules';

const today = '2026-12-16';
const good = { date: '2026-12-20', kind: 'refuah', gender: 'f', name: ' שרה  ', parent: 'רחל', contact: '050-1234567' };

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof GirsaRequestError ? e.code : 'other';
  }
  return null;
};

describe('Girsa dedications', () => {
  it('accepts a good request and tidies its names', () => {
    expect(parseGirsaRequest(good, today)).toEqual({ date: '2026-12-20', kind: 'refuah', gender: 'f', name: 'שרה', parent: 'רחל', contact: '050-1234567' });
  });

  it('takes a day from yesterday to a week ahead, and a real one', () => {
    expect(code(() => parseGirsaRequest({ ...good, date: '2026-12-15' }, today))).toBeNull();
    expect(code(() => parseGirsaRequest({ ...good, date: '2026-12-14' }, today))).toBe('bad_date');
    expect(code(() => parseGirsaRequest({ ...good, date: addDays(today, MAX_DAYS_AHEAD) }, today))).toBeNull();
    expect(code(() => parseGirsaRequest({ ...good, date: addDays(today, MAX_DAYS_AHEAD + 1) }, today))).toBe('bad_date');
    expect(code(() => parseGirsaRequest({ ...good, date: '2026-02-30' }, today))).toBe('bad_date');
  });

  it('takes only the listed kinds, בן or בת, and names of letters', () => {
    expect(code(() => parseGirsaRequest({ ...good, kind: 'x' }, today))).toBe('bad_kind');
    expect(code(() => parseGirsaRequest({ ...good, gender: 'x' }, today))).toBe('bad_gender');
    expect(cleanName('אֱלִיָּהוּ')).toBe('אֱלִיָּהוּ');
    expect(cleanName('http://spam.example')).toBeNull();
    expect(cleanName('א')).toBeNull();
    expect(code(() => parseGirsaRequest({ ...good, parent: '' }, today))).toBe('bad_parent');
  });

  it('needs a phone or an email', () => {
    expect(cleanContact('+972 50-123-4567')).toBe('+972 50-123-4567');
    expect(cleanContact('a@b.co')).toBe('a@b.co');
    expect(cleanContact('call me')).toBeNull();
  });

  it('words the line as the app does', () => {
    expect(girsaLine('refuah', 'f', 'שרה', 'רחל')).toBe('לרפואה שלמה של שרה בת רחל');
    expect(girsaLine('neshama', 'm', 'יוסף', 'לאה')).toBe('לעילוי נשמת יוסף בן לאה ז״ל');
    expect(girsaLine('zivug', 'm', 'דוד', 'אסתר')).toBe('לזיווג הגון לדוד בן אסתר');
  });

  it('holds a day when approved or waiting within the hold', () => {
    const now = Date.UTC(2026, 11, 16);
    expect(holdsDay(null, now)).toBe(false);
    expect(holdsDay({ status: 'approved' }, now)).toBe(true);
    expect(holdsDay({ status: 'pending', createdAt: new Date(now - 1000) }, now)).toBe(true);
    expect(holdsDay({ status: 'pending', createdAt: new Date(now - PENDING_HOLD_MS - 1) }, now)).toBe(false);
    expect(holdsDay({ status: 'rejected', createdAt: new Date(now) }, now)).toBe(false);
  });
});
