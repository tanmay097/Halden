import { useState } from "react"
import {
  allocations,
  budgetFromPreset,
  capacities,
  FACILITY_PRESETS,
  formatMoney,
  normalizeBudget,
  TIERS,
  type Budget,
  type Facility,
} from "../budget.ts"
import { formatBytes } from "../format.ts"
import { tierLabel, type Tier } from "../tiering.ts"

type OnboardingProps = {
  /** Current budget when changing it later; null on first run. */
  initial: Budget | null
  onDone: (budget: Budget) => void
  /** Shown only when an existing budget is being changed. */
  onCancel?: () => void
  /** Page to open on. Defaults to 1 on first run and 2 when changing a budget. */
  startStep?: 1 | 2
}

export function Onboarding({ initial, onDone, onCancel, startStep }: OnboardingProps) {
  const [step, setStep] = useState<1 | 2>(startStep ?? (initial ? 2 : 1))
  const [budget, setBudget] = useState<Budget>(() => initial ?? budgetFromPreset("clinic"))
  const [monthlyText, setMonthlyText] = useState(String(budget.monthly))

  function chooseFacility(facility: Facility) {
    const next = { ...budgetFromPreset(facility), pricePerGB: budget.pricePerGB }
    setBudget(next)
    setMonthlyText(String(next.monthly))
  }

  function setShare(tier: Tier, value: number) {
    const share = Math.min(100, Math.max(0, Math.round(value)))
    const [a, b] = TIERS.filter((other) => other !== tier)
    const rest = 100 - share
    const otherSum = budget.split[a] + budget.split[b]
    const shareA = otherSum === 0 ? Math.round(rest / 2) : Math.round((rest * budget.split[a]) / otherSum)
    setBudget({ ...budget, split: { ...budget.split, [tier]: share, [a]: shareA, [b]: rest - shareA } as Budget["split"] })
  }

  function setPrice(tier: Tier, value: number) {
    if (!Number.isFinite(value) || value <= 0) return
    setBudget({ ...budget, pricePerGB: { ...budget.pricePerGB, [tier]: value } })
  }

  const normalized = normalizeBudget(budget)
  const money = allocations(normalized)
  const caps = capacities(normalized)

  return (
    <div className="page onboard">
      <header className="onboard-head">
        <p className="eyebrow">Halden setup · Step {step} of 2</p>
        <h1>{step === 1 ? "What kind of facility is this?" : "Set your storage budget"}</h1>
        <p>
          {step === 1
            ? "This sets a starting budget and how it is shared between hot, warm and cold storage. You can change everything on the next page."
            : "The monthly budget is split between the three tiers. Each tier's share, divided by its price per GB, becomes its capacity. When a tier is full, its least-opened studies move one tier down."}
        </p>
        <ol className="steps" aria-label="Setup progress">
          <li aria-current={step === 1 ? "step" : undefined}>Facility</li>
          <li aria-current={step === 2 ? "step" : undefined}>Budget</li>
        </ol>
      </header>

      {step === 1 && (
        <div className="facility-grid" role="radiogroup" aria-label="Facility size">
          {FACILITY_PRESETS.map((preset) => (
            <button
              key={preset.facility}
              type="button"
              role="radio"
              aria-checked={budget.facility === preset.facility}
              className="facility-card"
              onClick={() => chooseFacility(preset.facility)}
            >
              <strong>{preset.label}</strong>
              <span>{preset.description}</span>
              <small>
                Starts at {formatMoney(preset.monthly)} a month · {preset.split.hot}% hot, {preset.split.warm}% warm,{" "}
                {preset.split.cold}% cold
              </small>
            </button>
          ))}
        </div>
      )}

      {step === 2 && (
        <div className="budget-setup">
          <label className="field budget-amount">
            Monthly storage budget
            <span className="money-input">
              <span>₹</span>
              <input
                inputMode="decimal"
                value={monthlyText}
                onChange={(event) => {
                  setMonthlyText(event.target.value)
                  const value = Number(event.target.value)
                  if (Number.isFinite(value) && value >= 0) setBudget({ ...budget, monthly: value })
                }}
              />
              <span>per month</span>
            </span>
          </label>

          <div className="split-list">
            {TIERS.map((tier) => (
              <div className="split-row" data-tier={tier} key={tier}>
                <label htmlFor={`share-${tier}`}>
                  <strong>{tierLabel(tier)}</strong>
                  <span>{normalized.split[tier]}%</span>
                </label>
                <input
                  id={`share-${tier}`}
                  type="range"
                  min={0}
                  max={100}
                  value={budget.split[tier]}
                  onChange={(event) => setShare(tier, Number(event.target.value))}
                />
                <p className="split-result">
                  {formatMoney(money[tier])} → <strong>{formatBytes(caps[tier])}</strong>
                  <small> at {formatMoney(normalized.pricePerGB[tier])}/GB</small>
                </p>
              </div>
            ))}
          </div>

          <details className="pricing">
            <summary>Pricing per GB per month</summary>
            <p className="hint">
              Illustrative prices, scaled so the example archive fills up. Enter your provider's prices for real figures.
            </p>
            <div className="price-grid">
              {TIERS.map((tier) => (
                <label className="field" key={tier}>
                  {tierLabel(tier)}
                  <input
                    inputMode="decimal"
                    defaultValue={budget.pricePerGB[tier]}
                    onChange={(event) => setPrice(tier, Number(event.target.value))}
                  />
                </label>
              ))}
            </div>
          </details>
        </div>
      )}

      <div className="onboard-actions">
        {onCancel && (
          <button type="button" className="quiet" onClick={onCancel}>
            Cancel
          </button>
        )}
        {step === 2 && (
          <button type="button" className="quiet" onClick={() => setStep(1)}>
            Back
          </button>
        )}
        {step === 1 ? (
          <button type="button" className="primary" onClick={() => setStep(2)}>
            Next
          </button>
        ) : (
          <button type="button" className="primary" onClick={() => onDone(normalized)}>
            {initial ? "Save budget" : "Start archive"}
          </button>
        )}
      </div>
    </div>
  )
}
