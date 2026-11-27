import { addDays, format, parseISO } from "date-fns";

export const DEFAULT_TIMEZONE = "Asia/Kolkata";
export const DEFAULT_DAY_START_HOUR = 6;

function partsInTimezone(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: Number(get("hour") === "24" ? "0" : get("hour")),
    minute: get("minute")
  };
}

export function dateKeyInTimezone(date: Date, timeZone = DEFAULT_TIMEZONE) {
  const parts = partsInTimezone(date, timeZone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function trackerDateKey(
  date = new Date(),
  timeZone = DEFAULT_TIMEZONE,
  dayStartHour = DEFAULT_DAY_START_HOUR
) {
  const parts = partsInTimezone(date, timeZone);
  const base = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), 12));
  if (parts.hour < dayStartHour) base.setUTCDate(base.getUTCDate() - 1);
  return base.toISOString().slice(0, 10);
}

export function dateFromKey(key: string) {
  return parseISO(`${key}T12:00:00`);
}

export function addDaysKey(key: string, days: number) {
  return format(addDays(dateFromKey(key), days), "yyyy-MM-dd");
}

export function formatDateKey(key: string, pattern = "EEE d") {
  return format(dateFromKey(key), pattern);
}

export function weekdayShort(key: string) {
  return format(dateFromKey(key), "EEE");
}

export function dayNumber(key: string) {
  return format(dateFromKey(key), "d");
}

export function longDate(key: string) {
  return format(dateFromKey(key), "EEEE, d MMMM");
}

export function monthLabel(key: string) {
  return format(dateFromKey(key), "MMMM");
}

export function monthMatrix(monthAnchor: string) {
  const anchor = dateFromKey(monthAnchor);
  const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12);
  const daysInMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
  const jsDay = firstOfMonth.getDay();
  // The reference calendar starts weeks on Sunday.
  const leading = jsDay;
  const cells: { key: string; inMonth: boolean; day: number }[] = [];
  for (let index = -leading; index < daysInMonth + (7 - ((leading + daysInMonth) % 7)) % 7; index += 1) {
    const date = new Date(firstOfMonth);
    date.setDate(1 + index);
    const key = format(date, "yyyy-MM-dd");
    cells.push({ key, inMonth: index >= 0 && index < daysInMonth, day: date.getDate() });
  }
  return cells;
}

export function weekEnding(todayKey: string, count = 7) {
  const result: string[] = [];
  for (let index = count - 1; index >= 0; index -= 1) result.push(addDaysKey(todayKey, -index));
  return result;
}

export function startOfWeekKey(key: string) {
  const date = dateFromKey(key);
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  return format(addDays(date, diff), "yyyy-MM-dd");
}

export function timeLabel(iso: string, timeZone = DEFAULT_TIMEZONE) {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone
  })
    .format(new Date(iso))
    .toLowerCase()
    .replace(/\s/g, " ");
}

export function relativeDateLabel(key: string, todayKey: string) {
  if (key === todayKey) return "Today";
  if (key === addDaysKey(todayKey, -1)) return "Yesterday";
  if (key === addDaysKey(todayKey, 1)) return "Tomorrow";
  return formatDateKey(key, "EEE, d MMM");
}

export function localDateToIso(key: string, time = "12:00") {
  return new Date(`${key}T${time}:00`).toISOString();
}

export function currentTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export const TIMEZONES = [
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Australia/Sydney",
  "UTC"
];
