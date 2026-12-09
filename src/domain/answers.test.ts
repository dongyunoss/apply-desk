import { describe, expect, it } from 'vitest'
import { countChars, describeAutofill, resolveAnswer } from './answers.ts'
import type { ProfileItem } from './profile.ts'

const profile: ProfileItem[] = [
  { id: 'name', label: '성명', type: 'short', value: '김가상' },
  { id: 'phone', label: '연락처', type: 'short', value: '' },
  { id: 'a', label: '지원동기', type: 'long', value: '배우고 싶습니다.' },
]

describe('resolveAnswer', () => {
  it('자동입력을 하면 내 정보에서 이름이 같은 항목의 내용을 채운다', () => {
    expect(resolveAnswer('지원동기', profile, {}, true)).toMatchObject({
      value: '배우고 싶습니다.',
      source: 'profile',
    })
  })

  it('비슷한 말로 적힌 양식 항목도 채운다', () => {
    expect(resolveAnswer('이름', profile, {}, true).value).toBe('김가상')
    expect(resolveAnswer(' 지원 동기 ', profile, {}, true).value).toBe('배우고 싶습니다.')
  })

  it('이 공고용으로 고친 내용이 있으면 그것을 쓴다', () => {
    const result = resolveAnswer('지원동기', profile, { 지원동기: '이 회사에 맞춘 지원동기' }, true)
    expect(result).toMatchObject({ value: '이 회사에 맞춘 지원동기', source: 'override' })
  })

  it('고친 내용이 빈 글이어도 고친 내용을 쓴다', () => {
    expect(resolveAnswer('성명', profile, { 성명: '' }, true)).toMatchObject({ value: '', source: 'override' })
  })

  it('맞는 항목이 없으면 빈 칸으로 두고 항목이 없음을 알린다', () => {
    const result = resolveAnswer('프로젝트 경험', profile, {}, true)
    expect(result).toEqual({ value: '', source: 'empty', profileItem: undefined })
  })

  it('맞는 항목이 있지만 내용이 비었으면 빈 칸으로 두고 그 항목을 알린다', () => {
    const result = resolveAnswer('휴대폰', profile, {}, true)
    expect(result).toMatchObject({ value: '', source: 'empty', profileItem: { label: '연락처' } })
  })
})

describe('자동입력을 하기 전', () => {
  it('내 정보에 내용이 있어도 칸을 비워 둔다', () => {
    expect(resolveAnswer('지원동기', profile, {}, false)).toMatchObject({
      value: '',
      source: 'waiting',
      profileItem: { label: '지원동기' },
    })
  })

  it('직접 적어 둔 내용은 그대로 보여 준다', () => {
    expect(resolveAnswer('지원동기', profile, { 지원동기: '먼저 적은 글' }, false)).toMatchObject({
      value: '먼저 적은 글',
      source: 'override',
    })
  })
})

describe('describeAutofill', () => {
  it('모두 채워지면 그렇게 알린다', () => {
    expect(describeAutofill(['이름', '지원동기'], profile, {})).toBe('양식 2항목을 모두 채웠습니다.')
  })

  it('비는 항목이 있으면 몇 개를 채웠는지와 빈 항목의 이름을 알린다', () => {
    expect(describeAutofill(['성명', '휴대폰', '지원동기', '프로젝트 경험'], profile, {})).toBe(
      '양식 4항목 중 2개를 채웠습니다. 내 정보에 없어서 비워 둔 항목: 휴대폰, 프로젝트 경험',
    )
  })

  it('직접 적어 둔 항목은 채운 것으로 센다', () => {
    expect(describeAutofill(['성명', '프로젝트 경험'], profile, { '프로젝트 경험': '직접 쓴 글' })).toBe(
      '양식 2항목을 모두 채웠습니다.',
    )
  })

  it('하나도 채울 수 없으면 그렇게 알린다', () => {
    expect(describeAutofill(['휴대폰', '프로젝트 경험'], profile, {})).toBe(
      '채울 수 있는 항목이 없습니다. 내 정보에 없어서 비워 둔 항목: 휴대폰, 프로젝트 경험',
    )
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
