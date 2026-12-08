import { describe, expect, it } from 'vitest'
import { countChars, resolveAnswer } from './answers.ts'
import type { ProfileItem } from './profile.ts'

const profile: ProfileItem[] = [
  { id: 'name', label: '성명', type: 'short', value: '김가상' },
  { id: 'phone', label: '연락처', type: 'short', value: '' },
  { id: 'a', label: '지원동기', type: 'long', value: '배우고 싶습니다.' },
]

describe('resolveAnswer', () => {
  it('내 정보에서 이름이 같은 항목의 내용을 채운다', () => {
    expect(resolveAnswer('지원동기', profile, {})).toMatchObject({
      value: '배우고 싶습니다.',
      source: 'profile',
    })
  })

  it('비슷한 말로 적힌 양식 항목도 채운다', () => {
    expect(resolveAnswer('이름', profile, {}).value).toBe('김가상')
    expect(resolveAnswer(' 지원 동기 ', profile, {}).value).toBe('배우고 싶습니다.')
  })

  it('이 공고용으로 고친 내용이 있으면 그것을 쓴다', () => {
    const result = resolveAnswer('지원동기', profile, { 지원동기: '이 회사에 맞춘 지원동기' })
    expect(result).toMatchObject({ value: '이 회사에 맞춘 지원동기', source: 'override' })
  })

  it('고친 내용이 빈 글이어도 고친 내용을 쓴다', () => {
    expect(resolveAnswer('성명', profile, { 성명: '' })).toMatchObject({ value: '', source: 'override' })
  })

  it('맞는 항목이 없으면 빈 칸으로 두고 항목이 없음을 알린다', () => {
    const result = resolveAnswer('프로젝트 경험', profile, {})
    expect(result).toEqual({ value: '', source: 'empty', profileItem: undefined })
  })

  it('맞는 항목이 있지만 내용이 비었으면 빈 칸으로 두고 그 항목을 알린다', () => {
    const result = resolveAnswer('휴대폰', profile, {})
    expect(result).toMatchObject({ value: '', source: 'empty', profileItem: { label: '연락처' } })
  })
})

describe('countChars', () => {
  it('한글, 영문, 숫자를 한 글자씩 센다', () => {
    expect(countChars('가나다abc123')).toBe(9)
  })

  it('공백과 줄바꿈도 한 글자로 센다', () => {
    expect(countChars('가 나\n다')).toBe(5)
    expect(countChars('가\r\n나')).toBe(3)
  })

  it('이모지를 한 글자로 센다', () => {
    expect(countChars('좋아요👍')).toBe(4)
  })

  it('빈 글은 0', () => {
    expect(countChars('')).toBe(0)
  })
})
