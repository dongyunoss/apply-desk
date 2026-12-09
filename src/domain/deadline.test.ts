import { describe, expect, it } from 'vitest'
import { dateAfter, daysUntil, isClosed, sortByDeadline } from './deadline.ts'

const today = new Date(2026, 11, 7, 15, 30) // 2026-12-07 오후

describe('dateAfter', () => {
  it('며칠 뒤와 며칠 앞의 날짜를 만든다', () => {
    expect(dateAfter(today, 0)).toBe('2026-12-07')
    expect(dateAfter(today, 2)).toBe('2026-12-09')
    expect(dateAfter(today, -1)).toBe('2026-12-06')
  })

  it('달과 해를 넘긴다', () => {
    expect(dateAfter(today, 30)).toBe('2027-01-06')
  })
})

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

describe('isClosed', () => {
  it('마감일이 지난 공고만 마감된 것으로 본다', () => {
    expect(isClosed('2026-12-06', today)).toBe(true)
    expect(isClosed('2026-12-07', today)).toBe(false)
    expect(isClosed('2026-12-08', today)).toBe(false)
  })

  it('마감일 없는 공고는 마감되지 않은 것으로 본다', () => {
    expect(isClosed(null, today)).toBe(false)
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
