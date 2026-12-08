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

  it('회사 이름, 공고 제목, 양식 항목 이름은 앞뒤 공백을 뗀 값으로 받는다', () => {
    const posting = postingSchema.parse({
      ...example,
      company: '  예시컴퍼니  ',
      title: ' 프론트엔드 인턴 ',
      fields: [{ label: ' 지원 동기 ', type: 'long' }],
    })
    expect(posting.company).toBe('예시컴퍼니')
    expect(posting.title).toBe('프론트엔드 인턴')
    // 가운데 공백은 그대로 둔다.
    expect(posting.fields[0].label).toBe('지원 동기')
  })

  it.each([
    ['회사 이름', { company: '   ' }],
    ['공고 제목', { title: '\t\n' }],
    ['양식 항목 이름', { fields: [{ label: '  ', type: 'short' }] }],
  ])('공백뿐인 %s은 거부한다', (_name, patch) => {
    expect(postingSchema.safeParse({ ...example, ...patch }).success).toBe(false)
  })
})
