export function StatusBadge({ status, suffix }: { status: string; suffix?: string }) {
  const norm = (status || '').toUpperCase()
  let cls = 'badge-muted'
  let label = status

  if (['PUBLISHED', 'VALID', 'IMPORTED', 'CONFIRMED', 'ACTIVE'].includes(norm)) {
    cls = 'badge-ok'
  } else if (['WARNING_DUPLICATE', 'PARTIALLY_IMPORTED', 'UNVERIFIED', 'EXPIRING', 'STALE'].includes(norm)) {
    cls = 'badge-warn'
  } else if (['ERROR', 'FAILED', 'REJECTED', 'EXPIRED', 'DENIED', 'INVALID'].includes(norm)) {
    cls = 'badge-err'
  } else if (['UPCOMING', 'VALIDATED', 'PENDING'].includes(norm)) {
    cls = 'badge-info'
  }

  if (norm === 'WARNING_DUPLICATE') label = 'DUPLICATE'
  if (norm === 'PARTIALLY_IMPORTED') label = 'PARTIAL'

  return (
    <span className={`${cls} font-code`}>
      {label}
      {suffix ? ` ${suffix}` : ''}
    </span>
  )
}
