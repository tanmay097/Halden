import { daysBetween, formatAge, formatBytes, parseDate } from "./format.ts"

export type Tier = "hot" | "warm" | "cold"
export type Modality = "CT" | "MRI"
export type ContentKind = "acute" | "routine" | "general"

export type Policy = {
  retentionYears: number
  hotDays: number
  warmYears: number
  promoteOpens: number
  recentDays: number
}

export type Study = {
  id: string
  patientName: string
  mrn: string
  critical: boolean
  modality: Modality
  studyDate: string
  description: string
  bodyPart: string
  sizeBytes: number
  fileName: string
  accessCount: number
  lastAccessed: string | null
  createdAt: string
  example: boolean
  stored: boolean
  /** True when sizeBytes was typed in for simulation rather than read from the file. */
  simulatedSize?: boolean
}

export type Factor = {
  label: string
  value: string
}

export type Placement = {
  tier: Tier
  pastRetention: boolean
  contentKind: ContentKind
  summary: string
  reason: string
  factors: Factor[]
  /** Set when a full tier pushed this study down: the tier the rules chose. */
  movedByCapacity?: Tier
}

/** Maximum bytes each tier may hold. */
export type TierCaps = Record<Tier, number>

export type PlacedStudy = {
  study: Study
  placement: Placement
}

export const DEFAULT_POLICY: Policy = {
  retentionYears: 7,
  hotDays: 90,
  warmYears: 2,
  promoteOpens: 4,
  recentDays: 14,
}

/** Large studies step toward cheaper storage once they leave the hot window. */
export const LARGE_BYTES = 500 * 1024 * 1024

const TIER_ORDER: Tier[] = ["cold", "warm", "hot"]

const ACUTE_PHRASES = [
  "stroke",
  "trauma",
  "hemorrhage",
  "haemorrhage",
  "dissection",
  "emergency",
  "rupture",
  "infarct",
  "embolism",
  "embolus",
  "pneumothorax",
  "appendicitis",
  "fracture",
  "seizure",
  "bleed",
  "bleeding",
]

const ACUTE_WORDS = ["pe", "stat", "acute"]

const ROUTINE_PHRASES = [
  "screening",
  "routine",
  "follow-up",
  "follow up",
  "annual",
  "surveillance",
  "elective",
  "checkup",
  "check-up",
]

export function normalizePolicy(input: Policy): Policy {
  const retentionYears = clamp(Math.round(input.retentionYears), 1, 30)
  const warmYears = clamp(Math.round(Math.min(input.warmYears, retentionYears)), 1, retentionYears)
  const hotDays = clamp(Math.round(Math.min(input.hotDays, warmYears * 365)), 7, warmYears * 365)
  const promoteOpens = clamp(Math.round(input.promoteOpens), 2, 50)
  const recentDays = clamp(Math.round(input.recentDays), 1, 365)
  return { retentionYears, hotDays, warmYears, promoteOpens, recentDays }
}

export function classifyContent(text: string): ContentKind {
  const haystack = text.toLowerCase()
  const acute =
    ACUTE_PHRASES.some((phrase) => haystack.includes(phrase)) ||
    ACUTE_WORDS.some((word) => hasWord(haystack, word))
  const routine = ROUTINE_PHRASES.some((phrase) => haystack.includes(phrase))
  if (acute && routine) return "general"
  if (acute) return "acute"
  if (routine) return "routine"
  return "general"
}

export function contentLabel(kind: ContentKind): string {
  if (kind === "acute") return "Acute language"
  if (kind === "routine") return "Routine or screening"
  return "No acute or routine markers"
}

export function tierLabel(tier: Tier): string {
  if (tier === "hot") return "Hot storage"
  if (tier === "warm") return "Warm storage"
  return "Cold storage"
}

export function place(study: Study, policyInput: Policy, now: Date): Placement {
  const policy = normalizePolicy(policyInput)
  const ageDays = Math.max(0, daysBetween(parseDate(study.studyDate), now))
  const pastRetention = ageDays >= policy.retentionYears * 365
  const contentKind = classifyContent(`${study.description} ${study.bodyPart}`)
  const ageText = formatAge(ageDays)
  const factors = buildFactors(study, policy, now, ageText, pastRetention, contentKind)

  if (study.critical) {
    return {
      tier: "hot",
      pastRetention,
      contentKind,
      summary: "Critical patient",
      reason: studyReasonForCritical(study, ageText, pastRetention, policy.retentionYears),
      factors,
    }
  }

  const base = baseTier(ageDays, policy)
  const contentShift = contentDelta(contentKind, ageDays, study.sizeBytes, study.accessCount, policy)
  const accessShift = accessDelta(study, ageDays, now, policy, base)
  const tier = shiftTier(base, contentShift + accessShift)

  return {
    tier,
    pastRetention,
    contentKind,
    summary: summarize({
      tier,
      base,
      pastRetention,
      contentKind,
      contentShift,
      accessShift,
    }),
    reason: explain({
      study,
      policy,
      now,
      ageDays,
      ageText,
      pastRetention,
      contentKind,
      base,
      tier,
      contentShift,
      accessShift,
    }),
    factors,
  }
}

