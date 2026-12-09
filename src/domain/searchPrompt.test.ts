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

  it('사람인, 잡코리아, 링커리어에서만 찾게 하고 사이트 주소를 알려 준다', () => {
    expect(prompt).toContain('인턴 채용 공고를 사람인, 잡코리아, 링커리어에서 찾아 주세요.')
    expect(prompt).toContain('찾을 곳\n- 사람인 (saramin.co.kr)\n- 잡코리아 (jobkorea.co.kr)\n- 링커리어 (linkareer.com)\n')
    expect(prompt).toContain('다른 사이트의 주소를 적은 공고는 저장되지 않으므로 출력하지 않습니다.')
    expect(prompt).toContain('"url": "https://linkareer.com/activity/000000"')
    expect(prompt).not.toContain('example.com')
  })

  it('페이지가 열리지 않을 때는 검색 결과에서 확인한 내용만 적게 한다', () => {
    expect(prompt).toContain('페이지가 열리지 않으면 검색 결과에서 확인한 내용만 적습니다.')
  })

  it('쓸 수 있는 검색 횟수와 페이지 수를 알려 준다', () => {
    expect(prompt).toContain(`웹 검색은 ${SEARCH_LIMITS.searches}번, 페이지 열기는 ${SEARCH_LIMITS.pages}번까지`)
  })

  it('공고 규격과 예시를 알려 주고 JSON으로만 답하게 한다', () => {
    expect(prompt).toContain('설명 없이 JSON 배열 하나만 코드 블록으로 출력합니다.')
    expect(prompt).toContain('"maxLength"')
  })
})
