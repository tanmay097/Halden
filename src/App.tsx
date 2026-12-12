import { useEffect, useMemo, useState } from "react"
import { capacities, tierUsage, type Budget } from "./budget.ts"
import { BudgetChart } from "./components/BudgetChart.tsx"
import { Detail } from "./components/Detail.tsx"
import { Onboarding } from "./components/Onboarding.tsx"
import { Splash } from "./components/Splash.tsx"
import { ThemeToggle } from "./components/ThemeToggle.tsx"
import { applyTheme, initialTheme, type Theme } from "./theme.ts"
import { TierBoard } from "./components/TierBoard.tsx"
import { Timeline } from "./components/Timeline.tsx"
import { UploadDialog } from "./components/UploadDialog.tsx"
import { buildExamples } from "./examples.ts"
import { formatBytes } from "./format.ts"
import { clearBlobs, deleteBlob, downloadBlob, getBlob, MAX_STORED_BYTES, putBlob } from "./files.ts"
import { loadState, saveState } from "./store.ts"
import {
  DEFAULT_POLICY,
  LARGE_BYTES,
  normalizePolicy,
  placeAll,
  type PlacedStudy,
  type Policy,
  type Study,
} from "./tiering.ts"

export default function App() {
  const [boot] = useState(() => {
    const loaded = loadState(new Date())
    return {
      studies: loaded.studies,
      policy: loaded.policy,
      budget: loaded.budget,
      selectedId: mostRecent(loaded.studies),
      now: new Date(),
    }
  })
  const [studies, setStudies] = useState<Study[]>(boot.studies)
  const [policy, setPolicy] = useState<Policy>(boot.policy)
  const [budget, setBudget] = useState<Budget | null>(boot.budget)
  const [editingBudget, setEditingBudget] = useState(false)
  const [splash, setSplash] = useState(true)
  const [onboardStep, setOnboardStep] = useState<1 | 2>(2)
  const [theme, setTheme] = useState<Theme>(initialTheme)
  const caps = useMemo(() => (budget ? capacities(budget) : null), [budget])
  const [selectedId, setSelectedId] = useState<string | null>(boot.selectedId)
  const [now, setNow] = useState(boot.now)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [armRestore, setArmRestore] = useState(false)
  const placed = useMemo<PlacedStudy[]>(() => placeAll(studies, policy, caps, now), [studies, policy, caps, now])
  const usage = useMemo(() => (budget ? tierUsage(placed, budget) : []), [placed, budget])
  const selected = placed.find((item) => item.study.id === selectedId) ?? null
  const totalBytes = studies.reduce((sum, study) => sum + study.sizeBytes, 0)
  const onlyExamples = studies.length > 0 && studies.every((study) => study.example)

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  useEffect(() => {
    saveState(studies, policy, budget)
  }, [studies, policy, budget])

  useEffect(() => {
    if (!uploadOpen) return
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setUploadOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [uploadOpen])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (uploadOpen || splash || !budget || editingBudget) return
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
      const target = event.target
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return
      }
      const ordered = placed.slice().sort((a, b) => {
        return a.study.studyDate.localeCompare(b.study.studyDate) || a.study.patientName.localeCompare(b.study.patientName)
      })
      if (ordered.length === 0) return
      const index = ordered.findIndex((item) => item.study.id === selectedId)
      if (index === -1) {
        const fallback = event.key === "ArrowRight" ? ordered[0] : ordered[ordered.length - 1]
        setSelectedId(fallback.study.id)
        return
      }
      const next = ordered[index + (event.key === "ArrowRight" ? 1 : -1)]
      if (!next) return
      event.preventDefault()
      setSelectedId(next.study.id)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [placed, selectedId, uploadOpen, splash, budget, editingBudget])

  function commitPolicy(next: Policy) {
    const normalized = normalizePolicy(next)
    if (JSON.stringify(normalized) === JSON.stringify(policy)) return
    const changedAt = new Date()
    const moves = capacityMoves(placed, placeAll(studies, normalized, caps, changedAt), null)
    setNow(changedAt)
    setPolicy(normalized)
    setNotice(`Tiers recalculated from the retention rules.${moves}`)
  }

  function openStudy(id: string) {
    const current = studies.find((study) => study.id === id)
    if (!current) return
    const openedAt = new Date()
    const next: Study = {
      ...current,
      accessCount: current.accessCount + 1,
      lastAccessed: openedAt.toISOString(),
    }
    const nextStudies = studies.map((study) => (study.id === id ? next : study))
    const beforeAll = placeAll(studies, policy, caps, openedAt)
    const afterAll = placeAll(nextStudies, policy, caps, openedAt)
    const before = beforeAll.find((item) => item.study.id === id)!.placement
    const after = afterAll.find((item) => item.study.id === id)!.placement
    const others = capacityMoves(beforeAll, afterAll, id)
    setNow(openedAt)
    setStudies(nextStudies)
    if (before.tier === after.tier) {
      setNotice(`${current.patientName} opened. Still on ${after.tier} storage.${others}`)
    } else {
      setNotice(`${current.patientName} moved from ${before.tier} to ${after.tier} storage after this open.${others}`)
    }
  }

  async function downloadStudy(id: string) {
    const study = studies.find((item) => item.id === id)
    if (!study) return
    const blob = await getBlob(id)
    if (!blob) {
      setNotice("No file copy is stored for this study.")
      return
    }
    await downloadBlob(blob, study.fileName)
  }

  function removeStudy(id: string) {
    const study = studies.find((item) => item.id === id)
    setStudies((prev) => prev.filter((item) => item.id !== id))
    setSelectedId((current) => {
      if (current !== id) return current
      return mostRecent(studies.filter((item) => item.id !== id))
    })
    if (study?.stored) void deleteBlob(id).catch(() => undefined)
    setNotice(`${study?.patientName ?? "Study"} removed from the archive.`)
  }

  function addStudy(study: Study, file: File | null) {
    const addedAt = new Date()
    const beforeAll = placeAll(studies, policy, caps, addedAt)
    const afterAll = placeAll([...studies, study], policy, caps, addedAt)
    const placement = afterAll[afterAll.length - 1].placement
    const others = capacityMoves(beforeAll, afterAll, study.id)
    setNow(addedAt)
    setStudies((prev) => [...prev, study])
    setSelectedId(study.id)
    setUploadOpen(false)
    const sizeNote = !file
      ? ` Simulated at ${formatBytes(study.sizeBytes)}, with no file stored.`
      : file.size > MAX_STORED_BYTES
        ? " The file is over 250 MB, so only the record was kept."
        : study.simulatedSize
          ? ` Simulated at ${formatBytes(study.sizeBytes)}.`
          : ""
    setNotice(`${study.patientName} added to ${placement.tier} storage.${others}${sizeNote}`)
    if (!file || file.size > MAX_STORED_BYTES) return
    void putBlob(study.id, file)
      .then(() => {
        setStudies((prev) => {
          if (!prev.some((item) => item.id === study.id)) {
            void deleteBlob(study.id)
            return prev
          }
          return prev.map((item) => (item.id === study.id ? { ...item, stored: true } : item))
        })
      })
      .catch(() => {
        setNotice(`${study.patientName} was added, but this browser could not store a copy of the file.`)
      })
  }

  async function restoreExamples() {
    try {
      await clearBlobs()
    } catch {
      // The catalog still resets if browser storage cannot be cleared.
    }
    const restoredAt = new Date()
    const examples = buildExamples(restoredAt)
    setNow(restoredAt)
    setStudies(examples)
    setPolicy(DEFAULT_POLICY)
    setBudget(null)
    setEditingBudget(false)
    setOnboardStep(1)
    setSelectedId(mostRecent(examples))
    setArmRestore(false)
    setNotice("Example studies restored. Uploads in this browser were cleared.")
  }

  function saveBudget(next: Budget) {
    const savedAt = new Date()
    const moves = capacityMoves(placed, placeAll(studies, policy, capacities(next), savedAt), null)
    const firstRun = budget === null
    setBudget(next)
    setEditingBudget(false)
    setNow(savedAt)
    setNotice(firstRun ? `Budget set. Tier capacities allocated.${moves}` : `Budget updated. Tiers recalculated.${moves}`)
  }

  const themeToggle = <ThemeToggle theme={theme} onChange={setTheme} />

  if (splash) {
    return (
      <>
        {themeToggle}
        <Splash
          onStart={() => {
            setSplash(false)
            setOnboardStep(1)
            if (budget) setEditingBudget(true)
          }}
        />
      </>
    )
  }

  if (!budget || editingBudget) {
    return (
      <>
        {themeToggle}
        <Onboarding
          key={onboardStep}
          initial={editingBudget ? budget : null}
          startStep={onboardStep}
          onDone={saveBudget}
          onCancel={editingBudget ? () => setEditingBudget(false) : undefined}
        />
      </>
    )
  }

  return (
    <>
    {themeToggle}
    <div className="page">
      <header className="top">
        <div className="brand">
          <p className="eyebrow">PACS archive</p>
          <h1>Halden</h1>
          <p>CT and MRI studies across hot, warm, and cold storage.</p>
        </div>
        <div className="policy" aria-label="Retention rules">
          <NumberField
            label="Keep for"
            value={policy.retentionYears}
            min={1}
            max={30}
            suffix="years"
            onCommit={(value) => commitPolicy({ ...policy, retentionYears: value })}
          />
          <NumberField
            label="Hot for"
            value={policy.hotDays}
            min={7}
            max={policy.warmYears * 365}
            suffix="days"
            onCommit={(value) => commitPolicy({ ...policy, hotDays: value })}
          />
          <NumberField
            label="Warm for"
            value={policy.warmYears}
            min={1}
            max={policy.retentionYears}
            suffix="years"
            onCommit={(value) => commitPolicy({ ...policy, warmYears: value })}
          />
        </div>
        <div className="top-actions">
          <p className="totals">{studies.length} studies · {formatBytes(totalBytes)}</p>
          <button type="button" className="primary" onClick={() => setUploadOpen(true)}>
            Upload study
          </button>
        </div>
      </header>

      <p className="lede">
        Drag the timeline to move through years. A critical patient always stays on hot storage.
        Other studies move by age, the wording and size of the file, and how often they are opened.
        {onlyExamples && " Example studies are loaded so the timeline has something to scroll. Uploads are saved in this browser."}
        {!onlyExamples && studies.length > 0 && " Saved in this browser."}
      </p>

      {notice && (
        <p className="notice" role="status">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)}>Dismiss</button>
        </p>
      )}

      <Timeline studies={placed} selectedId={selectedId} now={now} onSelect={setSelectedId} />
      <Detail
        item={selected}
        now={now}
        retentionYears={policy.retentionYears}
        onOpen={openStudy}
        onDownload={(id) => void downloadStudy(id)}
        onRemove={removeStudy}
      />
      <BudgetChart
        budget={budget}
        usage={usage}
        onChangeBudget={() => {
          setOnboardStep(2)
          setEditingBudget(true)
        }}
      />
      <TierBoard studies={placed} selectedId={selectedId} onSelect={setSelectedId} caps={caps} />

      <details className="rules">
        <summary>How placement works</summary>
        <ul>
          <li>A critical patient is always kept on hot storage.</li>
          <li>
            Under {policy.hotDays} days, a study starts on hot. Up to {policy.warmYears} {policy.warmYears === 1 ? "year" : "years"}, it starts on warm.
            After that it starts on cold. Studies are kept for {policy.retentionYears} years; older ones stay on cold and are marked past retention.
          </li>
          <li>
            Routine or screening wording steps a study toward cheaper storage. A file of {formatBytes(LARGE_BYTES)} or more that has been opened fewer than twice does the same, once it is older than {policy.hotDays} days.
          </li>
          <li>
            A study nobody has opened, once it is older than {policy.hotDays} days, steps toward cheaper storage.
            The first open brings it back to the tier for its age. If age had already put it on cold, that open moves it up to warm.
            A second recent open, or 3 opens at any time, moves it up another tier.
            {policy.promoteOpens} or more opens, with the latest in the last {policy.recentDays} days, moves it up two tiers.
            A lift from a recent open wears off after {policy.recentDays} quiet days unless the study has been opened at least 3 times.
          </li>
          <li>
            Each tier has a capacity set by its share of the monthly budget. When hot storage is full, its least-opened
            study moves to warm; when warm is full, its least-opened study moves to cold. Fewest opens go first, then the
            longest since the last open, then the oldest study. Critical patients are never moved.
          </li>
        </ul>
        <button
          type="button"
          className="quiet"
          onClick={() => {
            if (!armRestore) {
              setArmRestore(true)
              return
            }
            void restoreExamples()
          }}
        >
          {armRestore ? "Confirm restore examples" : "Restore examples"}
        </button>
      </details>

      {uploadOpen && <UploadDialog policy={policy} studies={studies} caps={caps} onClose={() => setUploadOpen(false)} onAdd={addStudy} />}
    </div>
    </>
  )
}

