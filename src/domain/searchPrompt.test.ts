import { describe, expect, it } from 'vitest'
import { buildSearchPrompt, SEARCH_LIMITS } from './searchPrompt.ts'

describe('buildSearchPrompt', () => {
  const prompt = buildSearchPrompt('  데이터 분석 ', new Date(2026, 11, 9))

  it('마감이 지난 공고를 거를 수 있게 오늘 날짜를 알려 준다', () => {
    expect(prompt).toContain('오늘 날짜는 2026-12-09입니다.')
  })

  it('분야를 앞뒤 공백 없이 넣는다', () => {
    expect(prompt).toContain('\n분야: 데이터 분석\n')
  })

  it('쓸 수 있는 검색 횟수와 페이지 수를 알려 준다', () => {
    expect(prompt).toContain(`웹 검색은 ${SEARCH_LIMITS.searches}번, 페이지 열기는 ${SEARCH_LIMITS.pages}번까지`)
  })

  it('공고 규격과 예시를 알려 주고 JSON으로만 답하게 한다', () => {
    expect(prompt).toContain('설명 없이 JSON 배열 하나만 코드 블록으로 출력합니다.')
    expect(prompt).toContain('"maxLength"')
  })
})
