import clsx from 'clsx'
import { Compass, LayoutGrid, Trophy, UserRound, UsersRound, type LucideIcon } from 'lucide-react'
import { NavLink, useLocation } from 'react-router'

/** Screens that belong under the Veikla tab, so it stays lit on them. */
const HUB_PAGES = ['/hub', '/plans', '/inspire', '/inbox']

const TABS: { to: string; label: string; Icon: LucideIcon; end?: boolean }[] = [
  { to: '/', label: 'Atrasti', Icon: Compass, end: true },
  { to: '/races', label: 'Varžybos', Icon: Trophy },
  { to: '/clubs', label: 'Klubai', Icon: UsersRound },
  { to: '/hub', label: 'Veikla', Icon: LayoutGrid },
  { to: '/profile', label: 'Profilis', Icon: UserRound },
]

/** Solid black bar; every tab keeps its name, and the one you're on turns lime. */
export function TabBar() {
  const { pathname } = useLocation()
  return (
    <nav
      aria-label="Pagrindinis meniu"
      className="pointer-events-none absolute inset-x-0 bottom-0 z-40 px-3 pb-[calc(env(safe-area-inset-bottom)+8px)]"
    >
      <div className="pointer-events-auto mx-auto flex max-w-md items-stretch justify-between rounded-[30px] border border-white/[0.08] bg-black p-1.5 shadow-[0_18px_40px_-12px_rgb(0_0_0/0.9)]">
        {TABS.map(({ to, label, Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            aria-label={label}
            className={({ isActive: linkActive }) => {
              const isActive = to === '/hub' ? HUB_PAGES.includes(pathname) : linkActive
              return clsx(
                'flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[24px] py-2 transition-colors duration-200 active:scale-95',
                isActive ? 'bg-volt text-black' : 'text-slate-400 hover:text-white',
              )
            }}
          >
            {({ isActive: linkActive }) => {
              const isActive = to === '/hub' ? HUB_PAGES.includes(pathname) : linkActive
              return (
                <>
                  <Icon className="size-[22px]" strokeWidth={isActive ? 2.5 : 2} aria-hidden />
                  <span aria-hidden className="text-[11px] leading-none font-bold">
                    {label}
                  </span>
                </>
              )
            }}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
