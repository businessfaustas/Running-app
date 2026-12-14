import clsx from 'clsx'
import {
  Award,
  BarChart3,
  CalendarCheck2,
  ChevronRight,
  Flame,
  Medal,
  MessageCircle,
  Settings,
  Sparkles,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { Link } from 'react-router'
import { useSession } from '../../data/auth'
import { useEntitlements, useMyOrganizerships, useThreads } from '../../data/hooks'
import { usePageMeta } from '../../lib/usePageMeta'

interface RowProps {
  to: string
  label: string
  hint: string
  Icon: LucideIcon
  badge?: string
}

/** One destination: icon in a tinted circle, name, one line of what's inside. */
function Row({ to, label, hint, Icon, badge }: RowProps) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3.5 rounded-[22px] border border-white/[0.06] bg-surface p-3 pr-4 transition active:scale-[0.99]"
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-volt/15 text-volt">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold text-white">{label}</span>
        <span className="block truncate text-[13px] text-slate-400">{hint}</span>
      </span>
      {badge && (
        <span className="rounded-full bg-volt px-2.5 py-1 text-[11px] font-bold text-black">
          {badge}
        </span>
      )}
      <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
    </Link>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="headline mb-3 px-1 text-[22px]">{title}</h2>
      <div className="space-y-2.5">{children}</div>
    </section>
  )
}

/** One place for everything that isn't the calendar: progress, rankings, messages, tools, Plus. */
export function HubPage() {
  usePageMeta({
    title: 'Veikla',
    description: 'Tavo planai, reitingai, žinutės ir organizatoriaus įrankiai.',
    path: '/hub',
  })
  const session = useSession()
  const threads = useThreads()
  const organizerships = useMyOrganizerships()
  const { entitlements } = useEntitlements()
  const chats = threads.data?.length ?? 0
  const approved = organizerships.data?.filter((o) => o.status === 'APPROVED') ?? []
  const pending = organizerships.data?.filter((o) => o.status === 'PENDING') ?? []
  const hasPlus = entitlements.plus

  return (
    <div className="h-full overflow-y-auto px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-[var(--nav-space)]">
      <header className="px-1">
        <p className="text-[12px] font-bold tracking-[0.14em] text-slate-500 uppercase">
          Viskas vienoje vietoje
        </p>
        <h1 className="headline mt-1 text-[44px]">Veikla</h1>
      </header>

      <Link
        to="/plus"
        className="relative mt-5 block overflow-hidden rounded-[28px] bg-gradient-to-br from-blue to-blue-deep p-5 transition active:scale-[0.99]"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -top-16 -right-12 size-52 rounded-full bg-volt/15 blur-3xl"
        />
        <span className="relative inline-flex items-center gap-1.5 rounded-full bg-volt px-2.5 py-1 text-[11px] font-bold text-black">
          <Sparkles className="size-3.5" aria-hidden />
          PaceMates Plus
        </span>
        <p className="headline relative mt-3 text-[28px] text-white">
          {hasPlus ? 'Plus aktyvus' : 'Treniruokis link tikslo'}
        </p>
        <p className="relative mt-1.5 max-w-[30ch] text-[14px] leading-snug text-white/85">
          {hasPlus
            ? 'Planai, statistika ir kalendoriaus eksportas atrakinti.'
            : 'Nuo 3,99 € per mėnesį. Pirmos 14 dienų nemokamos, atšaukti galima bet kada.'}
        </p>
        <span className="relative mt-3 inline-flex items-center gap-1 text-[13px] font-bold text-white">
          {hasPlus ? 'Valdyti planą' : 'Kainos ir nauda'}
          <ChevronRight className="size-4" aria-hidden />
        </span>
      </Link>

      <Section title="Tu">
        <Row
          to="/inbox"
          label="Žinutės"
          hint={
            session
              ? chats
                ? `${chats} aktyvūs pokalbiai`
                : 'Pokalbiai su treniruočių grupėmis'
              : 'Prisijunk, kad matytum pokalbius'
          }
          Icon={MessageCircle}
        />
        <Row to="/plans" label="Planai" hint="Pasiruošimas varžyboms" Icon={CalendarCheck2} />
        <Row
          to="/stats"
          label="Statistika"
          hint="Tavo kilometrai ir tempas"
          Icon={BarChart3}
          badge={hasPlus ? undefined : 'Plus'}
        />
        <Row to="/inspire" label="Progresas" hint="Savaitės tikslas ir serija" Icon={Flame} />
      </Section>

      <Section title="Varžykis">
        <Row to="/leaderboard" label="Lyderiai" hint="Savaitės ir mėnesio reitingai" Icon={Medal} />
        <Row to="/badges" label="Ženkliukai" hint="Medaliai už pasiekimus" Icon={Award} />
        <Row to="/fueling" label="Mityba" hint="Ką valgyti prieš startą ir per jį" Icon={Zap} />
      </Section>

      <Section title="Organizatoriams">
        {approved.length > 0 ? (
          approved.map((o) => (
            <Row
              key={o.clubSlug}
              to={`/clubs/${o.clubSlug}/organize`}
              label="Organizatoriaus skydelis"
              hint={o.clubSlug.replaceAll('-', ' ')}
              Icon={Users}
            />
          ))
        ) : (
          <Row
            to="/clubs"
            label="Pasirink savo klubą"
            hint={
              pending.length
                ? `Laukiame patvirtinimo: ${pending.length}`
                : 'Skelbk savaitines serijas ir matyk dalyvius'
            }
            Icon={Users}
          />
        )}
      </Section>

      <Link
        to="/settings"
        className={clsx(
          'mt-7 flex items-center gap-3 rounded-full border border-white/[0.06] bg-surface px-5 py-3.5',
          'text-[14px] font-bold',
        )}
      >
        <Settings className="size-5 text-slate-400" aria-hidden />
        Nustatymai ir privatumas
      </Link>
    </div>
  )
}
