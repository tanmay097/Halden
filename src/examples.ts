import { addDays, isoDate } from "./format.ts"
import type { Modality, Study } from "./tiering.ts"

const MB = 1024 * 1024
const GB = 1024 * MB

type ExampleInput = {
  id: string
  patientName: string
  mrn: string
  critical?: boolean
  modality: Modality
  dayOffset: number
  description: string
  bodyPart: string
  sizeBytes: number
  accessCount?: number
  lastAccessOffset?: number
}

const EXAMPLES: ExampleInput[] = [
  {
    id: "ex-elena",
    patientName: "Elena Voss",
    mrn: "104482",
    critical: true,
    modality: "MRI",
    dayOffset: -2,
    description: "Brain MRI, stroke protocol",
    bodyPart: "Brain",
    sizeBytes: 240 * MB,
    accessCount: 2,
    lastAccessOffset: -1,
  },
  {
    id: "ex-jonas",
    patientName: "Jonas Adeyemi",
    mrn: "228191",
    modality: "CT",
    dayOffset: -5,
    description: "CT pulmonary angiogram, suspected PE",
    bodyPart: "Chest",
    sizeBytes: 680 * MB,
    accessCount: 1,
    lastAccessOffset: -4,
  },
  {
    id: "ex-priya",
    patientName: "Priya Raman",
    mrn: "330012",
    modality: "CT",
    dayOffset: -22,
    description: "CT head trauma with hemorrhage",
    bodyPart: "Head",
    sizeBytes: 410 * MB,
    accessCount: 5,
    lastAccessOffset: -1,
  },
  {
    id: "ex-chris",
    patientName: "Chris Daley",
    mrn: "441290",
    modality: "MRI",
    dayOffset: -11,
    description: "MRI lumbar spine",
    bodyPart: "Spine",
    sizeBytes: 1.4 * GB,
    accessCount: 0,
  },
  {
    id: "ex-marta",
    patientName: "Marta Klein",
    mrn: "118833",
    modality: "CT",
    dayOffset: -53,
    description: "CT abdomen pelvis routine follow-up",
    bodyPart: "Abdomen",
    sizeBytes: 900 * MB,
    accessCount: 0,
  },
  {
    id: "ex-owen",
    patientName: "Owen Blake",
    mrn: "552100",
    modality: "MRI",
    dayOffset: -194,
    description: "MRI knee",
    bodyPart: "Knee",
    sizeBytes: 380 * MB,
    accessCount: 2,
    lastAccessOffset: -130,
  },
  {
    id: "ex-ibrahim",
    patientName: "Ibrahim Nasser",
    mrn: "612440",
    modality: "CT",
    dayOffset: -160,
    description: "CT renal stone protocol",
    bodyPart: "Abdomen",
    sizeBytes: 220 * MB,
    accessCount: 0,
  },
  {
    id: "ex-sofia",
    patientName: "Sofia Alvarez",
    mrn: "663421",
    modality: "CT",
    dayOffset: -254,
    description: "CT chest abdomen pelvis",
    bodyPart: "Chest",
    sizeBytes: 2.1 * GB,
    accessCount: 0,
  },
  {
    id: "ex-samir",
    patientName: "Samir Shah",
    mrn: "512009",
    modality: "MRI",
    dayOffset: -102,
    description: "MRI liver screening",
    bodyPart: "Liver",
    sizeBytes: 1.1 * GB,
    accessCount: 3,
    lastAccessOffset: -11,
  },
  {
    id: "ex-peter",
    patientName: "Peter Walsh",
    mrn: "700441",
    modality: "MRI",
    dayOffset: -133,
    description: "MRI shoulder",
    bodyPart: "Shoulder",
    sizeBytes: 290 * MB,
    accessCount: 4,
    lastAccessOffset: -3,
  },
  {
    id: "ex-helen",
    patientName: "Helen Cho",
    mrn: "229014",
    modality: "MRI",
    dayOffset: -487,
    description: "MRI brain annual screening",
    bodyPart: "Brain",
    sizeBytes: 520 * MB,
    accessCount: 1,
    lastAccessOffset: -470,
  },
  {
    id: "ex-david",
    patientName: "David Okonkwo",
    mrn: "774120",
    modality: "CT",
    dayOffset: -700,
    description: "CT aorta surveillance",
    bodyPart: "Aorta",
    sizeBytes: 1.2 * GB,
    accessCount: 0,
  },
  {
    id: "ex-clara",
    patientName: "Clara Nguyen",
    mrn: "600332",
    modality: "CT",
    dayOffset: -770,
    description: "CT sinus",
    bodyPart: "Sinus",
    sizeBytes: 180 * MB,
    accessCount: 0,
  },
  {
    id: "ex-amira",
    patientName: "Amira Hassan",
    mrn: "880012",
    modality: "MRI",
    dayOffset: -1040,
    description: "MRI brain",
    bodyPart: "Brain",
    sizeBytes: 600 * MB,
    accessCount: 6,
    lastAccessOffset: -2,
  },
  {
    id: "ex-nina",
    patientName: "Nina Berg",
    mrn: "427711",
    critical: true,
    modality: "CT",
    dayOffset: -1620,
    description: "CT trauma whole body",
    bodyPart: "Body",
    sizeBytes: 3.2 * GB,
    accessCount: 1,
    lastAccessOffset: -1619,
  },
  {
    id: "ex-george",
    patientName: "George Iyer",
    mrn: "190283",
    modality: "CT",
    dayOffset: -1320,
    description: "CT chest lung nodule surveillance",
    bodyPart: "Chest",
    sizeBytes: 1.6 * GB,
    accessCount: 0,
  },
  {
    id: "ex-ruth",
    patientName: "Ruth Pell",
    mrn: "201144",
    modality: "MRI",
    dayOffset: -1860,
    description: "MRI pelvis",
    bodyPart: "Pelvis",
    sizeBytes: 800 * MB,
    accessCount: 1,
    lastAccessOffset: -1700,
  },
  {
    id: "ex-leo",
    patientName: "Leo Martins",
    mrn: "318800",
    modality: "CT",
    dayOffset: -2820,
    description: "CT head",
    bodyPart: "Head",
    sizeBytes: 300 * MB,
    accessCount: 0,
  },
]

export function buildExamples(now: Date): Study[] {
  return EXAMPLES.map((example) => {
    const accessCount = example.accessCount ?? 0
    const lastAccessed =
      accessCount > 0 && example.lastAccessOffset != null
        ? addDays(now, example.lastAccessOffset).toISOString()
        : null
    return {
      id: example.id,
      patientName: example.patientName,
      mrn: example.mrn,
      critical: example.critical ?? false,
      modality: example.modality,
      studyDate: isoDate(addDays(now, example.dayOffset)),
      description: example.description,
      bodyPart: example.bodyPart,
      sizeBytes: Math.round(example.sizeBytes),
      fileName: `${example.modality}_${example.bodyPart}_${example.mrn}.dcm`,
      accessCount,
      lastAccessed,
      createdAt: now.toISOString(),
      example: true,
      stored: false,
    }
  })
}
