import { formatMoney, type Budget, type TierUsage } from "../budget.ts"
import { formatBytes } from "../format.ts"
import { tierLabel } from "../tiering.ts"

type BudgetChartProps = {
  budget: Budget
  usage: TierUsage[]
  onChangeBudget: () => void
}

const WIDTH = 1000

export function BudgetChart({ budget, usage, onChangeBudget }: BudgetChartProps) {
  const spent = usage.reduce((sum, item) => sum + item.cost, 0)
  const total = Math.max(budget.monthly, spent, 0.0001)
  const percent = budget.monthly > 0 ? Math.round((spent / budget.monthly) * 100) : 0
  let offset = 0

  return (
    <section className="budget" aria-label="Budget use by storage tier">
      <div className="budget-head">
        <div>
          <h2>Budget use</h2>
          <p>
            <strong>{formatMoney(spent)}</strong> of {formatMoney(budget.monthly)} a month used ({percent}%).
            {spent > budget.monthly && " Over budget."}
          </p>
        </div>
        <button type="button" className="quiet" onClick={onChangeBudget}>
          Change budget
        </button>
      </div>

      <svg
        className="budget-stack"
        viewBox={`0 0 ${WIDTH} 28`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Monthly budget: ${usage
          .map((item) => `${item.tier} ${formatMoney(item.cost)}`)
          .join(", ")}, ${formatMoney(Math.max(0, budget.monthly - spent))} unused`}
      >
        <rect className="track" x={0} y={0} width={WIDTH} height={28} rx={6} />
        {usage.map((item) => {
          const width = (item.cost / total) * WIDTH
          const x = offset
          offset += width
          return (
            <rect key={item.tier} className={`seg seg-${item.tier}`} x={x} y={0} width={width} height={28}>
              <title>
                {tierLabel(item.tier)}: {formatMoney(item.cost)}
              </title>
            </rect>
          )
        })}
        {budget.monthly < spent && (
          <line className="limit" x1={(budget.monthly / total) * WIDTH} x2={(budget.monthly / total) * WIDTH} y1={0} y2={28} />
        )}
      </svg>
      <ul className="legend budget-legend">
        {usage.map((item) => (
          <li key={item.tier}>
            <i data-tier={item.tier} /> {tierLabel(item.tier)} {formatMoney(item.cost)}
          </li>
        ))}
        <li>
          <i className="unused" /> Unused {formatMoney(Math.max(0, budget.monthly - spent))}
        </li>
      </ul>

      <div className="tier-bars">
        {usage.map((item) => {
          const fill = item.cap > 0 ? Math.min(1, item.bytes / item.cap) : item.bytes > 0 ? 1 : 0
          return (
            <div className="tier-bar" data-tier={item.tier} data-over={item.over || undefined} key={item.tier}>
              <div className="tier-bar-label">
                <strong>{tierLabel(item.tier)}</strong>
                <span>
                  {formatMoney(item.cost)} of {formatMoney(item.allocated)} · {formatBytes(item.bytes)} of{" "}
                  {formatBytes(item.cap)}
                  {item.over && " · over capacity"}
                </span>
              </div>
              <svg viewBox={`0 0 ${WIDTH} 12`} preserveAspectRatio="none" aria-hidden="true">
                <rect className="track" x={0} y={0} width={WIDTH} height={12} rx={6} />
                <rect className={`seg seg-${item.tier}`} x={0} y={0} width={fill * WIDTH} height={12} rx={6} />
              </svg>
            </div>
          )
        })}
      </div>
    </section>
  )
}
