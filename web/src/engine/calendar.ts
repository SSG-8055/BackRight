/** When each planned post goes out, and the file that puts those days in a calendar. */
import type { Plan } from "./types.ts";

export type Slot = { id: string; n: number; of: number; spend: number; date: string };
export type Schedule = { slots: Slot[]; checkpoint: { date: string; held: number } | null };

const DAY = 86_400_000;
export const later = (iso: string, days: number) => new Date(Date.parse(iso + "T00:00:00Z") + days * DAY).toISOString().slice(0, 10);

/**
 * Everyone's first post goes out in week one, biggest spend first. Later posts wait at least two weeks, or the
 * creator's own usual gap if longer, so the first results are in before the rest is paid. A rule of thumb, not a forecast.
 */
export function schedule(plan: Plan, start: string): Schedule {
  const slots = plan.picks.flatMap((p, i) => {
    const wait = Math.max(14, Math.ceil(p.c.gap)), first = Math.floor((i * 7) / plan.picks.length);
    return Array.from({ length: p.posts }, (_, k): Slot => ({ id: p.c.id, n: k + 1, of: p.posts, spend: p.price, date: later(start, first + k * wait) }));
  }).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const rest = slots.filter((s) => s.n > 1);
  return { slots, checkpoint: rest.length ? { date: later(rest[0].date, -1), held: rest.reduce((s, x) => s + x.spend, 0) } : null };
}

const safe = (s: string) => s.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
/** Lines in a calendar file may hold 75 bytes; longer ones continue after a space. */
function fold(line: string) {
  let out = "", size = 0;
  for (const ch of line) { const n = new TextEncoder().encode(ch).length; if (size + n > 74) { out += "\r\n "; size = 1; } out += ch; size += n; }
  return out;
}

/** All-day events in the iCalendar format that Google Calendar, Outlook and Apple Calendar import. */
export function ics(events: { date: string; title: string; note?: string }[], stamp = new Date()) {
  const plain = (iso: string) => iso.replace(/-/g, ""), now = stamp.toISOString().replace(/[-:]|\.\d+/g, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//BackRight//Plan//EN",
    ...events.flatMap((e, i) => ["BEGIN:VEVENT", `UID:${now}-${i}@backright`, `DTSTAMP:${now}`, `DTSTART;VALUE=DATE:${plain(e.date)}`, `DTEND;VALUE=DATE:${plain(later(e.date, 1))}`,
      `SUMMARY:${safe(e.title)}`, ...(e.note ? [`DESCRIPTION:${safe(e.note)}`] : []), "END:VEVENT"]), "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}
