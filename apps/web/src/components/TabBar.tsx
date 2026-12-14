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

/** Floating pill; the active tab grows into a volt chip with its name (icon only on narrow phones). */
export function TabBar() {
  const { pathname } = useLocation()
  return (
    <nav
      aria-label="Pagrindinis meniu"
      className="pointer-events-none absolute inset-x-0 bottom-0 z-40 px-3 pb-[calc(env(safe-area-inset-bottom)+10px)]"
    >
      <div className="pointer-events-auto mx-auto flex max-w-md items-center justify-between rounded-full bg-[#141416]/80 p-1.5 shadow-[0_18px_40px_-14px_rgb(0_0_0/0.9),inset_0_1px_0_rgb(255_255_255/0.08)] ring-1 ring-white/10 backdrop-blur-2xl backdrop-saturate-150">
        {TABS.map(({ to, label, Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            aria-label={label}
            className={({ isActive: linkActive }) => {
              const isActive = to === '/hub' ? HUB_PAGES.includes(pathname) : linkActive
              return clsx(
                'flex h-12 min-w-11 items-center justify-center rounded-full transition-[background-color,color,padding,transform] duration-300 ease-out active:scale-95',
                isActive
                  ? 'bg-volt px-3.5 text-black max-[374px]:px-0'
                  : 'px-3 text-slate-400 hover:bg-white/5 hover:text-white',
              )
            }}
          >
            {({ isActive: linkActive }) => {
              const isActive = to === '/hub' ? HUB_PAGES.includes(pathname) : linkActive
              return (
                <>
                  <Icon
                    className="size-5 shrink-0"
                    strokeWidth={isActive ? 2.4 : 1.9}
                    aria-hidden
                  />
                  {/* Always there, so the chip can grow and shrink smoothly around its name. */}
                  <span
                    aria-hidden
                    className={clsx(
                      'overflow-hidden text-[13px] font-bold whitespace-nowrap transition-[max-width,opacity,margin] duration-300 ease-out max-[374px]:hidden',
                      isActive ? 'ml-1.5 max-w-24 opacity-100' : 'ml-0 max-w-0 opacity-0',
                    )}
                  >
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
