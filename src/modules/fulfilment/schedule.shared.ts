export const fulfilmentTimeZone = 'Europe/London';

export type LocalSlot = {
  businessDate: string;
  localStart: string;
  localEnd: string;
};

export type SchedulePolicy = {
  minimumNoticeMinutes: number;
  bookingCutoffMinutes: number;
  maximumDaysAhead: number;
};

export type ScheduledSlot = LocalSlot & {
  startsAt: Date;
  endsAt: Date;
  capacity: number;
  reservedCount: number;
};

const formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: fulfilmentTimeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

type Parts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function partsAt(instant: Date): Parts {
  const parts = Object.fromEntries(
    formatter
      .formatToParts(instant)
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, Number(value)]),
  ) as Parts;
  return parts;
}

function parseLocal(date: string, time: string) {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!dateMatch || !timeMatch) return;
  const [, yearText, monthText, dayText] = dateMatch;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const wallClock = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(wallClock);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  )
    return;
  return { year, month, day, hour, minute, wallClock };
}

function offsetAt(instant: Date) {
  const minuteInstant = Math.floor(instant.getTime() / 60_000) * 60_000;
  const parts = partsAt(instant);
  const localAsUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return (localAsUtc - minuteInstant) / 60_000;
}

export function londonLocalTimeToUtc(date: string, time: string): Date {
  const local = parseLocal(date, time);
  if (!local) throw new Error('Enter a valid London local date and time.');

  const offsets = new Set<number>();
  for (const hours of [-36, -24, -12, 0, 12, 24, 36]) {
    offsets.add(offsetAt(new Date(local.wallClock + hours * 60 * 60_000)));
  }
  const candidates = [...offsets]
    .map((offset) => new Date(local.wallClock - offset * 60_000))
    .filter((candidate) => {
      const actual = partsAt(candidate);
      return (
        actual.year === local.year &&
        actual.month === local.month &&
        actual.day === local.day &&
        actual.hour === local.hour &&
        actual.minute === local.minute
      );
    });

  if (candidates.length === 0)
    throw new Error(
      'That local time does not exist because the clocks change.',
    );
  if (candidates.length > 1)
    throw new Error('That local time occurs twice because the clocks change.');
  return candidates[0]!;
}

export function londonBusinessDate(instant: Date) {
  const parts = partsAt(instant);
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

function dateNumber(date: string) {
  const local = parseLocal(date, '12:00');
  if (!local) throw new Error('Enter a valid business date.');
  return Date.UTC(local.year, local.month - 1, local.day);
}

export function isSlotBookable(
  slot: ScheduledSlot,
  policy: SchedulePolicy,
  now: Date,
  blackoutDates: readonly string[] = [],
) {
  if (slot.reservedCount >= slot.capacity) return false;
  if (blackoutDates.includes(slot.businessDate)) return false;
  if (slot.startsAt.getTime() <= now.getTime()) return false;
  const today = londonBusinessDate(now);
  const daysAhead =
    (dateNumber(slot.businessDate) - dateNumber(today)) / 86_400_000;
  if (daysAhead < 0 || daysAhead > policy.maximumDaysAhead) return false;
  if (
    slot.startsAt.getTime() <
    now.getTime() + policy.minimumNoticeMinutes * 60_000
  )
    return false;
  if (
    slot.startsAt.getTime() <
    now.getTime() + policy.bookingCutoffMinutes * 60_000
  )
    return false;
  return true;
}
