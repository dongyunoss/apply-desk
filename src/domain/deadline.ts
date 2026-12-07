const DAY_MS = 86_400_000

/** 오늘부터 마감일(YYYY-MM-DD)까지 남은 날 수. 오늘 마감이면 0, 지났으면 음수. */
export function daysUntil(deadline: string, today: Date): number {
  const [year, month, day] = deadline.split('-').map(Number)
  const end = Date.UTC(year, month - 1, day)
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.round((end - start) / DAY_MS)
}

/**
 * 지원할 수 있는 공고를 마감이 가까운 순으로 앞에 두고,
 * 그 뒤에 마감일 없는 공고, 맨 뒤에 이미 마감된 공고(최근 마감 순)를 둔다.
 */
export function sortByDeadline<T extends { deadline: string | null }>(
  postings: T[],
  today: Date,
): T[] {
  const rank = (deadline: string | null) => {
    if (deadline === null) return 1
    return daysUntil(deadline, today) >= 0 ? 0 : 2
  }
  return [...postings].sort((a, b) => {
    const byRank = rank(a.deadline) - rank(b.deadline)
    if (byRank !== 0 || a.deadline === null || b.deadline === null) return byRank
    const order = a.deadline.localeCompare(b.deadline)
    return rank(a.deadline) === 2 ? -order : order
  })
}
