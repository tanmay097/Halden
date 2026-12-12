import { useEffect, useRef, useState, type PointerEvent } from "react"
import { formatDayMonth, parseDate } from "../format.ts"
import type { PlacedStudy, Tier } from "../tiering.ts"

type YearGroup = {
  year: number
  studies: PlacedStudy[]
}

type TimelineProps = {
  studies: PlacedStudy[]
  selectedId: string | null
  now: Date
  onSelect: (id: string) => void
}

export function Timeline({ studies, selectedId, now, onSelect }: TimelineProps) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const drag = useRef({ x: 0, left: 0, moved: false, active: false })
  const [dragging, setDragging] = useState(false)
  const years = groupByYear(studies, now)
  const nowYear = now.getFullYear()

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      event.preventDefault()
      scroller.scrollLeft += event.deltaY
    }
    scroller.addEventListener("wheel", onWheel, { passive: false })
    return () => scroller.removeEventListener("wheel", onWheel)
  }, [])

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller || !selectedId) return
    const chip = scroller.querySelector<HTMLElement>(`[data-study-id="${selectedId}"]`)
    chip?.scrollIntoView({ inline: "center", block: "nearest" })
  }, [selectedId])

  function scrollByDirection(direction: number) {
    const scroller = scrollerRef.current
    if (!scroller) return
    const amount = Math.max(280, scroller.clientWidth * 0.7) * direction
    scroller.scrollBy({ left: amount, behavior: "smooth" })
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    const scroller = scrollerRef.current
    if (!scroller) return
    drag.current = { x: event.clientX, left: scroller.scrollLeft, moved: false, active: true }
    setDragging(true)
    try {
      scroller.setPointerCapture(event.pointerId)
    } catch {
      // The drag still follows pointer events on this strip.
    }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const scroller = scrollerRef.current
    if (!scroller || !drag.current.active) return
    const delta = event.clientX - drag.current.x
    if (Math.abs(delta) > 4) drag.current.moved = true
    scroller.scrollLeft = drag.current.left - delta
  }

  function onPointerUp() {
    const scroller = scrollerRef.current
    const moved = drag.current.moved
    drag.current.active = false
    setDragging(false)
    if (!scroller || !moved) return
    const swallow = (event: MouseEvent) => {
      event.preventDefault()
      event.stopPropagation()
      scroller.removeEventListener("click", swallow, true)
    }
    scroller.addEventListener("click", swallow, true)
    setTimeout(() => scroller.removeEventListener("click", swallow, true), 0)
  }

  return (
    <section className="timeline" aria-label="Study timeline">
      <div className="timeline-bar">
        <div>
          <h2>Timeline</h2>
          <p>Drag sideways through the years. Older studies are to the left.</p>
        </div>
        <ul className="legend">
          <li><i data-tier="hot" /> Hot · fastest</li>
          <li><i data-tier="warm" /> Warm</li>
          <li><i data-tier="cold" /> Cold · cheapest</li>
        </ul>
        <div className="scroll-actions">
          <button type="button" onClick={() => scrollByDirection(-1)}>Older</button>
          <button type="button" onClick={() => scrollByDirection(1)}>Newer</button>
        </div>
      </div>
      <div
        className={dragging ? "timeline-scroll is-dragging" : "timeline-scroll"}
        ref={scrollerRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {studies.length === 0 ? (
          <p className="timeline-empty">The archive is empty. Upload a CT or MRI to place it on a tier.</p>
        ) : (
          years.map((group) => (
            <section className={group.studies.length > 0 ? "year has-studies" : "year"} key={group.year}>
              <h3>
                {group.year}
                {group.year === nowYear && <span className="now">Now</span>}
              </h3>
              <div className="year-studies">
                {group.studies.map((item) => (
                  <StudyChip
                    key={item.study.id}
                    item={item}
                    selected={item.study.id === selectedId}
                    onSelect={onSelect}
                  />
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </section>
  )
}

function StudyChip({
  item,
  selected,
  onSelect,
}: {
  item: PlacedStudy
  selected: boolean
  onSelect: (id: string) => void
}) {
  const { study, placement } = item
  return (
    <button
      type="button"
      className="chip"
      data-study-id={study.id}
      data-tier={placement.tier}
      aria-pressed={selected}
      onClick={() => onSelect(study.id)}
    >
      <span className="chip-top">
        <span className="mod">{study.modality}</span>
        <TierWord tier={placement.tier} critical={study.critical} />
      </span>
      <span className="who">{study.patientName}</span>
      <span className="desc">{study.description || study.bodyPart || "No description"}</span>
      <span className="when">
        {formatDayMonth(study.studyDate)} · {placement.pastRetention ? "Past keep" : placement.summary}
      </span>
    </button>
  )
}

function TierWord({ tier, critical }: { tier: Tier; critical: boolean }) {
  return (
    <span className="tier-word">
      {tier}
      {critical && <span className="crit">Critical</span>}
    </span>
  )
}

function groupByYear(studies: PlacedStudy[], now: Date): YearGroup[] {
  const map = new Map<number, PlacedStudy[]>()
  for (const item of studies) {
    const year = parseDate(item.study.studyDate).getFullYear()
    const list = map.get(year) ?? []
    list.push(item)
    map.set(year, list)
  }
  if (map.size === 0) return []
  const min = Math.min(...map.keys())
  const max = Math.max(...map.keys(), now.getFullYear())
  const years: YearGroup[] = []
  for (let year = min; year <= max; year += 1) {
    const list = (map.get(year) ?? []).slice().sort((a, b) => {
      return a.study.studyDate.localeCompare(b.study.studyDate) || a.study.patientName.localeCompare(b.study.patientName)
    })
    years.push({ year, studies: list })
  }
  return years
}
