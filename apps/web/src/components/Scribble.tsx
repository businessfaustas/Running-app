import clsx from 'clsx'
import type { ReactNode } from 'react'

/** A thick brush swoosh in the accent colour, for underlines and hero decoration. */
export function Scribble({
  className,
  variant = 'swoosh',
}: {
  className?: string
  variant?: 'swoosh' | 'loop' | 'burst'
}) {
  const paths = {
    swoosh: 'M4 34c30-26 62-30 96-18s62 14 96-8',
    loop: 'M6 46c40-44 90-44 96-12s-60 30-40-6 80-30 130-14',
    burst: 'M30 4v16M8 14l14 10M52 14L38 24',
  }
  const box = variant === 'burst' ? '0 0 60 30' : variant === 'loop' ? '0 0 240 60' : '0 0 200 44'
  return (
    <svg viewBox={box} aria-hidden fill="none" className={clsx('text-volt', className)}>
      <path
        d={paths[variant]}
        stroke="currentColor"
        strokeWidth={variant === 'burst' ? 6 : 11}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** A short handwritten remark, tilted. Decorative, so hidden from screen readers. */
export function HandNote({
  children,
  className,
  tilt = -6,
}: {
  children: ReactNode
  className?: string
  tilt?: number
}) {
  return (
    <span
      aria-hidden
      style={{ rotate: `${tilt}deg` }}
      className={clsx('hand inline-block text-[19px] text-volt', className)}
    >
      {children}
    </span>
  )
}
