import { CalendarPlus, ShieldCheck } from 'lucide-react'
import { useSession } from '../../data/auth'
import { useMyOrganizerships, useRequestOrganizer } from '../../data/hooks'
import { track } from '../../lib/analytics'
import { toastError } from '../../lib/toast'
import { Button, ButtonLink } from '../../components/Button'

/** "Do you run this club?": ask to organise, wait for approval, then open the organizer page. */
export function ClubOrganizerCard({ clubSlug }: { clubSlug: string }) {
  const session = useSession()
  const mine = useMyOrganizerships()
  const request = useRequestOrganizer()
  const status = mine.data?.find((o) => o.clubSlug === clubSlug)?.status

  if (session && mine.isPending) return null

  return (
    <section className="rounded-[24px] border border-white/[0.06] bg-surface p-4">
      <h2 className="headline flex items-center gap-2 text-[21px]">
        <ShieldCheck className="size-5 text-volt" aria-hidden />
        Organizatoriams
      </h2>
      {status === 'APPROVED' ? (
        <>
          <p className="mt-1.5 text-[14px] leading-snug text-slate-300">
            Tu esi šio klubo organizatorius: skelbk savaitines treniruotes, matyk dalyvių sąrašus ir
            parsisiųsk juos.
          </p>
          <ButtonLink to={`/clubs/${clubSlug}/organize`} className="mt-3 w-full">
            Atidaryti organizatoriaus skydelį
          </ButtonLink>
        </>
      ) : status === 'PENDING' ? (
        <p className="mt-1.5 text-[14px] leading-snug text-slate-300" role="status">
          Prašymas gautas. Patvirtinsime per kelias dienas – tada čia atsiras organizatoriaus
          įrankiai.
        </p>
      ) : (
        <>
          <p className="mt-1.5 text-[14px] leading-snug text-slate-300">
            Vadovauji šiam klubui? Paprašyk organizatoriaus teisių: galėsi vienu paspaudimu
            paskelbti visą sezono tvarkaraštį ir matyti, kas ateis.
          </p>
          {session ? (
            <Button
              variant="secondary"
              className="mt-3 w-full"
              loading={request.isPending}
              onClick={() =>
                request.mutate(
                  { clubSlug, note: null },
                  {
                    onSuccess: () => track('organizer_requested'),
                    onError: toastError,
                  },
                )
              }
            >
              <CalendarPlus className="size-4" aria-hidden />
              Prašyti organizatoriaus teisių
            </Button>
          ) : (
            <ButtonLink to="/signin" variant="secondary" className="mt-3 w-full">
              Prisijunk, kad paprašytum
            </ButtonLink>
          )}
        </>
      )}
    </section>
  )
}
