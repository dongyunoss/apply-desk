import { describe, expect, it } from 'vitest'
import { fillNotice, NO_ANSWER, readFillAnswer } from './extensionFill.ts'

describe('readFillAnswer', () => {
  it('프레임마다 채운 항목 이름을 읽는다', () => {
    expect(readFillAnswer({ ok: true, pages: [['성명', '이메일'], []] })).toEqual({
      ok: true,
      pages: [['성명', '이메일'], []],
    })
  })

  it('글자가 아닌 값은 버린다', () => {
    expect(readFillAnswer({ ok: true, pages: [['성명', 3, null], '이메일'] })).toEqual({ ok: true, pages: [['성명'], []] })
  })

  it('실패한 답은 이유를 그대로 둔다', () => {
    expect(readFillAnswer({ ok: false, error: 'Cannot access contents of the page' })).toEqual({
      ok: false,
      error: 'Cannot access contents of the page',
    })
  })

  it.each([undefined, null, 'ok', 3, {}, { ok: true }, { ok: true, pages: 'x' }, { ok: false }])(
    '모양이 다른 답은 실패로 본다: %j',
    (answer) => {
      expect(readFillAnswer(answer)).toEqual({ ok: false, error: 'bad-answer' })
    },
  )
})

describe('fillNotice', () => {
  it('채운 항목을 프레임에 걸쳐 한 번씩만 알려 준다', () => {
    expect(fillNotice({ ok: true, pages: [['성명', '이메일'], [], ['이메일', '연락처']] })).toEqual({
      done: true,
      text: '채용 사이트 페이지에 성명, 이메일, 연락처 항목을 채웠습니다. 내용을 확인한 뒤 직접 제출하세요.',
    })
  })

  it('닿았지만 맞는 빈 칸이 없으면 지원서 화면을 열라고 알려 준다', () => {
    const notice = fillNotice({ ok: true, pages: [[], []] })
    expect(notice.done).toBe(false)
    expect(notice.text).toContain('이름이 맞는 빈 칸을 찾지 못했습니다')
  })

  it('닿은 페이지가 없으면 다시 눌러 보라고 알려 준다', () => {
    expect(fillNotice({ ok: true, pages: [] })).toEqual({
      done: false,
      text: '채용 사이트 페이지에 닿지 못했습니다. 페이지가 다 열린 뒤에 다시 눌러 보세요.',
    })
  })

  it('확장 프로그램이 답하지 않으면 새로고침하라고 알려 준다', () => {
    expect(fillNotice({ ok: false, error: NO_ANSWER }).text).toBe(
      '확장 프로그램이 답하지 않았습니다. 이 화면을 새로고침한 뒤 다시 눌러 보세요.',
    )
  })

  it('그 밖의 실패는 이유를 붙인다', () => {
    expect(fillNotice({ ok: false, error: 'Extension context invalidated.' }).text).toBe(
      '자동입력을 하지 못했습니다 (Extension context invalidated.). 이 화면을 새로고침한 뒤 다시 눌러 보세요.',
    )
  })
})
