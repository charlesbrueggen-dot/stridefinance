// src/components/SwipeableRow.jsx
// Wraps a transaction row so swiping left on a phone reveals Edit/Delete
// buttons beside it — desktop (lg+) ignores touch and renders unchanged.
// Lightweight hand-rolled touch tracking, no new dependency.
//
// Things that matter here (all came from testing on an iPhone):
// • No background of its own. The row inside (a rounded .card) paints itself,
//   so there's never a square box showing at the card's corners.
// • The buttons are only put on the page while a row is being swiped or is
//   open, and stay invisible until the swipe is (almost) all the way open, so
//   half a "Delete" never peeks out from behind the card.
// • At rest the row has NO transform / will-change. Giving every row in a long
//   list its own GPU layer made iOS Safari run out of layer memory and drop
//   the rows while scrolling — leaving only a column of Edit/Delete buttons.
import { useRef, useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'

const GAP = 6
const BUTTON_WIDTH = 62
const SWIPE_THRESHOLD = 40

export default function SwipeableRow({ children, onEdit, onDelete, radius = 18 }) {
  const buttonCount = (onEdit ? 1 : 0) + (onDelete ? 1 : 0)
  const revealWidth = buttonCount * (BUTTON_WIDTH + GAP)

  const [offset, setOffset] = useState(0)       // resting position: 0 or -revealWidth
  const [active, setActive] = useState(false)   // finger down / buttons mounted
  const openRef = useRef(false)
  const startX = useRef(0)
  const startY = useRef(0)
  const axisRef = useRef(null)                  // null | 'x' | 'y' — decided on first move
  const liveXRef = useRef(0)
  const contentRef = useRef(null)
  const actionsRef = useRef(null)

  const showActions = x => {
    // Fully hidden until the row is nearly all the way open.
    if (actionsRef.current) actionsRef.current.style.opacity = Math.abs(x) >= revealWidth * 0.85 ? '1' : '0'
  }

  const close = () => {
    openRef.current = false
    if (contentRef.current) contentRef.current.style.transform = ''
    setOffset(0); setActive(false)
  }

  if (!buttonCount) return children

  const onTouchStart = e => {
    startX.current = e.touches[0].clientX
    startY.current = e.touches[0].clientY
    axisRef.current = null
    liveXRef.current = offset
  }
  // Mutates the DOM directly instead of going through setState on every
  // touchmove, so the drag tracks the finger 1:1.
  const onTouchMove = e => {
    const dx = e.touches[0].clientX - startX.current
    const dy = e.touches[0].clientY - startY.current
    if (axisRef.current === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
      axisRef.current = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      if (axisRef.current === 'x') setActive(true)
    }
    if (axisRef.current !== 'x') return
    const base = openRef.current ? -revealWidth : 0
    const next = Math.max(-revealWidth, Math.min(0, base + dx))
    liveXRef.current = next
    if (contentRef.current) {
      contentRef.current.style.transition = 'none'
      contentRef.current.style.transform = `translateX(${next}px)`
    }
    showActions(next)
  }
  const onTouchEnd = () => {
    if (axisRef.current !== 'x') return
    const shouldOpen = liveXRef.current < -SWIPE_THRESHOLD
    openRef.current = shouldOpen
    if (contentRef.current) {
      contentRef.current.style.transition = ''
      // Set directly too: if the resting offset didn't change, React won't touch the DOM.
      contentRef.current.style.transform = shouldOpen ? `translateX(${-revealWidth}px)` : ''
    }
    setOffset(shouldOpen ? -revealWidth : 0)
    showActions(shouldOpen ? -revealWidth : 0)
    if (!shouldOpen) setActive(false)
  }

  const btnStyle = { width: BUTTON_WIDTH, borderRadius: radius }

  return (
    <div className="relative" style={{ overflow: active ? 'hidden' : undefined, borderRadius: radius }}>
      {active && (
        <div ref={actionsRef} className="swipe-actions absolute inset-y-0 right-0 lg:hidden flex items-stretch"
          style={{ gap: GAP, opacity: openRef.current ? 1 : 0 }}>
          {onEdit && (
            <button onClick={() => { close(); onEdit() }}
              className="swipe-btn swipe-btn-edit" style={btnStyle} aria-label="Edit">
              <Pencil size={16} />
              <span className="text-[11px] font-bold">Edit</span>
            </button>
          )}
          {onDelete && (
            <button onClick={() => { close(); onDelete() }}
              className="swipe-btn swipe-btn-delete" style={btnStyle} aria-label="Delete">
              <Trash2 size={16} />
              <span className="text-[11px] font-bold">Delete</span>
            </button>
          )}
        </div>
      )}
      <div
        ref={contentRef}
        className="swipe-content"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        onClickCapture={e => {
          // A tap on an open row closes it instead of opening the details.
          if (openRef.current) { e.stopPropagation(); e.preventDefault(); close() }
        }}
        style={{
          position: 'relative',
          transform: offset ? `translateX(${offset}px)` : undefined,
          touchAction: 'pan-y',
        }}
      >
        {children}
      </div>
    </div>
  )
}
