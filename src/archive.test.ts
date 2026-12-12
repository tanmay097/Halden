import { parseDicom } from "./dicom.ts"
import { buildExamples } from "./examples.ts"
import { addDays, isoDate, replaceYear } from "./format.ts"
import { classifyContent, DEFAULT_POLICY, place, type Study } from "./tiering.ts"

const now = new Date(2026, 11, 12, 12, 0, 0)

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function study(overrides: Partial<Study> & Pick<Study, "studyDate" | "description" | "sizeBytes">): Study {
  return {
    id: "s",
    patientName: "Test Patient",
    mrn: "1",
    critical: false,
    modality: "CT",
    bodyPart: "",
    fileName: "test.dcm",
    accessCount: 0,
    lastAccessed: null,
    createdAt: now.toISOString(),
    example: false,
    stored: false,
    ...overrides,
  }
}

function element(group: number, element: number, vr: string, value: string): Uint8Array {
  const raw = new TextEncoder().encode(value)
  const even = raw.length + (raw.length % 2)
  const data = new Uint8Array(even)
  data.set(raw)
  if (even !== raw.length) data[even - 1] = vr === "UI" ? 0 : 0x20
  const long = vr === "SQ"
  const out = new Uint8Array((long ? 12 : 8) + even)
  const view = new DataView(out.buffer)
  view.setUint16(0, group, true)
  view.setUint16(2, element, true)
  out[4] = vr.charCodeAt(0)
  out[5] = vr.charCodeAt(1)
  if (long) view.setUint32(8, even, true)
  else view.setUint16(6, even, true)
  out.set(data, long ? 12 : 8)
  return out
}