/**
 * Places every study with the per-study rules, then enforces tier capacities.
 * While hot (then warm) holds more than its cap, the least-accessed non-critical
 * study on it moves one tier down. Critical patients never move. With no caps,
 * the result matches place() for every study.
 */
export function placeAll(studies: Study[], policy: Policy, caps: TierCaps | null, now: Date): PlacedStudy[] {
  const placed = studies.map((study) => ({ study, placement: place(study, policy, now) }))
  if (!caps) return placed

  for (const tier of ["hot", "warm"] as const) {
    const lower: Tier = tier === "hot" ? "warm" : "cold"
    let used = bytesOn(placed, tier)
    if (used <= caps[tier]) continue
    const candidates = placed
      .filter((item) => item.placement.tier === tier && !item.study.critical)
      .sort(leastAccessedFirst)
    for (const item of candidates) {
      if (used <= caps[tier]) break
      used -= item.study.sizeBytes
      const opened =
        item.study.accessCount === 0
          ? "never opened"
          : `opened ${item.study.accessCount} ${item.study.accessCount === 1 ? "time" : "times"}`
      item.placement = {
        ...item.placement,
        tier: lower,
        movedByCapacity: item.placement.movedByCapacity ?? tier,
        summary: `Moved: ${tier} full`,
        reason: `${item.placement.reason.replace(/ It sits on [a-z]+ storage\.$/, "")} ${tierLabel(tier)} is over its ${formatBytes(caps[tier])} capacity. This study is among the least opened there (${opened}), so it moves to ${tierLabel(lower).toLowerCase()}.`,
      }
    }
  }
  return placed
}

/** Lowest open count first, then the longest since last open (never opened first), then the oldest study. */
export function leastAccessedFirst(a: PlacedStudy, b: PlacedStudy): number {
  if (a.study.accessCount !== b.study.accessCount) return a.study.accessCount - b.study.accessCount
  const lastA = a.study.lastAccessed ?? ""
  const lastB = b.study.lastAccessed ?? ""
  if (lastA !== lastB) return lastA.localeCompare(lastB)
  return a.study.studyDate.localeCompare(b.study.studyDate)
}

function bytesOn(placed: PlacedStudy[], tier: Tier): number {
  return placed.filter((item) => item.placement.tier === tier).reduce((sum, item) => sum + item.study.sizeBytes, 0)
}

function studyReasonForCritical(
  study: Study,
  ageText: string,
  pastRetention: boolean,
  retentionYears: number,
): string {
  if (pastRetention) {
    return `${study.patientName} is marked critical, so this study stays on hot storage even though it is ${ageText} and past the ${retentionYears}-year keep.`
  }
  return `${study.patientName} is marked critical, so this study stays on hot storage for immediate access.`
}

function baseTier(ageDays: number, policy: Policy): Tier {
  if (ageDays <= policy.hotDays) return "hot"
  if (ageDays <= policy.warmYears * 365) return "warm"
  return "cold"
}

function contentDelta(
  kind: ContentKind,
  ageDays: number,
  sizeBytes: number,
  accessCount: number,
  policy: Policy,
): number {
  if (kind === "routine") return -1
  const largeAndQuiet = sizeBytes >= LARGE_BYTES && accessCount < 2 && ageDays > policy.hotDays
  if (largeAndQuiet) return -1
  if (kind === "acute" && ageDays <= policy.hotDays) return 1
  return 0
}

function accessDelta(study: Study, ageDays: number, now: Date, policy: Policy, base: Tier): number {
  const recent = isRecent(study.lastAccessed, now, policy.recentDays)
  if (study.accessCount >= policy.promoteOpens && recent) return 2
  if (study.accessCount >= 3 || (recent && study.accessCount >= 2)) return 1
  if (recent && base === "cold") return 1
  if (study.accessCount === 0 && ageDays > policy.hotDays) return -1
  return 0
}

function isRecent(lastAccessed: string | null, now: Date, recentDays: number): boolean {
  if (!lastAccessed) return false
  return daysBetween(parseDate(lastAccessed), now) <= recentDays
}

function shiftTier(base: Tier, delta: number): Tier {
  const index = TIER_ORDER.indexOf(base) + delta
  return TIER_ORDER[clamp(index, 0, TIER_ORDER.length - 1)]
}

