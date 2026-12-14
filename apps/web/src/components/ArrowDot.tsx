import clsx from 'clsx'
import { ArrowUpRight } from 'lucide-react'

/** The round ↗ button that sits in the corner of cards. */
export function ArrowDot({
  className,
  tone = 'dark',
}: {
  className?: string
  tone?: 'dark' | 'lime'
}) {
  return (
    <span
      aria-hidden
      className={clsx(
        'grid size-9 shrink-0 place-items-center rounded-full',
        tone === 'dark' ? 'bg-black text-volt' : 'bg-volt text-black',
        className,
      )}
    >
      <ArrowUpRight className="size-[18px]" strokeWidth={2.6} />
    </span>
  )
}
