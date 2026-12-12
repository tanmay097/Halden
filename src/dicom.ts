export type DicomHeader = {
  patientName?: string
  patientId?: string
  modality?: string
  studyDescription?: string
  seriesDescription?: string
  bodyPart?: string
  studyDate?: string
}

export type DicomRead = { kind: "dicom"; header: DicomHeader } | { kind: "not-dicom" }

const LONG_VR = new Set(["OB", "OD", "OF", "OL", "OW", "SQ", "SV", "UC", "UN", "UR", "UT", "UV"])

export async function readDicomHeader(file: Blob): Promise<DicomRead> {
  const buffer = await file.slice(0, 512 * 1024).arrayBuffer()
  return parseDicom(new Uint8Array(buffer))
}

export function parseDicom(bytes: Uint8Array): DicomRead {
  if (bytes.length < 132 || !isDicomMagic(bytes)) return { kind: "not-dicom" }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 132
  let transferSyntax = "1.2.840.10008.1.2.1"

  while (offset + 8 <= bytes.length) {
    const group = view.getUint16(offset, true)
    if (group !== 0x0002) break
    const element = view.getUint16(offset + 2, true)
    const read = readExplicit(bytes, view, offset, true)
    if (!read || read.length === 0xffffffff) return { kind: "dicom", header: {} }
    if (element === 0x0010) transferSyntax = textOf(bytes, read.start, read.length)
    const next = read.next
    if (next <= offset) return { kind: "dicom", header: {} }
    offset = next
  }

  const header: DicomHeader = {}
  if (transferSyntax === "1.2.840.10008.1.2.2") return { kind: "dicom", header }
  const implicit = transferSyntax === "1.2.840.10008.1.2"
  let steps = 0

  while (offset + 8 <= bytes.length && steps < 800) {
    steps += 1
    const before = offset
    const group = view.getUint16(offset, true)
    const element = view.getUint16(offset + 2, true)
    if (group === 0x7fe0) break

    if (implicit) {
      const length = view.getUint32(offset + 4, true)
      const start = offset + 8
      if (length === 0xffffffff) {
        const skipped = skipUndefined(view, bytes, start, true)
        if (skipped == null) break
        offset = skipped
      } else if (start + length > bytes.length) {
        break
      } else {
        assign(header, group, element, textOf(bytes, start, length))
        offset = start + length
      }
    } else {
      const read = readExplicit(bytes, view, offset, true)
      if (!read) break
      if (read.length === 0xffffffff) {
        const skipped = skipUndefined(view, bytes, read.start, true)
        if (skipped == null) break
        offset = skipped
      } else {
        if (read.vr !== "SQ") assign(header, group, element, textOf(bytes, read.start, read.length))
        offset = read.next
      }
    }

    if (offset <= before) break
  }

  return { kind: "dicom", header }
}

export function descriptionFrom(header: DicomHeader): string {
  return header.studyDescription || header.seriesDescription || ""
}

function isDicomMagic(bytes: Uint8Array): boolean {
  return bytes[128] === 0x44 && bytes[129] === 0x49 && bytes[130] === 0x43 && bytes[131] === 0x4d
}

type ExplicitRead = { vr: string; start: number; length: number; next: number }

function readExplicit(
  bytes: Uint8Array,
  view: DataView,
  offset: number,
  littleEndian: boolean,
): ExplicitRead | null {
  if (offset + 8 > bytes.length) return null
  const vr = String.fromCharCode(bytes[offset + 4], bytes[offset + 5])
  if (!/^[A-Z]{2}$/.test(vr)) return null

  let length: number
  let start: number
  if (LONG_VR.has(vr)) {
    if (offset + 12 > bytes.length) return null
    length = view.getUint32(offset + 8, littleEndian)
    start = offset + 12
  } else {
    length = view.getUint16(offset + 6, littleEndian)
    start = offset + 8
  }

  if (length === 0xffffffff) return { vr, start, length, next: start }
  if (length < 0 || start + length > bytes.length) return null
  return { vr, start, length, next: start + length }
}

function skipUndefined(view: DataView, bytes: Uint8Array, offset: number, littleEndian: boolean): number | null {
  let position = offset
  let depth = 1
  let steps = 0
  while (position + 8 <= bytes.length && depth > 0 && steps < 2000) {
    steps += 1
    const group = view.getUint16(position, littleEndian)
    const element = view.getUint16(position + 2, littleEndian)
    const length = view.getUint32(position + 4, littleEndian)
    if (group === 0xfffe && element === 0xe0dd) {
      depth -= 1
      position += 8
      continue
    }
    if (group === 0xfffe && (element === 0xe000 || element === 0xe00d)) {
      if (length === 0xffffffff) {
        if (element === 0xe000) depth += 1
        position += 8
      } else {
        position += 8 + length
      }
      continue
    }
    return null
  }
  return depth === 0 ? position : null
}

function assign(header: DicomHeader, group: number, element: number, value: string) {
  if (!value) return
  const tag = (group << 16) | element
  switch (tag) {
    case 0x00100010:
      header.patientName = formatPersonName(value)
      break
    case 0x00100020:
      header.patientId = value
      break
    case 0x00080060:
      header.modality = value.toUpperCase()
      break
    case 0x00081030:
      header.studyDescription = value
      break
    case 0x0008103e:
      header.seriesDescription = value
      break
    case 0x00180015:
      header.bodyPart = toTitle(value)
      break
    case 0x00080020: {
      const date = formatDicomDate(value)
      if (date) header.studyDate = date
      break
    }
    default:
      break
  }
}

function textOf(bytes: Uint8Array, start: number, length: number): string {
  return new TextDecoder("iso-8859-1").decode(bytes.subarray(start, start + length)).replaceAll("\u0000", "").trim()
}

function formatPersonName(value: string): string {
  const alphabetic = value.split("=")[0] ?? ""
  const [family = "", given = ""] = alphabetic.split("^")
  const name = given ? `${given} ${family}` : family
  return name.replaceAll("^", " ").replace(/\s+/g, " ").trim()
}

function formatDicomDate(value: string): string | undefined {
  const match = /^(\d{4})(\d{2})(\d{2})/.exec(value)
  if (!match) return undefined
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined
  return `${match[1]}-${match[2]}-${match[3]}`
}

function toTitle(value: string): string {
  return value.toLowerCase().replace(/(^|[\s_-]+)([a-z])/g, (_match, separator: string, letter: string) => {
    return `${separator}${letter.toUpperCase()}`
  })
}
