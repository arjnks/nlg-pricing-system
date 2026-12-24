export interface ExpiryInfo {
  label: string
  tone: 'err' | 'warn' | 'ok' | 'info'
  daysDiff: number
}

function parseLocalDate(isoDate: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate || '')
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

export function getTodayIsoLocal(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function getExpiryInfo(expiryIso: string, refIso?: string, warnDays = 7): ExpiryInfo {
  const exp = parseLocalDate(expiryIso)
  const ref = parseLocalDate(refIso || getTodayIsoLocal())
  if (!exp || !ref) {
    return { label: 'Date unknown', tone: 'info', daysDiff: 0 }
  }
  const msPerDay = 86_400_000
  const daysDiff = Math.round((exp.getTime() - ref.getTime()) / msPerDay)

  if (daysDiff < 0) {
    const d = Math.abs(daysDiff)
    return {
      label: d === 1 ? 'Expired yesterday' : `Expired ${d} days ago`,
      tone: 'err',
      daysDiff,
    }
  }
  if (daysDiff === 0) {
    return { label: 'Expires today', tone: 'err', daysDiff }
  }
  if (daysDiff === 1) {
    return { label: 'Expires tomorrow', tone: 'warn', daysDiff }
  }
  if (daysDiff <= warnDays) {
    return { label: `Expires in ${daysDiff} days`, tone: 'warn', daysDiff }
  }
  return { label: `${daysDiff} days left`, tone: 'ok', daysDiff }
}

export function getEffectiveInfo(effectiveIso: string, expiryIso: string, refIso?: string): ExpiryInfo {
  const eff = parseLocalDate(effectiveIso)
  const ref = parseLocalDate(refIso || getTodayIsoLocal())
  if (eff && ref) {
    const daysUntil = Math.round((eff.getTime() - ref.getTime()) / 86_400_000)
    if (daysUntil > 0) {
      return {
        label: daysUntil === 1 ? 'Starts tomorrow' : `Starts in ${daysUntil} days`,
        tone: 'info',
        daysDiff: daysUntil,
      }
    }
  }
  return getExpiryInfo(expiryIso, refIso)
}

export function splitMiddleFilename(name: string, tailKeep = 12): { head: string; tail: string } {
  const safe = name || ''
  const dotIdx = safe.lastIndexOf('.')
  if (safe.length <= tailKeep + 6) {
    return { head: safe, tail: '' }
  }
  if (dotIdx > 0 && safe.length - dotIdx <= 8) {
    const ext = safe.slice(dotIdx)
    const keepBeforeExt = Math.max(4, tailKeep - ext.length)
    const splitAt = Math.max(1, safe.length - ext.length - keepBeforeExt)
    return { head: safe.slice(0, splitAt), tail: safe.slice(splitAt) }
  }
  return { head: safe.slice(0, safe.length - tailKeep), tail: safe.slice(safe.length - tailKeep) }
}
