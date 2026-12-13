import { expect, test } from 'vitest';
import {
  isSlotBookable,
  londonBusinessDate,
  londonLocalTimeToUtc,
} from '../src/modules/fulfilment/schedule.shared';

test('London wall times map to the correct winter and summer UTC instants', () => {
  expect(londonLocalTimeToUtc('2026-01-15', '10:00').toISOString()).toBe(
    '2026-01-15T10:00:00.000Z',
  );
  expect(londonLocalTimeToUtc('2026-07-15', '10:00').toISOString()).toBe(
    '2026-07-15T09:00:00.000Z',
  );
});

test('nonexistent and ambiguous local times are rejected at clock changes', () => {
  expect(() => londonLocalTimeToUtc('2026-03-29', '01:30')).toThrow(
    'does not exist',
  );
  expect(() => londonLocalTimeToUtc('2026-10-25', '01:30')).toThrow(
    'occurs twice',
  );
  expect(londonLocalTimeToUtc('2026-10-25', '02:30').toISOString()).toBe(
    '2026-10-25T02:30:00.000Z',
  );
});

test('business dates and booking boundaries use Europe/London calendar days', () => {
  expect(londonBusinessDate(new Date('2026-07-14T23:30:00.000Z'))).toBe(
    '2026-07-15',
  );
  const now = new Date('2026-06-01T09:00:00.000Z');
  const slot = {
    businessDate: '2026-06-02',
    localStart: '10:00',
    localEnd: '11:00',
    startsAt: new Date('2026-06-02T09:00:00.000Z'),
    endsAt: new Date('2026-06-02T10:00:00.000Z'),
    capacity: 2,
    reservedCount: 0,
  };
  const policy = {
    minimumNoticeMinutes: 1440,
    bookingCutoffMinutes: 120,
    maximumDaysAhead: 30,
  };
  expect(isSlotBookable(slot, policy, now)).toBe(true);
  expect(
    isSlotBookable(slot, { ...policy, minimumNoticeMinutes: 1441 }, now),
  ).toBe(false);
  expect(isSlotBookable(slot, policy, now, ['2026-06-02'])).toBe(false);
  expect(isSlotBookable({ ...slot, reservedCount: 2 }, policy, now)).toBe(
    false,
  );
});
