import { useEffect, useRef, useState, type FormEvent } from "react"
import { descriptionFrom, readDicomHeader } from "../dicom.ts"
import { MAX_STORED_BYTES } from "../files.ts"
import { formatBytes, isoDate } from "../format.ts"
import { placeAll, tierLabel, type Modality, type Policy, type Study, type TierCaps } from "../tiering.ts"
import { YearScrubber } from "./YearScrubber.tsx"

type UploadDialogProps = {
  policy: Policy
  studies: Study[]
  caps: TierCaps | null
  onClose: () => void
  onAdd: (study: Study, file: File | null) => void
}

export function UploadDialog({ policy, studies, caps, onClose, onAdd }: UploadDialogProps) {
  const dialogRef = useRef<HTMLFormElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [over, setOver] = useState(false)
  const [reading, setReading] = useState(false)
  const [note, setNote] = useState("")
  const [error, setError] = useState("")
  const [patientName, setPatientName] = useState("")
  const [mrn, setMrn] = useState("")
  const [critical, setCritical] = useState(false)
  const [today] = useState(() => new Date())
  const [modality, setModality] = useState<Modality>("CT")
  const [studyDate, setStudyDate] = useState(() => isoDate(today))
  const [description, setDescription] = useState("")
  const [bodyPart, setBodyPart] = useState("")
  const [simSize, setSimSize] = useState("")
  const [simUnit, setSimUnit] = useState<"MB" | "GB">("GB")
  const simValue = Number(simSize)
  const simBytes =
    simSize.trim() !== "" && Number.isFinite(simValue) && simValue > 0
      ? Math.round(simValue * (simUnit === "GB" ? 1024 ** 3 : 1024 ** 2))
      : null

  useEffect(() => {
    dialogRef.current?.focus()
    const previous = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = previous
    }
  }, [])

  async function takeFile(next: File, extraCount: number) {
    setFile(next)
    setError("")
    setReading(true)
    setNote(extraCount > 0 ? "Only the first file was used. " : "")
    try {
      const result = await readDicomHeader(next)
      if (result.kind === "not-dicom") {
        const guessed = modalityFromName(next.name)
        if (guessed) setModality(guessed)
        setNote((current) => `${current}No DICOM header found. Enter the study details. The file size still affects the tier.`)
        return
      }
      const header = result.header
      if (header.patientName) setPatientName(header.patientName)
      if (header.patientId) setMrn(header.patientId)
      if (header.studyDate) setStudyDate(header.studyDate)
      if (header.bodyPart) setBodyPart(header.bodyPart)
      const text = descriptionFrom(header)
      if (text) setDescription(text)
      const fromHeader = modalityFromCode(header.modality)
      if (fromHeader) {
        setModality(fromHeader)
        setNote((current) => `${current}Read from the DICOM header${header.modality ? ` (${header.modality})` : ""}.`)
      } else if (header.modality) {
        setNote((current) => `${current}Header modality is ${header.modality}. This archive keeps CT and MRI, so choose one.`)
      } else {
        setNote((current) => `${current}DICOM header found. Check the fields before adding the study.`)
      }
    } catch {
      setNote("The header could not be read. Enter the study details. The file size still affects the tier.")
    } finally {
      setReading(false)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!file && simBytes === null) {
      setError("Choose a CT or MRI file, or enter a simulated size.")
      return
    }
    if (!patientName.trim() || !mrn.trim() || !studyDate) {
      setError("Add the patient name, MRN, and study date.")
      return
    }
    const study: Study = {
      id: crypto.randomUUID(),
      patientName: patientName.trim(),
      mrn: mrn.trim(),
      critical,
      modality,
      studyDate,
      description: description.trim(),
      bodyPart: bodyPart.trim(),
      sizeBytes: simBytes ?? file?.size ?? 0,
      fileName: file?.name || `simulated-${modality.toLowerCase()}`,
      accessCount: 0,
      lastAccessed: null,
      createdAt: today.toISOString(),
      example: false,
      stored: false,
      simulatedSize: simBytes !== null,
    }
    onAdd(study, file)
  }

  const draft: Study = {
    id: "draft",
    patientName: patientName.trim() || "This patient",
    mrn: mrn.trim() || "—",
    critical,
    modality,
    studyDate: studyDate || isoDate(today),
    description: description.trim(),
    bodyPart: bodyPart.trim(),
    sizeBytes: simBytes ?? file?.size ?? 0,
    fileName: file?.name ?? "study",
    accessCount: 0,
    lastAccessed: null,
    createdAt: today.toISOString(),
    example: false,
    stored: false,
  }
  const previewAll = placeAll([...studies, draft], policy, caps, today)
  const preview = previewAll[previewAll.length - 1].placement
  const before = caps ? placeAll(studies, policy, caps, today) : []
  const pushed = before
    .map((item, index) => ({ item, after: previewAll[index].placement.tier }))
    .filter(({ item, after }) => item.placement.tier !== after)

  return (
    <div className="backdrop" onMouseDown={onClose}>
      <form
        ref={dialogRef}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-title"
        tabIndex={-1}
        onSubmit={submit}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="dialog-scroll">
        <div className="dialog-head">
          <div>
            <p className="eyebrow">New study</p>
            <h2 id="upload-title">Upload</h2>
          </div>
          <button type="button" className="quiet" onClick={onClose}>Close</button>
        </div>
        <p className="dialog-copy">
          Add a CT or MRI. Mark the patient critical if the study must stay on hot storage.
          Files over {formatBytes(MAX_STORED_BYTES)} are indexed by size and header without a second copy in the browser.
        </p>

        <label
          className={over ? "drop over" : "drop"}
          onDragOver={(event) => {
            event.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => {
            event.preventDefault()
            setOver(false)
            const files = [...event.dataTransfer.files]
            if (files[0]) void takeFile(files[0], files.length - 1)
          }}
        >
          <input
            className="file-input"
            type="file"
            onChange={(event) => {
              const files = [...(event.target.files ?? [])]
              if (files[0]) void takeFile(files[0], files.length - 1)
              event.target.value = ""
            }}
          />
          <strong>{file ? file.name : "Drop a CT or MRI here"}</strong>
          <span>{file ? formatBytes(file.size) : "DICOM or any large file. One study at a time."}</span>
        </label>
        <div className="sim-size">
          <label className="field" htmlFor="sim-size">
            Simulated size
            <span className="sim-size-row">
              <input
                id="sim-size"
                inputMode="decimal"
                placeholder={file ? formatBytes(file.size) : "e.g. 1.5"}
                value={simSize}
                onChange={(event) => setSimSize(event.target.value)}
              />
              <span className="segmented" role="group" aria-label="Size unit">
                {(["MB", "GB"] as const).map((unit) => (
                  <button key={unit} type="button" aria-pressed={simUnit === unit} onClick={() => setSimUnit(unit)}>
                    {unit}
                  </button>
                ))}
              </span>
            </span>
          </label>
          <p className="hint">
            {simBytes !== null
              ? `Placed as a ${formatBytes(simBytes)} study${file ? `; the real ${formatBytes(file.size)} file is still kept` : "; no file is needed"}. Use this to fill a tier and watch studies move down.`
              : "Optional. Overrides the file size for placement and capacity, so you can simulate large CT and MRI studies. With a size entered, a file is optional."}
          </p>
        </div>
        {reading && <p className="note">Reading the DICOM header…</p>}
        {note && !reading && <p className="note">{note}</p>}

        <button
          type="button"
          className={critical ? "critical-toggle on" : "critical-toggle"}
          aria-pressed={critical}
          onClick={() => setCritical((value) => !value)}
        >
          <span className="switch" aria-hidden="true"><i /></span>
          <span>
            <strong>Critical patient</strong>
            <small>Stays on hot storage, even if the study is old, large, or rarely opened.</small>
          </span>
        </button>

        <div className="field-grid">
          <label className="field">
            Patient name
            <input value={patientName} onChange={(event) => setPatientName(event.target.value)} autoComplete="off" />
          </label>
          <label className="field">
            MRN
            <input value={mrn} onChange={(event) => setMrn(event.target.value)} autoComplete="off" />
          </label>
          <div className="field">
            Modality
            <div className="segmented" role="group" aria-label="Modality">
              {(["CT", "MRI"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={modality === option}
                  onClick={() => setModality(option)}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            Month and day
            <input type="date" value={studyDate} onChange={(event) => setStudyDate(event.target.value)} />
          </label>
          <div className="field span-2">
            Year
            <YearScrubber value={studyDate} maxYear={today.getFullYear()} onChange={setStudyDate} />
          </div>
          <label className="field span-2">
            Description
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="e.g. CT head trauma, or MRI brain screening"
            />
          </label>
          <label className="field span-2">
            Body part
            <input value={bodyPart} onChange={(event) => setBodyPart(event.target.value)} placeholder="Optional" />
          </label>
        </div>

        <div className="preview" data-tier={preview.tier}>
          <strong>Will be placed on {tierLabel(preview.tier).toLowerCase()}</strong>
          <p>{preview.reason}</p>
          {pushed.length > 0 && (
            <p>
              Adding it fills the tier, so{" "}
              {pushed
                .map(({ item, after }) => `${item.study.patientName} moves from ${item.placement.tier} to ${after}`)
                .join(", ")}
              .
            </p>
          )}
          {!file && simBytes === null && (
            <p>Choose a file or enter a simulated size to include it. Large files can step down after the hot window.</p>
          )}
        </div>
        {error && <p className="form-error">{error}</p>}
        </div>

        <div className="dialog-actions">
          <button type="button" className="quiet" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={reading}>
            Add to archive
          </button>
        </div>
      </form>
    </div>
  )
}

function modalityFromCode(code: string | undefined): Modality | null {
  if (!code) return null
  const normalized = code.toUpperCase()
  if (normalized === "CT") return "CT"
  if (normalized === "MR" || normalized === "MRI") return "MRI"
  return null
}

function modalityFromName(name: string): Modality | null {
  const lower = name.toLowerCase()
  if (lower.includes("mri") || /(^|[^a-z])mr([^a-z]|$)/.test(lower)) return "MRI"
  if (lower.includes("ct")) return "CT"
  return null
}
