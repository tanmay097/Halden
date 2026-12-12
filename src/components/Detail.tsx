import { useState } from "react"
import { fileStatus } from "../files.ts"
import { formatBytes, formatDate, formatLastAccess } from "../format.ts"
import { tierLabel, type PlacedStudy } from "../tiering.ts"

type DetailProps = {
  item: PlacedStudy | null
  now: Date
  retentionYears: number
  onOpen: (id: string) => void
  onDownload: (id: string) => void
  onRemove: (id: string) => void
}

export function Detail({ item, now, retentionYears, onOpen, onDownload, onRemove }: DetailProps) {
  const [armedId, setArmedId] = useState<string | null>(null)
  const armRemove = item !== null && armedId === item.study.id

  if (!item) {
    return (
      <section className="detail empty" aria-live="polite">
        <h2>Study</h2>
        <p>Select a study on the timeline to see why it sits on its tier.</p>
      </section>
    )
  }

  const { study, placement } = item
  return (
    <section className="detail" aria-live="polite">
      <div className="detail-title">
        <div>
          <p className="eyebrow">{study.modality}{study.bodyPart ? ` · ${study.bodyPart}` : ""}{study.example ? " · Example" : ""}</p>
          <h2>{study.patientName}</h2>
          <p className="mrn">MRN {study.mrn || "—"}</p>
        </div>
        <p className="result" data-tier={placement.tier}>
          <i />
          Placed on {tierLabel(placement.tier).toLowerCase()}
        </p>
      </div>

      <dl className="factors">
        {placement.factors.map((factor) => (
          <div key={factor.label}>
            <dt>{factor.label}</dt>
            <dd>{factor.value}</dd>
          </div>
        ))}
      </dl>

      <p className="reason">{placement.reason}</p>

      {placement.pastRetention && (
        <p className="stamp">
          Past the {retentionYears}-year keep.
          {study.critical
            ? " The critical flag still holds it on hot storage."
            : " It stays on cheaper storage unless people start opening it again."}
        </p>
      )}

      <dl className="facts">
        <div>
          <dt>Study date</dt>
          <dd>{formatDate(study.studyDate)}</dd>
        </div>
        <div>
          <dt>File</dt>
          <dd>
            {formatBytes(study.sizeBytes)}
            {study.simulatedSize ? " (simulated)" : ""} · {study.fileName}
          </dd>
        </div>
        <div>
          <dt>Opens</dt>
          <dd>
            {study.accessCount === 0 ? "None" : study.accessCount} · {formatLastAccess(study.lastAccessed, now)}
          </dd>
        </div>
      </dl>

      <p className="file-note">{fileStatus(study)}</p>

      <div className="detail-actions">
        <button type="button" className="primary" onClick={() => onOpen(study.id)}>
          Open
        </button>
        {study.stored && (
          <button type="button" className="quiet" onClick={() => onDownload(study.id)}>
            Download
          </button>
        )}
        <button
          type="button"
          className="quiet danger"
          onClick={() => {
            if (!armRemove) {
              setArmedId(study.id)
              return
            }
            onRemove(study.id)
          }}
        >
          {armRemove ? "Confirm remove" : "Remove"}
        </button>
      </div>
      <p className="hint">Opening records an access. Frequent recent opens move a study toward hot storage. One quiet stretch lets that lift wear off.</p>
    </section>
  )
}
