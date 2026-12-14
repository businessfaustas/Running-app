import type { SlotDetail, SlotSummary } from '@pacemates/shared'

/**
 * Spreadsheet programs run text that starts with = + - or @ as a formula, so cells that begin
 * that way get a leading apostrophe (names come from other people).
 */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\n\r;]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** Byte-order mark: makes Excel read the file as UTF-8. */
const BOM = String.fromCharCode(0xfeff)

/** Who is going to a session, as CSV the organizer can open in a spreadsheet. */
export function rosterCsv(slot: SlotDetail): string {
  const rows = [
    ['Vardas', 'Statusas', 'Prisijungė', 'Rolė'],
    ...slot.participants.map((p) => [
      p.name,
      p.status === 'ACCEPTED' ? 'Dalyvauja' : p.status,
      p.joinedAt,
      p.isHost ? 'Organizatorius' : 'Dalyvis',
    ]),
  ]
  return `${BOM}${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`
}

export function rosterFileName(slot: Pick<SlotSummary, 'date' | 'startTime' | 'title'>): string {
  const slug = slot.title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  return `${slug || 'treniruote'}-${slot.date}.csv`
}

/** A club's sessions grouped by series (single sessions each form their own group). */
export function groupBySeries(slots: SlotSummary[]): SlotSummary[][] {
  const groups = new Map<string, SlotSummary[]>()
  for (const slot of slots) {
    const key = slot.seriesId ?? slot.id
    groups.set(key, [...(groups.get(key) ?? []), slot])
  }
  return [...groups.values()]
    .map((g) =>
      g.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)),
    )
    .sort((a, b) => a[0]!.date.localeCompare(b[0]!.date))
}
