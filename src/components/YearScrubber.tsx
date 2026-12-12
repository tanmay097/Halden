import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { formatDate, parseDate, replaceYear } from "../format.ts"

const YEAR_WIDTH = 72
const FIRST_YEAR = 1970

type YearScrubberProps = {
  value: string
  maxYear: number
  onChange: (iso: string) => void
}

export function YearScrubber({ value, maxYear, onChange }: YearScrubberProps) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const drag = useRef({ x: 0, left: 0, moved: false, active: false })
  const ready = useRef(false)
  const commitRef = useRef<(index: number) => void>(() => undefined)
  const [width, setWidth] = useState(0)
  const [dragging, setDragging] = useState(false)
  const year = parseDate(value).getFullYear()
  const first = Math.min(FIRST_YEAR, year)
  const last = Math.max(maxYear, year)
  const pad = Math.max(0, (width - YEAR_WIDTH) / 2)

  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const observer = new ResizeObserver(() => setWidth(scroller.clientWidth))
    observer.observe(scroller)
    setWidth(scroller.clientWidth)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller || width === 0 || drag.current.active) return
    scroller.scrollLeft = (year - first) * YEAR_WIDTH
    ready.current = true
  }, [year, first, width])

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      event.stopPropagation()
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
      drag.current.active = true
      scroller.scrollLeft += delta
      commitRef.current(Math.round(scroller.scrollLeft / YEAR_WIDTH))
      drag.current.active = false
    }
    scroller.addEventListener("wheel", onWheel, { passive: false })
    return () => scroller.removeEventListener("wheel", onWheel)
  }, [])

  function commitIndex(index: number) {
    const next = Math.max(first, Math.min(last, first + index))
    const iso = replaceYear(value, next)
    if (iso !== value) onChange(iso)
  }
  commitRef.current = commitIndex

  function onScroll() {
    const scroller = scrollerRef.current
    if (!scroller || !ready.current || !drag.current.active) return
    commitIndex(Math.round(scroller.scrollLeft / YEAR_WIDTH))
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return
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
    if (Math.abs(delta) > 3) drag.current.moved = true
    scroller.scrollLeft = drag.current.left - delta
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const scroller = scrollerRef.current
    const moved = drag.current.moved
    drag.current.active = false
    setDragging(false)
    if (!scroller) return
    let index = Math.round(scroller.scrollLeft / YEAR_WIDTH)
    if (!moved) {
      const contentX = event.clientX - scroller.getBoundingClientRect().left + scroller.scrollLeft - pad
      index = Math.floor(contentX / YEAR_WIDTH)
    }
    index = Math.max(0, Math.min(last - first, index))
    scroller.scrollLeft = index * YEAR_WIDTH
    commitIndex(index)
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
    event.preventDefault()
    const next = event.key === "ArrowLeft" ? year - 1 : year + 1
    if (next < first || next > last) return
    onChange(replaceYear(value, next))
  }

  const years: number[] = []
  for (let item = first; item <= last; item += 1) years.push(item)

  return (
    <div className="year-scrubber">
      <div
        className={dragging ? "year-viewport is-dragging" : "year-viewport"}
        ref={scrollerRef}
        role="slider"
        tabIndex={0}
        aria-valuemin={first}
        aria-valuemax={last}
        aria-valuenow={year}
        aria-label="Study year"
        onScroll={onScroll}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <div className="year-track">
          <span className="year-pad" style={{ width: pad }} />
          {years.map((item) => (
            <span key={item} className={item === year ? "year-mark is-selected" : "year-mark"}>
              {item}
            </span>
          ))}
          <span className="year-pad" style={{ width: pad }} />
        </div>
      </div>
      <div className="year-needle" aria-hidden="true" />
      <p className="scrub-caption">Drag sideways through the years. Filed on {formatDate(value)}.</p>
    </div>
  )
}
