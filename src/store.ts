import { coerceBudget, type Budget } from "./budget.ts"
import { buildExamples } from "./examples.ts"
import { DEFAULT_POLICY, normalizePolicy, type Policy, type Study } from "./tiering.ts"

const KEY = "halden-archive-v1"

type State = { studies: Study[]; policy: Policy; budget: Budget | null }

export function loadState(now: Date): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return fresh(now)
    const parsed = JSON.parse(raw) as { studies?: unknown; policy?: Partial<Policy>; budget?: unknown }
    if (!Array.isArray(parsed.studies) || !parsed.policy) return fresh(now)
    const studies = parsed.studies.map(coerceStudy).filter((study) => study !== null)
    if (studies.length === 0) return fresh(now)
    return {
      studies,
      policy: normalizePolicy({ ...DEFAULT_POLICY, ...parsed.policy }),
      budget: coerceBudget(parsed.budget),
    }
  } catch {
    return fresh(now)
  }
}

export function saveState(studies: Study[], policy: Policy, budget: Budget | null): void {
  localStorage.setItem(KEY, JSON.stringify({ studies, policy, budget }))
}

function fresh(now: Date): State {
  return { studies: buildExamples(now), policy: DEFAULT_POLICY, budget: null }
}

function coerceStudy(value: unknown): Study | null {
  if (!value || typeof value !== "object") return null
  const study = value as Partial<Study>
  if (typeof study.id !== "string" || typeof study.patientName !== "string") return null
  if (study.modality !== "CT" && study.modality !== "MRI") return null
  if (typeof study.studyDate !== "string" || typeof study.sizeBytes !== "number") return null
  if (typeof study.accessCount !== "number") return null
  return {
    id: study.id,
    patientName: study.patientName,
    mrn: typeof study.mrn === "string" ? study.mrn : "",
    critical: Boolean(study.critical),
    modality: study.modality,
    studyDate: study.studyDate,
    description: typeof study.description === "string" ? study.description : "",
    bodyPart: typeof study.bodyPart === "string" ? study.bodyPart : "",
    sizeBytes: study.sizeBytes,
    fileName: typeof study.fileName === "string" ? study.fileName : "study",
    accessCount: study.accessCount,
    lastAccessed: typeof study.lastAccessed === "string" ? study.lastAccessed : null,
    createdAt: typeof study.createdAt === "string" ? study.createdAt : study.studyDate,
    example: Boolean(study.example),
    stored: Boolean(study.stored),
    simulatedSize: Boolean(study.simulatedSize),
  }
}
