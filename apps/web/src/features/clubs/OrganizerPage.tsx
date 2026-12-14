import { addDays } from '@pacemates/shared'
import { clubBySlug } from '@pacemates/shared/clubs'
import { CalendarPlus, Download, UsersRound } from 'lucide-react'
import { useMemo } from 'react'
import { useParams } from 'react-router'
import { Button, ButtonLink } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { FullScreenLoader } from '../../components/FullScreenLoader'
import { TopBar } from '../../components/TopBar'
import { useSession } from '../../data/auth'
import { useCancelSeries, useMyOrganizerships, useSlots } from '../../data/hooks'
import { backend } from '../../backend'
import { track } from '../../lib/analytics'
import { todayISO } from '../../lib/clock'
import { downloadText } from '../../lib/download'
import { relativeDay } from '../../lib/format'
import { toast, toastError } from '../../lib/toast'
import { usePageMeta } from '../../lib/usePageMeta'
import { SlotRow } from '../slots/SlotRow'
import { groupBySeries, rosterCsv, rosterFileName } from './organizer'

const DAYS_AHEAD = 120

/** What an approved club organizer manages: their series, who is coming, and the roster file. */
export function OrganizerPage() {
  const { slug = '' } = useParams()
  usePageMeta({ title: 'Organizatoriaus skydelis', noindex: true })
  const club = clubBySlug(slug)
  const session = useSession()
  const mine = useMyOrganizerships()
  const today = todayISO()
  const slots = useSlots(today, addDays(today, DAYS_AHEAD))
  const cancelSeries = useCancelSeries()

  const sessions = useMemo(
    () =>
      (slots.data ?? []).filter(
        (s) => s.clubSlug === slug && s.host.id === session?.userId && s.status !== 'CANCELLED',
      ),
    [slots.data, slug, session?.userId],
  )
  const groups = useMemo(() => groupBySeries(sessions), [sessions])

  if (mine.isPending || slots.isPending) return <FullScreenLoader />
  const approved = mine.data?.some((o) => o.clubSlug === slug && o.status === 'APPROVED')
  if (!club || !approved) {
    return (
      <div className="flex h-full flex-col">
        <TopBar fallback={`/clubs/${slug}`} title="Organizatoriui" />
        <EmptyState
          Icon={UsersRound}
          title="Reikia patvirtinimo"
          action={<ButtonLink to={`/clubs/${slug}`}>Į klubo puslapį</ButtonLink>}
        >
          Organizatoriaus skydelis atsiras, kai patvirtinsime tavo prašymą.
        </EmptyState>
      </div>
    )
  }

  const exportRoster = async (slotId: string) => {
    try {
      const slot = await backend.getSlot(slotId)
      if (!slot) return
      downloadText(rosterFileName(slot), rosterCsv(slot), 'text/csv')
      track('roster_exported')
    } catch (error) {
      toastError(error)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <TopBar fallback={`/clubs/${slug}`} title={club.name} />
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+32px)]">
        <h1 className="headline text-[30px]">Organizatoriaus skydelis</h1>
        <ButtonLink to={`/workouts/new?club=${slug}`} className="w-full">
          <CalendarPlus className="size-4" aria-hidden />
          Paskelbti savaitinę seriją
        </ButtonLink>

        {groups.length === 0 ? (
          <EmptyState Icon={CalendarPlus} title="Dar nieko nepaskelbei">
            Paskelbk pirmąją seriją – vienu paspaudimu atsiras visos savaitės.
          </EmptyState>
        ) : (
          groups.map((group) => {
            const first = group[0]!
            const seriesId = first.seriesId
            return (
              <section key={seriesId ?? first.id} aria-label={first.title} className="space-y-2.5">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <h2 className="headline text-[21px]">{first.title}</h2>
                    <p className="text-[13px] text-slate-500">
                      {group.length > 1
                        ? `${group.length} treniruotės, nuo ${relativeDay(first.date, today)}`
                        : relativeDay(first.date, today)}
                    </p>
                  </div>
                  {seriesId && (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={cancelSeries.isPending}
                      onClick={() => {
                        if (!window.confirm('Atšaukti visas būsimas šios serijos treniruotes?'))
                          return
                        cancelSeries.mutate(seriesId, {
                          onSuccess: (n) => toast(`Atšaukta treniruočių: ${n}`),
                          onError: toastError,
                        })
                      }}
                    >
                      Atšaukti seriją
                    </Button>
                  )}
                </div>
                {group.map((slot) => (
                  <div key={slot.id} className="space-y-1.5">
                    <SlotRow slot={slot} role="HOST" />
                    <button
                      type="button"
                      onClick={() => exportRoster(slot.id)}
                      className="flex items-center gap-1.5 px-2 text-[13px] font-bold text-volt"
                    >
                      <Download className="size-3.5" aria-hidden />
                      Dalyvių sąrašas (CSV) · {slot.participantCount}
                    </button>
                  </div>
                ))}
              </section>
            )
          })
        )}
      </div>
    </div>
  )
}
