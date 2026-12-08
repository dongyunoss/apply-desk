import { describe, expect, it } from 'vitest'
import { buildExamplePostings } from './examplePostings.ts'
import { parsePostingsText } from './importPostings.ts'

const today = new Date(2026, 11, 8, 9, 0)
const examples = buildExamplePostings(today)

describe('buildExamplePostings', () => {
  it('붙여넣기 칸에 넣은 JSON이 오류 없이 5개 모두 가져와진다', () => {
    const result = parsePostingsText(JSON.stringify(examples, null, 2))
    expect(result.errors).toEqual([])
    expect(result.postings).toHaveLength(5)
  })

  it('마감일을 오늘 기준으로 만든다', () => {
    expect(examples.map((p) => p.deadline)).toEqual([
      '2026-12-10',
      '2026-12-18',
      '2027-01-07',
      null,
      '2026-12-07',
    ])
  })

  it('4개는 양식 항목이 있고 1개는 없다', () => {
    expect(examples.filter((p) => p.fields.length > 0)).toHaveLength(4)
    expect(examples.filter((p) => p.fields.length === 0)).toHaveLength(1)
  })

  it('주소는 모두 example.com이고 서로 다르다', () => {
    const urls = examples.map((p) => p.url)
    expect(urls.every((url) => new URL(url).hostname === 'example.com')).toBe(true)
    expect(new Set(urls).size).toBe(5)
  })
})
