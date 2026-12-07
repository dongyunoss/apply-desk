import { describe, expect, it } from 'vitest'
import { daysUntil, sortByDeadline } from './deadline.ts'

const today = new Date(2026, 11, 7, 15, 30) // 2026-12-07 오후

describe('daysUntil', () => {
  it('오늘 마감이면 0', () => {
    expect(daysUntil('2026-12-07', today)).toBe(0)
  })

  it('남은 날 수를 센다', () => {
    expect(daysUntil('2026-12-10', today)).toBe(3)
    expect(daysUntil('2027-01-15', today)).toBe(39)
  })

  it('지난 마감일은 음수', () => {
    expect(daysUntil('2026-12-06', today)).toBe(-1)
  })
})

describe('sortByDeadline', () => {
  it('임박한 공고, 마감일 없는 공고, 마감된 공고 순으로 둔다', () => {
    const postings = [
      { deadline: '2026-11-01' },
      { deadline: null },
      { deadline: '2027-01-15' },
      { deadline: '2026-12-01' },
      { deadline: '2026-12-07' },
    ]
    expect(sortByDeadline(postings, today).map((p) => p.deadline)).toEqual([
      '2026-12-07',
      '2027-01-15',
      null,
      '2026-12-01',
      '2026-11-01',
    ])
  })
})
