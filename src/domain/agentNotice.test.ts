import { describe, expect, it } from 'vitest'
import { agentFailure, agentLogLine, agentNotice } from './agentNotice.ts'

describe('agentLogLine', () => {
  it('Claude가 판단하는 중인 것을 알린다', () => {
    expect(agentLogLine({ kind: 'thinking', turn: 1 })).toBe('Claude가 양식을 보고 넣을 칸을 고르고 있습니다.')
    expect(agentLogLine({ kind: 'thinking', turn: 3 })).toContain('3번째')
    expect(agentLogLine({ kind: 'looking' })).toBe('양식을 다시 읽었습니다.')
  })

  it('넣은 칸과 넣지 못한 칸을 이유와 함께 알린다', () => {
    expect(agentLogLine({ kind: 'filled', item: '성명', field: '지원자명' })).toBe('성명 항목을 "지원자명" 칸에 넣었습니다.')
    expect(agentLogLine({ kind: 'filled', item: '성명', field: '' })).toBe('성명 항목을 이름 없는 칸에 넣었습니다.')
    expect(agentLogLine({ kind: 'skipped', item: '이메일', field: '메일', reason: 'already-filled' })).toBe(
      '이메일 항목은 "메일" 칸에 넣지 못했습니다 (이미 내용이 있음).',
    )
    // 미리 알아 두지 않은 이유는 받은 그대로 보여 준다.
    expect(agentLogLine({ kind: 'skipped', item: '이메일', field: '메일', reason: 'something-new' })).toContain(
      '(something-new)',
    )
  })

  it('누른 것과 누르지 않은 것을 알린다', () => {
    expect(agentLogLine({ kind: 'clicked', target: '연도 선택', ok: true })).toBe('"연도 선택"을 눌렀습니다.')
    expect(agentLogLine({ kind: 'clicked', target: '연도 선택', ok: false })).toContain('누르지 않았습니다')
  })
})

describe('agentNotice', () => {
  it('채운 항목을 알리고 직접 제출하라고 한다', () => {
    expect(agentNotice({ filled: ['성명', '연락처'], finished: true })).toEqual({
      done: true,
      text: 'AI가 채용 사이트 페이지에 성명, 연락처 항목을 채웠습니다. 내용을 확인한 뒤 직접 제출하세요.',
    })
  })

  it('채운 칸이 없으면 안내로 알린다', () => {
    const notice = agentNotice({ filled: [], finished: true })
    expect(notice.done).toBe(false)
    expect(notice.text).toContain('찾지 못했습니다')
  })

  it('다 하지 못하고 멈췄으면 그렇다고 알린다', () => {
    expect(agentNotice({ filled: ['성명'], finished: false }).text).toContain('여기까지만 했습니다')
  })
})

describe('agentFailure', () => {
  it('멈춘 이유에 그때까지 채운 항목을 덧붙인다', () => {
    expect(agentFailure('AI 자동입력을 중단했습니다.', [])).toBe('AI 자동입력을 중단했습니다.')
    expect(agentFailure('AI 자동입력을 중단했습니다.', ['성명'])).toBe(
      'AI 자동입력을 중단했습니다. 그때까지 성명 항목은 채웠으니 채용 사이트 페이지에서 확인하세요.',
    )
  })
})
