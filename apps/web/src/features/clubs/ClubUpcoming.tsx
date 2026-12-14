import { addDays } from '@pacemates/shared'
import { useMemo } from 'react'
import { useSlots } from '../../data/hooks'
import { todayISO } from '../../lib/clock'
import { SlotRow } from '../slots/SlotRow'

const DAYS_AHEAD = 30
const SHOWN = 4

/** The next sessions organizers posted for this club (nothing when there aren't any). */
export function ClubUpcoming({ clubSlug }: { clubSlug: string }) {
  const today = todayISO()
  const slots = useSlots(today, addDays(today, DAYS_AHEAD))
  const upcoming = useMemo(
    () =>
      (slots.data ?? [])
        .filter((s) => s.clubSlug === clubSlug && s.status !== 'CANCELLED')
        .slice(0, SHOWN),
    [slots.data, clubSlug],
  )
  if (upcoming.length === 0) return null
  return (
    <section aria-label="Artimiausios treniruotės" className="space-y-2.5">
      <h2 className="headline text-[24px]">Artimiausios treniruotės</h2>
      {upcoming.map((slot) => (
        <SlotRow key={slot.id} slot={slot} />
      ))}
    </section>
  )
}
