import type { ReactNode } from 'react'

export type IconName = 'calendar' | 'card' | 'users' | 'spark' | 'team' | 'chart' | 'settings' | 'search' | 'plus' | 'doc' | 'bell' | 'close'

export function Icon({ name }: { name: IconName }) {
  const p = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  let body: ReactNode
  if (name === 'calendar') {
    body = (
      <>
        <rect {...p} x="3" y="4.5" width="18" height="16" rx="2" />
        <path {...p} d="M3 9.5h18M8 3v3.5M16 3v3.5" />
      </>
    )
  } else if (name === 'card') {
    body = (
      <>
        <rect {...p} x="2.5" y="5" width="19" height="14" rx="2" />
        <path {...p} d="M2.5 10h19M6 14.5h4" />
      </>
    )
  } else if (name === 'users') {
    body = (
      <>
        <path {...p} d="M16 19v-1.2A3.2 3.2 0 0 0 12.8 14.6H7.2A3.2 3.2 0 0 0 4 17.8V19" />
        <circle {...p} cx="10" cy="8" r="2.6" />
        <path {...p} d="M20 19v-1.1a2.8 2.8 0 0 0-2.1-2.7M16 5.5a2.6 2.6 0 0 1 0 5" />
      </>
    )
  } else if (name === 'spark') {
    body = <path {...p} d="M12 3.5 13.4 8.6 18.5 10 13.4 11.4 12 16.5 10.6 11.4 5.5 10 10.6 8.6 12 3.5Z" />
  } else if (name === 'team') {
    body = (
      <>
        <circle {...p} cx="12" cy="8" r="3" />
        <path {...p} d="M5.5 19.5v-1A4.5 4.5 0 0 1 10 14h4a4.5 4.5 0 0 1 4.5 4.5v1" />
      </>
    )
  } else if (name === 'chart') {
    body = (
      <>
        <path {...p} d="M4 19.5h16" />
        <path {...p} d="M7 16.5v-4M12 16.5V7M17 16.5v-6.5" />
      </>
    )
  } else if (name === 'settings') {
    body = (
      <>
        <circle {...p} cx="12" cy="12" r="3" />
        <path {...p} d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M5.8 5.8l1.4 1.4M16.8 16.8l1.4 1.4M18.2 5.8l-1.4 1.4M7.2 16.8l-1.4 1.4" />
      </>
    )
  } else if (name === 'search') {
    body = (
      <>
        <circle {...p} cx="11" cy="11" r="6" />
        <path {...p} d="M16 16.5 20 20.5" />
      </>
    )
  } else if (name === 'plus') {
    body = <path {...p} d="M12 5v14M5 12h14" />
  } else if (name === 'bell') {
    body = (
      <>
        <path {...p} d="M6 9.5a6 6 0 0 1 12 0c0 4 1.2 5.2 1.8 5.8H4.2C4.8 14.7 6 13.5 6 9.5Z" />
        <path {...p} d="M10 18.2a2 2 0 0 0 4 0" />
      </>
    )
  } else if (name === 'doc') {
    body = (
      <>
        <path {...p} d="M7 3.5h6.5L18.5 8.5V20a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 20V5A1.5 1.5 0 0 1 7 3.5Z" />
        <path {...p} d="M13.5 3.5V8.5H18.5M8.5 12.5h7M8.5 16h4.5" />
      </>
    )
  } else {
    body = <path {...p} d="M6 6l12 12M18 6 6 18" />
  }
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true">
      {body}
    </svg>
  )
}
