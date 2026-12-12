import { formatBytes } from "../format.ts"
import { tierLabel, type PlacedStudy, type Tier, type TierCaps } from "../tiering.ts"

const COLUMNS: { tier: Tier; retrieval: string; cost: string }[] = [
  { tier: "hot", retrieval: "Opens immediately", cost: "Highest cost" },
  { tier: "warm", retrieval: "Short wait", cost: "Mid cost" },
  { tier: "cold", retrieval: "Slower retrieve", cost: "Lowest cost" },
]

type TierBoardProps = {
  studies: PlacedStudy[]
  selectedId: string | null
  onSelect: (id: string) => void
  caps?: TierCaps | null
}

export function TierBoard({ studies, selectedId, onSelect, caps }: TierBoardProps) {
  return (
    <section className="board" aria-label="Storage tiers">
      <div className="board-head">
        <h2>Storage tiers</h2>
        <p>
          Hot is fastest and costs the most. Cold is cheapest. Quiet, older studies move right.
          {caps && " When a tier is full, its least-opened studies move one tier down."}
        </p>
      </div>
      <div className="tiers">
        {COLUMNS.map((column) => {
          const items = studies
            .filter((item) => item.placement.tier === column.tier)
            .slice()
            .sort((a, b) => b.study.studyDate.localeCompare(a.study.studyDate))
          const bytes = items.reduce((sum, item) => sum + item.study.sizeBytes, 0)
          return (
            <section className="tier-column" data-tier={column.tier} key={column.tier}>
              <header className="tier-head">
                <div>
                  <h3>{tierLabel(column.tier)}</h3>
                  <p>{column.retrieval}</p>
                  <p>{column.cost}</p>
                </div>
                <p className="tier-stat">
                  <strong>{items.length}</strong>
                  <span>
                    {items.length === 1 ? "study" : "studies"} · {formatBytes(bytes)}
                    {caps && ` of ${formatBytes(caps[column.tier])}`}
                  </span>
                  {caps && bytes > caps[column.tier] && <span className="over-cap">Over capacity</span>}
                </p>
              </header>
              <div className="tier-list">
                {items.length === 0 && <p className="tier-empty">Nothing in {column.tier} storage.</p>}
                {items.map((item) => (
                  <button
                    type="button"
                    key={item.study.id}
                    className="tier-card"
                    data-tier={column.tier}
                    aria-pressed={item.study.id === selectedId}
                    onClick={() => onSelect(item.study.id)}
                  >
                    <span className="chip-top">
                      <span className="mod">{item.study.modality}</span>
                      {item.study.critical && <span className="crit">Critical</span>}
                      {item.placement.movedByCapacity && (
                        <span className="moved">Capacity move</span>
                      )}
                    </span>
                    <span className="who">{item.study.patientName}</span>
                    <span className="desc">{item.study.description || "No description"}</span>
                    <span className="when">{item.placement.summary}</span>
                  </button>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </section>
  )
}
