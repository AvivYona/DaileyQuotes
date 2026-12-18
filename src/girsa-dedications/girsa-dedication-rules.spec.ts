import { MAX_CUSTOM, MAX_DAYS_AHEAD, cleanCustom, PENDING_HOLD_MS, GirsaRequestError, addDays, cleanContact, cleanName, girsaLine, holdsDay, parseGirsaEdit, parseGirsaRequest } from './girsa-dedication-rules';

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

  it('words the new kinds as Emuna does', () => {
    expect(girsaLine('zchut', 'm', 'משה', 'שרה')).toBe('לזכות משה בן שרה');
    expect(girsaLine('parnasa', 'f', 'רחל', 'לאה')).toBe('לפרנסה טובה לרחל בת לאה');
    expect(girsaLine('shalom_bayit', 'm', 'דוד', 'חנה')).toBe('לשלום בית לדוד בן חנה');
  });

  it('takes a line in the giver\'s own words, without names, and only plain words', () => {
    const own = parseGirsaRequest({ date: today, kind: 'other', text: '  לזכות  כל עם ישראל, בכל מקום ', contact: 'a@b.co', name: 'x' }, today);
    expect(own).toEqual({ date: today, kind: 'other', custom: 'לזכות כל עם ישראל, בכל מקום', contact: 'a@b.co' });
    const bad = (text: unknown) => () => parseGirsaRequest({ date: today, kind: 'other', text, contact: 'a@b.co' }, today);
    expect(bad('אב')).toThrow(new GirsaRequestError('bad_custom'));
    expect(bad('א'.repeat(MAX_CUSTOM + 1))).toThrow(new GirsaRequestError('bad_custom'));
    expect(bad('ראו https://x.co')).toThrow(new GirsaRequestError('bad_custom'));
    expect(bad('<b>שלום</b>')).toThrow(new GirsaRequestError('bad_custom'));
    expect(bad(undefined)).toThrow(new GirsaRequestError('bad_custom'));
    expect(cleanCustom('לעילוי נשמת הרב (זצ"ל)')).toBe('לעילוי נשמת הרב (זצ"ל)');
  });
});

describe('Girsa dedication edits', () => {
  const named = { kind: 'refuah', gender: 'm', name: 'משה', parent: 'שרה' };

  it('rewords a named one from its new name, keeping what was not sent', () => {
    expect(parseGirsaEdit(named, { name: ' משה  חיים ' })).toEqual({
      gender: 'm',
      name: 'משה חיים',
      parent: 'שרה',
      text: 'לרפואה שלמה של משה חיים בן שרה',
    });
    expect(parseGirsaEdit(named, { gender: 'f', name: 'רבקה' })).toMatchObject({ text: 'לרפואה שלמה של רבקה בת שרה' });
  });

  it('refuses a bad name, parent or gender', () => {
    expect(code(() => parseGirsaEdit(named, { name: 'א' }))).toBe('bad_name');
    expect(code(() => parseGirsaEdit(named, { parent: 'https://x.co' }))).toBe('bad_parent');
    expect(code(() => parseGirsaEdit(named, { gender: 'x' }))).toBe('bad_gender');
  });

  it('edits the whole line of an "other" one', () => {
    expect(parseGirsaEdit({ kind: 'other' }, { text: ' לזכות  כל עם ישראל ' })).toEqual({ text: 'לזכות כל עם ישראל' });
    expect(code(() => parseGirsaEdit({ kind: 'other' }, { text: 'x'.repeat(MAX_CUSTOM + 1) }))).toBe('bad_custom');
    expect(code(() => parseGirsaEdit({ kind: 'other' }, {}))).toBe('bad_custom');
  });
});
