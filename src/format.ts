export function parseDate(iso: string): Date {
  if (iso.includes("T")) return new Date(iso)
  const [year, month, day] = iso.split("-").map(Number)
  return new Date(year, (month ?? 1) - 1, day ?? 1)
}

export function isoDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export function replaceYear(iso: string, year: number): string {
  const current = parseDate(iso)
  const month = current.getMonth()
  const day = Math.min(current.getDate(), new Date(year, month + 1, 0).getDate())
  return isoDate(new Date(year, month, day))
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

export function daysBetween(earlier: Date, later: Date): number {
  const utc = (value: Date) => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate())
  return Math.round((utc(later) - utc(earlier)) / 86_400_000)
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parseDate(iso))
}

export function formatDayMonth(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(parseDate(iso))
}

export function formatAge(days: number): string {
  if (days <= 0) return "from today"
  if (days === 1) return "1 day old"
  if (days < 45) return `${days} days old`
  if (days < 365) {
    const months = Math.max(1, Math.round(days / 30.4375))
    return months === 1 ? "about 1 month old" : `about ${months} months old`
  }
  const years = Math.max(1, Math.round(days / 365))
  return years === 1 ? "about 1 year old" : `about ${years} years old`
}

export function formatLastAccess(iso: string | null, now: Date): string {
  if (!iso) return "Not opened yet"
  const days = daysBetween(parseDate(iso), now)
  if (days <= 0) return "Last opened today"
  if (days === 1) return "Last opened yesterday"
  return `Last opened ${formatDate(iso)}`
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B"
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const units = ["KB", "MB", "GB", "TB"]
  let value = bytes / 1024
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index += 1
  }
  const digits = value >= 10 || index === 0 ? 0 : 1
  return `${value.toFixed(digits)} ${units[index]}`
}
