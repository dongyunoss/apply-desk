import { describe, expect, it } from 'vitest'
import type { ProfileItem } from '../profile/profile.ts'
import { agentItems, buildAutofillEntries } from './profileEntries.ts'

const item = (label: string, value: string, type: ProfileItem['type'] = 'short'): ProfileItem => ({
  id: label,
  label,
  type,
  value,
})

const profile: ProfileItem[] = [
  item('성명', '김가상'),
  item('연락처', '010-1234-5678'),
  item('이메일', 'gasang@example.com'),
  item('학교', ''),
  item('생년월일', '1999-03-05'),
  item('자기소개', '배우고 싶습니다.\n둘째 줄', 'long'),
]

describe('agentItems', () => {
  it('내용이 있는 항목만 고르고, 이름·종류와 내용을 따로 나눈다', () => {
    const { items, values } = agentItems(profile)
    expect(items).toEqual([
      { name: '성명', kind: 'text' },
      { name: '연락처', kind: 'phone' },
      { name: '이메일', kind: 'email' },
      { name: '생년월일', kind: 'date' },
      { name: '자기소개', kind: 'long_text' },
    ])
    expect(values).toEqual({
      성명: '김가상',
      연락처: '010-1234-5678',
      이메일: 'gasang@example.com',
      생년월일: '1999-03-05',
      자기소개: '배우고 싶습니다.\n둘째 줄',
    })
  })

  it('Claude에게 알려 줄 것에는 내용이 들어가지 않는다', () => {
    const { items, values } = agentItems(profile)
    const told = JSON.stringify(items)
    for (const value of Object.values(values)) expect(told).not.toContain(value)
  })

  it.each([
    ['1999.3.5', 'date'],
    ['1999년 3월 5일', 'date'],
    ['19990305', 'date'],
    ['2025.02', 'year_month'],
    ['2025년 12월', 'year_month'],
    // 학번처럼 날짜가 될 수 없는 여덟 자리 숫자
    ['20201234', 'text'],
    ['01012345678', 'phone'],
    ['+82 10-1234-5678', 'phone'],
    ['02-123-4567', 'phone'],
    ['서울시 가상구 1999-3', 'text'],
    ['3.8 / 4.5', 'text'],
  ])('내용 %s의 종류는 %s', (value, kind) => {
    expect(agentItems([item('항목', value)]).items).toEqual([{ name: '항목', kind }])
  })

  it('이름이 같은 항목이 둘이면 앞의 것만 쓴다', () => {
    const { items, values } = agentItems([item('주소', '가상시'), item(' 주소 ', '다른시')])
    expect(items).toEqual([{ name: '주소', kind: 'text' }])
    expect(values).toEqual({ 주소: '가상시' })
  })
})


describe('buildAutofillEntries', () => {
  const saved: ProfileItem[] = [
    { id: 'name', label: ' 성명 ', type: 'short', value: '김가상' },
    { id: 'phone', label: '연락처', type: 'short', value: '   ' },
    { id: 'x', label: '', type: 'short', value: '이름 없는 항목' },
    { id: 'a', label: '지원 동기', type: 'long', value: '따옴표 " 와\n줄바꿈' },
  ]

  it('이름과 내용이 모두 있는 항목만 담는다', () => {
    expect(buildAutofillEntries(saved).map((entry) => entry.label)).toEqual(['성명', '지원 동기'])
  })

  it('비슷한 말로 적힌 칸도 찾도록 같은 항목으로 보는 이름을 모두 담는다', () => {
    expect(buildAutofillEntries(saved)).toEqual([
      { label: '성명', names: ['성명', '이름'], value: '김가상' },
      { label: '지원 동기', names: ['지원동기'], value: '따옴표 " 와\n줄바꿈' },
    ])
  })
})
