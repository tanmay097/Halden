import type { PlacedStudy, Tier, TierCaps } from "./tiering.ts"

export type Facility = "clinic" | "imaging" | "hospital" | "teleradiology"

export type TierNumbers = Record<Tier, number>

export type Budget = {
  facility: Facility
  /** Monthly storage budget in rupees. */
  monthly: number
  /** Share of the budget for each tier, in percent. Sums to 100. */
  split: TierNumbers
  /** Rupees per GB per month for each tier. */
  pricePerGB: TierNumbers
  /** Budgets saved before the switch to rupees have no currency and are in US dollars. */
  currency: "INR"
}

export type FacilityPreset = {
  facility: Facility
  label: string
  description: string
  monthly: number
  split: TierNumbers
}

export const TIERS: Tier[] = ["hot", "warm", "cold"]

const GB = 1024 * 1024 * 1024

/** Approximate rupees per US dollar, used to convert budgets saved in dollars. */
export const INR_PER_USD = 88

/** Illustrative prices, scaled so the example archive fills hot storage. Editable during setup. */
export const DEFAULT_PRICES: TierNumbers = { hot: 440, warm: 132, cold: 22 }

export const FACILITY_PRESETS: FacilityPreset[] = [
  {
    facility: "clinic",
    label: "Small clinic",
    description: "A few scanners, a handful of studies a day, most read once.",
    monthly: 3520,
    split: { hot: 40, warm: 35, cold: 25 },
  },
  {
    facility: "imaging",
    label: "Imaging centre",
    description: "Outpatient CT and MRI, steady volume, frequent follow-ups.",
    monthly: 7040,
    split: { hot: 45, warm: 35, cold: 20 },
  },
  {
    facility: "hospital",
    label: "Hospital",
    description: "Emergency and inpatient imaging, many acute studies opened often.",
    monthly: 13200,
    split: { hot: 50, warm: 30, cold: 20 },
  },
  {
    facility: "teleradiology",
    label: "Teleradiology",
    description: "Remote reading for many sites, heavy demand for fast access.",
    monthly: 22000,
    split: { hot: 60, warm: 25, cold: 15 },
  },
]

export function presetFor(facility: Facility): FacilityPreset {
  return FACILITY_PRESETS.find((preset) => preset.facility === facility) ?? FACILITY_PRESETS[0]
}

export function budgetFromPreset(facility: Facility): Budget {
  const preset = presetFor(facility)
  return {
    facility,
    monthly: preset.monthly,
    split: { ...preset.split },
    pricePerGB: { ...DEFAULT_PRICES },
    currency: "INR",
  }
}

export function normalizeBudget(input: Budget): Budget {
  const monthly = clamp(round2(finite(input.monthly, 0)), 0, 100_000_000)
  const raw = TIERS.map((tier) => Math.max(0, finite(input.split[tier], 0)))
  const total = raw.reduce((sum, value) => sum + value, 0)
  let split: TierNumbers
  if (total <= 0) {
    split = { hot: 34, warm: 33, cold: 33 }
  } else {
    const hot = Math.round((raw[0] / total) * 100)
    const warm = Math.min(100 - hot, Math.round((raw[1] / total) * 100))
    split = { hot, warm, cold: 100 - hot - warm }
  }
  const pricePerGB = {
    hot: clamp(finite(input.pricePerGB.hot, DEFAULT_PRICES.hot), 0.001, 1_000_000),
    warm: clamp(finite(input.pricePerGB.warm, DEFAULT_PRICES.warm), 0.001, 1_000_000),
    cold: clamp(finite(input.pricePerGB.cold, DEFAULT_PRICES.cold), 0.001, 1_000_000),
  }
  const facility = FACILITY_PRESETS.some((preset) => preset.facility === input.facility) ? input.facility : "clinic"
  return { facility, monthly, split, pricePerGB, currency: "INR" }
}

/** Rupees allocated to each tier. */
export function allocations(budget: Budget): TierNumbers {
  return {
    hot: (budget.monthly * budget.split.hot) / 100,
    warm: (budget.monthly * budget.split.warm) / 100,
    cold: (budget.monthly * budget.split.cold) / 100,
  }
}

/** Capacity of each tier in bytes: allocated rupees divided by price per GB. */
export function capacities(budget: Budget): TierCaps {
  const money = allocations(budget)
  return {
    hot: Math.floor((money.hot / budget.pricePerGB.hot) * GB),
    warm: Math.floor((money.warm / budget.pricePerGB.warm) * GB),
    cold: Math.floor((money.cold / budget.pricePerGB.cold) * GB),
  }
}

export type TierUsage = {
  tier: Tier
  bytes: number
  cap: number
  /** Monthly cost of the bytes stored on this tier. */
  cost: number
  /** Rupees allocated to this tier. */
  allocated: number
  over: boolean
}

export function tierUsage(placed: PlacedStudy[], budget: Budget): TierUsage[] {
  const caps = capacities(budget)
  const money = allocations(budget)
  return TIERS.map((tier) => {
    const bytes = placed
      .filter((item) => item.placement.tier === tier)
      .reduce((sum, item) => sum + item.study.sizeBytes, 0)
    return {
      tier,
      bytes,
      cap: caps[tier],
      cost: (bytes / GB) * budget.pricePerGB[tier],
      allocated: money[tier],
      over: bytes > caps[tier],
    }
  })
}

export function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: value >= 100 ? 0 : 2,
    minimumFractionDigits: value >= 100 ? 0 : 2,
  }).format(value)
}

export function coerceBudget(value: unknown): Budget | null {
  if (!value || typeof value !== "object") return null
  const budget = value as Partial<Budget>
  if (typeof budget.monthly !== "number") return null
  if (!isTierNumbers(budget.split) || !isTierNumbers(budget.pricePerGB)) return null
  // Budgets saved before the switch to rupees were in US dollars.
  const rate = budget.currency === "INR" ? 1 : INR_PER_USD
  return normalizeBudget({
    facility: (budget.facility ?? "clinic") as Facility,
    monthly: budget.monthly * rate,
    split: budget.split,
    pricePerGB: {
      hot: budget.pricePerGB.hot * rate,
      warm: budget.pricePerGB.warm * rate,
      cold: budget.pricePerGB.cold * rate,
    },
    currency: "INR",
  })
}

function isTierNumbers(value: unknown): value is TierNumbers {
  if (!value || typeof value !== "object") return false
  const record = value as Record<string, unknown>
  return TIERS.every((tier) => typeof record[tier] === "number")
}

function finite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
