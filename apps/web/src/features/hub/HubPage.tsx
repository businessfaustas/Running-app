import clsx from 'clsx'
import {
  Award,
  BarChart3,
  CalendarCheck2,
  Flame,
  Medal,
  MessageCircle,
  Settings,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { Link } from 'react-router'
import { ArrowDot } from '../../components/ArrowDot'
import { HandNote, Scribble } from '../../components/Scribble'
import { PlusBadge } from '../../components/PlusBadge'
import { useSession } from '../../data/auth'
import { useEntitlements, useMyOrganizerships, useThreads } from '../../data/hooks'
import { usePageMeta } from '../../lib/usePageMeta'

interface TileProps {
  to: string
  label: string
  hint: string
  Icon: LucideIcon
  tone?: 'lime' | 'dark' | 'cream'
  badge?: string
}

const TONES = {
  lime: 'bg-volt text-black',
  cream: 'bg-[#e9ffb8] text-black',
  dark: 'bg-surface text-white border border-white/[0.07]',
} as const

function Tile({ to, label, hint, Icon, tone = 'dark', badge }: TileProps) {
  return (
    <Link
      to={to}
      className={clsx(
        'relative flex min-h-[148px] flex-col justify-between rounded-[28px] p-4 transition active:scale-[0.98]',
        TONES[tone],
      )}
    >
      <div className="flex items-start justify-between">
        <Icon
          className={clsx('size-7', tone === 'dark' ? 'text-volt' : 'text-black')}
          aria-hidden
        />
        {badge && (
          <span className="rounded-full bg-black px-2.5 py-1 text-[11px] font-bold text-volt">
            {badge}
          </span>
        )}
      </div>
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="headline text-[21px]">{label}</p>
          <p
            className={clsx(
              'mt-1 text-[12.5px] leading-tight',
              tone === 'dark' ? 'text-slate-400' : 'text-black/70',
            )}
          >
            {hint}
          </p>
        </div>
        <ArrowDot tone={tone === 'dark' ? 'lime' : 'dark'} className="size-8" />
      </div>
    </Link>
  )
}

function SectionTitle({ children, note }: { children: string; note?: string }) {
  return (
    <div className="mt-8 mb-3 flex items-end justify-between px-1">
      <h2 className="headline text-[26px]">{children}</h2>
      {note && <HandNote className="text-[17px]">{note}</HandNote>}
    </div>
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
      <header className="relative px-1">
        <HandNote className="absolute top-0 right-2 text-[20px]" tilt={7}>
          viskas vienoje vietoje
        </HandNote>
        <h1 className="poster mt-6 text-[52px]">
          Tavo
          <span className="relative block text-volt">
            veikla
            <Scribble className="absolute -bottom-3 left-0 h-5 w-44 text-volt/90" />
          </span>
        </h1>
      </header>

      <Link
        to="/plus"
        className="relative mt-9 block overflow-hidden rounded-[32px] bg-volt p-5 text-black transition active:scale-[0.99]"
      >
        <div className="flex items-center gap-2">
          <PlusBadge />
          <span className="text-[12px] font-bold tracking-wider uppercase">
            {hasPlus ? 'Tavo planas' : 'Kainos ir nauda'}
          </span>
        </div>
        <p className="poster mt-3 max-w-[14ch] text-[34px]">
          {hasPlus ? 'Plus aktyvus' : 'Treniruokis link tikslo'}
        </p>
        <p className="mt-2 max-w-[28ch] text-[14px] leading-snug text-black/75">
          {hasPlus
            ? 'Planai, statistika ir kalendoriaus eksportas – viskas atrakinta.'
            : 'Nuo 3,99 € per mėnesį. Pirmos 14 dienų nemokamos, atšaukti galima bet kada.'}
        </p>
        <ArrowDot className="absolute right-4 bottom-4 size-11" />
      </Link>

      <SectionTitle note="tavo kasdienybė">Tu</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        <Tile
          to="/inbox"
          label="Žinutės"
          hint={
            session
              ? chats
                ? `${chats} aktyvūs pokalbiai`
                : 'Pokalbiai su grupėmis'
              : 'Prisijunk, kad matytum'
          }
          Icon={MessageCircle}
          tone="lime"
        />
        <Tile to="/plans" label="Planai" hint="Pasiruošimas varžyboms" Icon={CalendarCheck2} />
        <Tile
          to="/stats"
          label="Statistika"
          hint="Tavo kilometrai ir tempas"
          Icon={BarChart3}
          badge={hasPlus ? undefined : 'Plus'}
        />
        <Tile
          to="/inspire"
          label="Progresas"
          hint="Savaitės tikslas ir serija"
          Icon={Flame}
          tone="cream"
        />
      </div>

      <SectionTitle note="pasirodyk!">Varžykis</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        <Tile
          to="/leaderboard"
          label="Lyderiai"
          hint="Savaitės ir mėnesio reitingai"
          Icon={Medal}
          tone="cream"
        />
        <Tile to="/badges" label="Ženkliukai" hint="Medaliai už pasiekimus" Icon={Award} />
        <Tile to="/fueling" label="Mityba" hint="Ką valgyti prieš ir per" Icon={Zap} />
      </div>

      <SectionTitle note="vadovauji klubui?">Organizatoriams</SectionTitle>
      <section className="rounded-[28px] border border-white/[0.07] bg-surface p-4">
        {approved.length > 0 ? (
          <>
            <p className="text-[14px] text-slate-300">
              Tavo klubai – skelbk serijas ir tvarkyk dalyvius:
            </p>
            <ul className="mt-3 space-y-2">
              {approved.map((o) => (
                <li key={o.clubSlug}>
                  <Link
                    to={`/clubs/${o.clubSlug}/organize`}
                    className="flex items-center justify-between rounded-full bg-volt px-4 py-3 text-[14px] font-bold text-black"
                  >
                    {o.clubSlug.replaceAll('-', ' ')}
                    <ArrowDot className="size-7" />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <p className="text-[14px] leading-snug text-slate-300">
              Paskelbk viso sezono treniruotes vienu paspaudimu, matyk, kas ateis, ir parsisiųsk
              dalyvių sąrašą.
            </p>
            {pending.length > 0 && (
              <p className="mt-2 text-[13px] font-bold text-volt" role="status">
                Laukiame patvirtinimo: {pending.length}
              </p>
            )}
            <Link
              to="/clubs"
              className="mt-3 flex items-center justify-between rounded-full bg-white px-4 py-3 text-[14px] font-bold text-black"
            >
              Pasirink savo klubą
              <ArrowDot className="size-7" />
            </Link>
          </>
        )}
      </section>

      <Link
        to="/settings"
        className="mt-6 flex items-center gap-3 rounded-full border border-white/[0.07] bg-surface px-5 py-3.5 text-[14px] font-bold"
      >
        <Settings className="size-5 text-slate-400" aria-hidden />
        Nustatymai ir privatumas
      </Link>
    </div>
  )
}