function summarize(input: {
  tier: Tier
  base: Tier
  pastRetention: boolean
  contentKind: ContentKind
  contentShift: number
  accessShift: number
}): string {
  if (input.accessShift >= 2) return "Opened often"
  if (input.contentKind === "routine" && input.accessShift < 0) return "Routine and unopened"
  if (input.contentKind === "routine" && input.tier !== "hot") return "Routine study"
  if (input.contentShift < 0 && input.accessShift < 0) return "Large and unopened"
  if (input.contentShift < 0) return "Large, rarely opened"
  if (input.accessShift > 0 && input.tier !== input.base) return "Promoted by access"
  if (input.accessShift < 0 && input.tier !== input.base) return "Never opened"
  if (input.pastRetention) return "Past the keep"
  if (input.tier === "hot") return "Recent study"
  if (input.tier === "warm") return "Warm window"
  return "Older study"
}

function explain(input: {
  study: Study
  policy: Policy
  now: Date
  ageDays: number
  ageText: string
  pastRetention: boolean
  contentKind: ContentKind
  base: Tier
  tier: Tier
  contentShift: number
  accessShift: number
}): string {
  const sentences: string[] = []
  const ageClause = input.ageDays <= 0 ? "It is from today" : `It is ${input.ageText}`

  if (input.pastRetention) {
    sentences.push(
      `${ageClause}, past the ${input.policy.retentionYears}-year keep, so the age rule starts it on cold storage.`,
    )
  } else if (input.base === "hot") {
    sentences.push(`${ageClause}, inside the ${input.policy.hotDays}-day hot window.`)
  } else if (input.base === "warm") {
    sentences.push(`${ageClause}, inside the ${input.policy.warmYears}-year warm window.`)
  } else {
    sentences.push(`${ageClause}, past the warm window, so the age rule starts it on cold storage.`)
  }

  if (input.contentShift < 0 && input.contentKind === "routine") {
    sentences.push("The description reads as routine or screening, which steps it toward cheaper storage.")
  } else if (input.contentShift < 0) {
    sentences.push(
      `The file is ${formatBytes(input.study.sizeBytes)} and has been opened fewer than twice, which steps it toward cheaper storage.`,
    )
  } else if (input.contentShift > 0) {
    sentences.push("The description reads as acute, and the study is still inside the hot window.")
  }

  if (input.accessShift !== 0) {
    sentences.push(accessSentence(input, shiftTier(input.base, input.contentShift)))
  }

  sentences.push(`It sits on ${tierLabel(input.tier).toLowerCase()}.`)
  return sentences.join(" ")
}

function accessSentence(
  input: {
    study: Study
    policy: Policy
    now: Date
    accessShift: number
    tier: Tier
  },
  withoutAccess: Tier,
): string {
  const moved = input.tier !== withoutAccess
  const recent = isRecent(input.study.lastAccessed, input.now, input.policy.recentDays)
  if (input.accessShift < 0) {
    return moved
      ? "Nobody has opened it since it was archived, so it steps toward cheaper storage."
      : "Nobody has opened it, and it is already on the cheapest tier."
  }
  if (!moved) {
    return "Opens would push it warmer, and it is already on the fastest tier."
  }
  if (input.accessShift >= 2) {
    return `It has been opened ${input.study.accessCount} times, including once in the last ${input.policy.recentDays} days, so it moves up.`
  }
  return recent ? "A recent open lifts it one tier." : `${input.study.accessCount} opens lift it one tier.`
}

function buildFactors(
  study: Study,
  policy: Policy,
  now: Date,
  ageText: string,
  pastRetention: boolean,
  contentKind: ContentKind,
): Factor[] {
  const recent = isRecent(study.lastAccessed, now, policy.recentDays)
  let access: string
  if (study.accessCount === 0) {
    access = "Not opened"
  } else if (recent) {
    access = study.accessCount === 1 ? "Opened once, recently" : `Opened ${study.accessCount} times, recently`
  } else {
    access = study.accessCount === 1 ? "Opened once, not recently" : `Opened ${study.accessCount} times, not recently`
  }

  return [
    {
      label: "Age",
      value: pastRetention ? `${ageText}, past the ${policy.retentionYears}-year keep` : ageText,
    },
    { label: "Content", value: contentLabel(contentKind) },
    { label: "Access", value: access },
    { label: "Patient", value: study.critical ? "Critical" : "Not critical" },
  ]
}

function hasWord(text: string, word: string): boolean {
  const pattern = new RegExp(`(^|[^a-z0-9])${word}([^a-z0-9]|$)`, "i")
  return pattern.test(text)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
