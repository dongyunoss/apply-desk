import { describe, expect, it } from 'vitest'
import example from './posting.example.json'
import { postingSchema } from './posting.ts'

describe('postingSchema', () => {
  it('규격 예시 파일을 통과시킨다', () => {
    expect(postingSchema.safeParse(example).success).toBe(true)
  })

  it('마감일과 양식 항목이 빠지면 null과 빈 배열로 채운다', () => {
    const { deadline: _deadline, fields: _fields, ...rest } = example
    expect(postingSchema.parse(rest)).toEqual({ ...rest, deadline: null, fields: [] })
  })

  it('날짜 형식이 아닌 마감일은 거부한다', () => {
    const result = postingSchema.safeParse({ ...example, deadline: '1월 15일' })
    expect(result.success).toBe(false)
  })

  it('주소가 없는 공고는 거부한다', () => {
    const { url: _url, ...withoutUrl } = example
    expect(postingSchema.safeParse(withoutUrl).success).toBe(false)
  })

  it('http(s)가 아닌 주소는 거부한다', () => {
    const result = postingSchema.safeParse({ ...example, url: 'javascript:alert(1)' })
    expect(result.success).toBe(false)
  })
})
