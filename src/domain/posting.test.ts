import { describe, expect, it } from 'vitest'
import example from './posting.example.json'
import { postingSchema } from './posting.ts'

describe('postingSchema', () => {
  it('규격 예시 파일을 통과시킨다', () => {
    expect(postingSchema.safeParse(example).success).toBe(true)
  })

  it('마감일이 없는 상시 채용 공고를 받는다', () => {
    const result = postingSchema.safeParse({ ...example, deadline: null })
    expect(result.success).toBe(true)
  })

  it('날짜 형식이 아닌 마감일은 거부한다', () => {
    const result = postingSchema.safeParse({ ...example, deadline: '1월 15일' })
    expect(result.success).toBe(false)
  })

  it('주소가 없는 공고는 거부한다', () => {
    const { url: _url, ...withoutUrl } = example
    expect(postingSchema.safeParse(withoutUrl).success).toBe(false)
  })
})
