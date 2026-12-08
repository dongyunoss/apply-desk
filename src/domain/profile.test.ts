import { describe, expect, it } from 'vitest'
import { DEFAULT_ITEMS, validateProfile, type ProfileItem } from './profile.ts'

const custom = (id: string, label: string): ProfileItem => ({ id, label, type: 'long', value: '' })

describe('DEFAULT_ITEMS', () => {
  it('기본 항목 5개가 한 줄 항목으로 놓여 있다', () => {
    expect(DEFAULT_ITEMS.map((item) => item.label)).toEqual(['성명', '연락처', '이메일', '학교', '전공'])
    expect(DEFAULT_ITEMS.every((item) => item.type === 'short')).toBe(true)
  })
})

describe('validateProfile', () => {
  it('문제가 없으면 빈 객체를 돌려준다', () => {
    const items = [...DEFAULT_ITEMS, custom('a', '지원동기'), custom('b', '자기소개')]
    expect(validateProfile(items)).toEqual({})
  })

  it('이름이 빈 항목을 알린다', () => {
    const errors = validateProfile([...DEFAULT_ITEMS, custom('a', '   ')])
    expect(errors).toEqual({ a: '항목 이름을 입력해 주세요.' })
  })

  it('이름이 겹치면 나중 항목을 알린다', () => {
    const errors = validateProfile([...DEFAULT_ITEMS, custom('a', '지원동기'), custom('b', '지원동기')])
    expect(errors).toEqual({ b: "'지원동기' 항목이 이미 있습니다." })
  })

  it('공백과 대소문자만 다른 이름도 겹친 것으로 본다', () => {
    const errors = validateProfile([custom('a', 'GitHub 주소'), custom('b', 'github주소')])
    expect(Object.keys(errors)).toEqual(['b'])
  })

  it('기본 항목과 비슷한 말인 이름도 겹친 것으로 본다', () => {
    const errors = validateProfile([...DEFAULT_ITEMS, custom('a', '이름')])
    expect(errors.a).toContain("'성명'")
  })
})