function implicit(group: number, element: number, value: string): Uint8Array {
  const raw = new TextEncoder().encode(value)
  const even = raw.length + (raw.length % 2)
  const data = new Uint8Array(even)
  data.set(raw)
  if (even !== raw.length) data[even - 1] = 0x20
  const out = new Uint8Array(8 + even)
  const view = new DataView(out.buffer)
  view.setUint16(0, group, true)
  view.setUint16(2, element, true)
  view.setUint32(4, even, true)
  out.set(data, 8)
  return out
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function dicom(parts: Uint8Array[]): Uint8Array {
  return concat([new Uint8Array(128), new TextEncoder().encode("DICM"), ...parts])
}

const expected = new Map<string, "hot" | "warm" | "cold">([
  ["ex-elena", "hot"],
  ["ex-jonas", "hot"],
  ["ex-priya", "hot"],
  ["ex-chris", "hot"],
  ["ex-marta", "warm"],
  ["ex-owen", "warm"],
  ["ex-ibrahim", "cold"],
  ["ex-sofia", "cold"],
  ["ex-samir", "warm"],
  ["ex-peter", "hot"],
  ["ex-helen", "cold"],
  ["ex-david", "cold"],
  ["ex-clara", "cold"],
  ["ex-amira", "hot"],
  ["ex-nina", "hot"],
  ["ex-george", "cold"],
  ["ex-ruth", "cold"],
  ["ex-leo", "cold"],
])

const examples = buildExamples(now)
const tiers = new Set<"hot" | "warm" | "cold">()
for (const example of examples) {
  const placement = place(example, DEFAULT_POLICY, now)
  tiers.add(placement.tier)
  const want = expected.get(example.id)
  check(want === placement.tier, `${example.id} expected ${want}, got ${placement.tier}: ${placement.reason}`)
}
check(tiers.has("hot") && tiers.has("warm") && tiers.has("cold"), "examples should occupy every tier")
check(place(examples.find((item) => item.id === "ex-leo")!, DEFAULT_POLICY, now).pastRetention, "leo is past the keep")
check(!place(examples.find((item) => item.id === "ex-nina")!, DEFAULT_POLICY, now).pastRetention, "nina is inside the keep")

const oldQuiet = study({
  studyDate: "2022-01-01",
  description: "CT chest",
  sizeBytes: 20 * 1024 * 1024,
})
check(place(oldQuiet, DEFAULT_POLICY, now).tier === "cold", "old quiet study starts cold")

const opened = {
  ...oldQuiet,
  accessCount: 1,
  lastAccessed: now.toISOString(),
}
check(place(opened, DEFAULT_POLICY, now).tier === "warm", "one recent open lifts cold to warm")
check(place(opened, DEFAULT_POLICY, addDays(now, 20)).tier === "cold", "a single open wears off")

const frequent = {
  ...oldQuiet,
  accessCount: 4,
  lastAccessed: now.toISOString(),
}
check(place(frequent, DEFAULT_POLICY, now).tier === "hot", "four recent opens reach hot")

const quietWarm = study({
  studyDate: isoDate(addDays(now, -160)),
  description: "CT renal stone protocol",
  sizeBytes: 20 * 1024 * 1024,
})
check(place(quietWarm, DEFAULT_POLICY, now).tier === "cold", "an unopened warm-window study steps down to cold")
const openedOnce = { ...quietWarm, accessCount: 1, lastAccessed: now.toISOString() }
check(place(openedOnce, DEFAULT_POLICY, now).tier === "warm", "the first open returns it to the age tier")

const routine = study({
  studyDate: "2026-12-01",
  description: "MRI brain annual screening",
  sizeBytes: 80 * 1024 * 1024,
  modality: "MRI",
})
check(place(routine, DEFAULT_POLICY, now).tier === "warm", "a new routine study steps down to warm")

const critical = { ...oldQuiet, critical: true, patientName: "Nina Berg" }
check(place(critical, DEFAULT_POLICY, now).tier === "hot", "critical patients stay hot")

check(classifyContent("suspected finding") === "general", "suspected is not the word pe")
check(classifyContent("suspected PE") === "acute", "PE is acute")
check(classifyContent("prostate MRI") === "general", "prostate is not stat")
check(classifyContent("annual screening") === "routine", "screening is routine")
check(classifyContent("follow-up after dissection") === "general", "mixed wording stays general")

const header = parseDicom(dicom([
  element(0x0002, 0x0010, "UI", "1.2.840.10008.1.2.1"),
  element(0x0010, 0x0010, "PN", "Voss^Elena"),
  element(0x0010, 0x4000, "LT", "skip me"),
  element(0x0008, 0x1110, "SQ", ""),
  element(0x0008, 0x0060, "CS", "MR"),
  element(0x0008, 0x1030, "LO", "Brain MRI"),
  element(0x0008, 0x0020, "DA", "20261210"),
  element(0x0018, 0x0015, "CS", "BRAIN"),
]))
check(header.kind === "dicom", "explicit file is dicom")
if (header.kind === "dicom") {
  check(header.header.patientName === "Elena Voss", `name was ${header.header.patientName}`)
  check(header.header.modality === "MR", "modality")
  check(header.header.studyDescription === "Brain MRI", "description")
  check(header.header.studyDate === "2026-12-10", "date")
  check(header.header.bodyPart === "Brain", "body part")
}

const implicitHeader = parseDicom(dicom([
  element(0x0002, 0x0010, "UI", "1.2.840.10008.1.2"),
  implicit(0x0010, 0x0010, "Adeyemi^Jonas"),
  implicit(0x0008, 0x0060, "CT"),
]))
check(implicitHeader.kind === "dicom" && implicitHeader.header.patientName === "Jonas Adeyemi", "implicit name")
check(implicitHeader.kind === "dicom" && implicitHeader.header.modality === "CT", "implicit modality")
check(parseDicom(new Uint8Array(200)).kind === "not-dicom", "random bytes are not dicom")
check(replaceYear("2026-12-12", 1998) === "1998-12-12", "year drag keeps the month and day")
check(replaceYear("2024-02-29", 2023) === "2023-02-28", "leap day moves to the last day of February")

console.log("archive tests passed")
