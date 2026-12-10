import { describe, expect, it } from 'vitest'
import { readPagesAnswer, readResults, readSnapshots } from './agentPages.ts'

const field = { id: 'ab12-1', kind: 'text', label: '이름', filled: false }
const lookAnswer = (page: object) => ({ kind: 'look', page: { title: '지원서', host: 'www.jobkorea.co.kr', fields: [], openers: [], ...page } })

describe('readPagesAnswer', () => {
  it('확장 프로그램이 돌려준 프레임들을 그대로 받는다', () => {
    expect(readPagesAnswer({ ok: true, frames: [1, 2] })).toEqual({ ok: true, frames: [1, 2] })
  })

  it('실패와 알 수 없는 모양의 답은 실패로 본다', () => {
    expect(readPagesAnswer({ ok: false, error: 'Cannot access contents of the page' })).toEqual({
      ok: false,
      error: 'Cannot access contents of the page',
    })
    expect(readPagesAnswer(null)).toEqual({ ok: false, error: 'bad-answer' })
    expect(readPagesAnswer({ ok: true })).toEqual({ ok: false, error: 'bad-answer' })
    expect(readPagesAnswer({ ok: true, frames: 'x' })).toEqual({ ok: false, error: 'bad-answer' })
  })
})

describe('readSnapshots', () => {
  it('칸이나 버튼이 있는 페이지만 모은다', () => {
    const pages = readSnapshots([
      lookAnswer({ fields: [field] }),
      lookAnswer({ host: 'ads.jobkorea.co.kr' }),
      lookAnswer({ host: 'www.saramin.co.kr', openers: [{ id: 'cd34-1', text: '연도 선택' }] }),
    ])
    expect(pages.map((page) => page.host)).toEqual(['www.jobkorea.co.kr', 'www.saramin.co.kr'])
    expect(pages[0].fields).toEqual([field])
  })

  it('정해 둔 모양이 아닌 답은 버리고, 모르는 속성은 떼어 낸다', () => {
    const pages = readSnapshots([
      null,
      { kind: 'act', results: [] },
      lookAnswer({ fields: [{ ...field, kind: 'password' }] }),
      lookAnswer({ fields: [{ ...field, label: '가'.repeat(201) }] }),
      lookAnswer({ fields: [{ ...field, value: '칸에 적힌 내용' }] }),
    ])
    expect(pages).toHaveLength(1)
    expect(pages[0].fields).toEqual([field])
  })
})

describe('readResults', () => {
  it('프레임들이 돌려준 결과를 시킨 순서대로 모은다', () => {
    const results = readResults(
      [
        { kind: 'act', results: [{ index: 2, result: { ok: false, reason: 'too-long' } }] },
        { kind: 'act', results: [{ index: 0, result: { ok: true, choices: [{ id: 'ab12-9', text: '1999년' }] } }] },
      ],
      3,
    )
    expect(results).toEqual([
      { ok: true, choices: [{ id: 'ab12-9', text: '1999년' }] },
      { ok: false, reason: 'unknown-id' },
      { ok: false, reason: 'too-long' },
    ])
  })

  it('어느 페이지도 하지 않은 일과 모양이 다른 답은 칸을 찾지 못한 것으로 본다', () => {
    expect(readResults([], 2)).toEqual(Array(2).fill({ ok: false, reason: 'unknown-id' }))
    expect(readResults(['x', { kind: 'act', results: [{ index: 5, result: { ok: true } }] }], 1)).toEqual([
      { ok: false, reason: 'unknown-id' },
    ])
  })
})