function NumberField({
  label,
  value,
  min,
  max,
  suffix,
  onCommit,
}: {
  label: string
  value: number
  min: number
  max: number
  suffix: string
  onCommit: (value: number) => void
}) {
  return (
    <label className="number-field">
      <span>{label}</span>
      <input
        key={value}
        inputMode="numeric"
        min={min}
        max={max}
        defaultValue={value}
        onBlur={(event) => {
          const next = Number(event.currentTarget.value)
          if (!Number.isFinite(next)) {
            event.currentTarget.value = String(value)
            return
          }
          onCommit(next)
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur()
        }}
      />
      <span>{suffix}</span>
    </label>
  )
}

/** Sentence listing studies whose tier changed between two placements, skipping one id. */
function capacityMoves(before: PlacedStudy[], after: PlacedStudy[], skipId: string | null): string {
  const tiers = new Map(before.map((item) => [item.study.id, item.placement.tier]))
  const moved = after.filter((item) => {
    const was = tiers.get(item.study.id)
    return item.study.id !== skipId && was !== undefined && was !== item.placement.tier
  })
  if (moved.length === 0) return ""
  const shown = moved.slice(0, 3).map((item) => {
    return `${item.study.patientName} ${tiers.get(item.study.id)} → ${item.placement.tier}`
  })
  const more = moved.length > 3 ? ` and ${moved.length - 3} more` : ""
  return ` Also moved: ${shown.join(", ")}${more}.`
}

function mostRecent(studies: Study[]): string | null {
  return studies.slice().sort((a, b) => b.studyDate.localeCompare(a.studyDate))[0]?.id ?? null
}
