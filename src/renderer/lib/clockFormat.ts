// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/**
 * A day of the month with its English ordinal suffix.
 * @param day The day of the month, 1–31.
 * @returns The day and suffix, e.g. `'1st'`, `'12th'`, `'23rd'`.
 */
export function ordinalDay(day: number): string {
  // 11th, 12th and 13th break the 1st/2nd/3rd rule their last digit would suggest.
  const lastTwo = day % 100;
  if (lastTwo >= 11 && lastTwo <= 13) {
    return `${day}th`;
  }
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

/**
 * The clock's date line, in the computer's own time zone.
 * @param date The moment to show.
 * @returns The weekday, month and ordinal day, e.g. `'Monday, October 19th'`.
 */
export function formatClockDate(date: Date): string {
  return `${WEEKDAYS[date.getDay()]}, ${MONTHS[date.getMonth()]} ${ordinalDay(date.getDate())}`;
}

/**
 * The clock's time line: 24-hour (military) time in the computer's own time zone.
 * @param date The moment to show.
 * @returns Hours, minutes and seconds, each zero-padded, e.g. `'09:05:07'` or `'21:40:59'`.
 */
export function formatClockTime(date: Date, { hour24 = true, seconds = true }: { hour24?: boolean; seconds?: boolean } = {}): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  const rest = `${pad(date.getMinutes())}${seconds ? `:${pad(date.getSeconds())}` : ''}`;
  if (hour24) {
    return `${pad(date.getHours())}:${rest}`;
  }
  // Settings → Layout → Clock: the 12-hour clock, "2:05 PM".
  const hours = date.getHours() % 12 || 12;
  return `${hours}:${rest} ${date.getHours() < 12 ? 'AM' : 'PM'}`;
}

/**
 * The time zone's short name, shown after the time: `EDT`, `PST`, `UTC`. Taken
 * from US English, which has abbreviations for the US zones and UTC; a zone it
 * names no abbreviation for reads as its offset instead (`GMT+2`). Follows
 * daylight saving, since it is worked out for the moment given.
 * @param date The moment to show.
 * @param timeZone An IANA zone to use instead of the computer's own, for tests.
 * @returns The abbreviation, or `''` if there is none.
 */
export function formatClockTimeZone(date: Date, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short', ...(timeZone ? { timeZone } : {}) }).formatToParts(date);
  return parts.find((part) => part.type === 'timeZoneName')?.value ?? '';
}

/**
 * How long until the shown time next changes, so the clock wakes exactly then
 * rather than polling.
 * @param date The moment now.
 * @returns Milliseconds until the start of the next second, from 1 to 1000.
 */
export function msUntilNextSecond(date: Date): number {
  return 1000 - date.getMilliseconds();
}
