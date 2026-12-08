export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number) {
  return aStart < bEnd && bStart < aEnd
}

export type Interval = { id: string; start: number; end: number }

export function layoutLanes(items: Interval[]) {
  const sorted = [...items].sort((a, b) => a.start - b.start || a.end - b.end)
  const laneOf = new Map<string, number>()
  for (const item of sorted) {
    const used = new Set<number>()
    for (const other of sorted) {
      if (other.id === item.id) break
      if (overlaps(other.start, other.end, item.start, item.end)) {
        const lane = laneOf.get(other.id)
        if (lane !== undefined) used.add(lane)
      }
    }
    let lane = 0
    while (used.has(lane)) lane += 1
    laneOf.set(item.id, lane)
  }

  return items.map((item) => {
    const seen = new Set<string>()
    const stack = [item.id]
    while (stack.length) {
      const id = stack.pop()
      if (!id || seen.has(id)) continue
      seen.add(id)
      const cur = items.find((entry) => entry.id === id)
      if (!cur) continue
      for (const other of items) {
        if (!seen.has(other.id) && overlaps(cur.start, cur.end, other.start, other.end)) stack.push(other.id)
      }
    }
    let max = 0
    for (const id of seen) max = Math.max(max, laneOf.get(id) ?? 0)
    return { id: item.id, lane: laneOf.get(item.id) ?? 0, lanes: max + 1 }
  })
}

export function availableSlots(opts: {
  openMin: number
  closeMin: number
  workStart: number
  workEnd: number
  duration: number
  busy: { start: number; end: number }[]
  step?: number
}) {
  const step = opts.step ?? 15
  const from = Math.max(opts.openMin, opts.workStart)
  const to = Math.min(opts.closeMin, opts.workEnd)
  const slots: number[] = []
  if (opts.duration <= 0 || to <= from) return slots
  for (let t = from; t + opts.duration <= to; t += step) {
    const hit = opts.busy.some((b) => overlaps(t, t + opts.duration, b.start, b.end))
    if (!hit) slots.push(t)
  }
  return slots
}

export function clashes(
  items: { id: string; staffId: string; date: string; start: number; end: number; status: string }[],
  probe: { staffId: string; date: string; start: number; end: number; ignoreId?: string },
) {
  return items.some(
    (item) =>
      item.id !== probe.ignoreId &&
      item.staffId === probe.staffId &&
      item.date === probe.date &&
      item.status !== 'cancelled' &&
      overlaps(probe.start, probe.end, item.start, item.end),
  )
}
