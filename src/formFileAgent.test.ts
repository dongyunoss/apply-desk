import { describe, expect, it } from 'vitest'
import { agentItems } from './domain/agentPrompt.ts'
import type { DocBlock, DocCell, DocPara } from './domain/formDoc.ts'
import { applyPicks, outlineDoc, OutlineError, shapeValue } from './domain/formDocAi.ts'
import type { ProfileItem } from './domain/profile.ts'
import { FORM_FILE_MODEL, FormFileAgentError, pickBlanks } from './formFileAgent.ts'

/** 내 정보. 모두 가상의 값이다. */
const profile: ProfileItem[] = [
  { id: 'name', label: '성명', type: 'short', value: '김가상' },
  { id: 'phone', label: '연락처', type: 'short', value: '010-1234-5678' },
  { id: 'email', label: '이메일', type: 'short', value: 'gasang@example.com' },
]
const { items, values } = agentItems(profile)

const para = (key: string, text: string, editable = true): DocPara => ({ kind: 'para', key, text, editable, bold: false, align: 'left' })
const cell = (row: number, col: number, block: DocBlock, colSpan = 1): DocCell => ({ row, col, rowSpan: 1, colSpan, fill: null, blocks: [block] })

/** 칸 이름이 내 정보 항목과 다른 양식 */
const blocks: DocBlock[] = [
  para('title', '가상상사 입사지원서'),
  {
    kind: 'table',
    cols: 4,
    widths: [],
    rows: [
      [cell(0, 0, para('l1', '지원자명')), cell(0, 1, para('v1', '')), cell(0, 2, para('l2', 'H.P')), cell(0, 3, para('v2', ''))],
      [cell(1, 0, para('l3', '전자우편')), cell(1, 1, para('v3', '')), cell(1, 2, para('l4', '보호자 성명')), cell(1, 3, para('v4', ''))],
      [cell(2, 0, para('l5', '비고')), cell(2, 1, para('v5', '김가상이 적어 둔 글'), 3)],
      [cell(3, 0, para('l6', '접수번호')), cell(3, 1, para('v6', '', false), 3)],
    ],
  },
]

describe('outlineDoc', () => {
  it('양식의 글과 빈 칸의 자리를 적고, 내 정보의 내용이 든 글과 사용자가 적은 글은 가린다', () => {
    const outline = outlineDoc(blocks, { v3: '내가 적은 메일' }, Object.values(values))
    expect(outline.text).toContain('지원자명')
    expect(outline.text).toContain('H.P')
    expect(outline.text).not.toContain('김가상')
    expect(outline.text).not.toContain('내가 적은 메일')
    expect(outline.text).toContain('(적혀 있음)')
    // 빈 칸은 v1, v2, v4. 사용자가 적은 v3와 고칠 수 없는 v6는 빈 칸이 아니다.
    expect([...outline.targets.values()].map((one) => one.key)).toEqual(['v1', 'v2', 'v4'])
  })

  it('채울 빈 칸이 없으면 그렇다고 알린다', () => {
    expect(() => outlineDoc([para('only', '표가 없는 양식')], {}, [])).toThrow(OutlineError)
  })
})

describe('applyPicks', () => {
  it('고른 빈 칸에 내 정보를 넣고, 모르는 칸과 모르는 항목, 이미 고른 칸은 건너뛴다', () => {
    const outline = outlineDoc(blocks, {}, Object.values(values))
    const result = applyPicks(
      outline,
      [
        { blank: 'b1', text: '{성명}' },
        { blank: 'b1', text: '{이메일}' },
        { blank: 'b2', text: '{연락처}' },
        { blank: 'b9', text: '{성명}' },
        { blank: 'b3', text: '{없는 항목}' },
      ],
      values,
      { other: '그대로' },
    )
    expect(result.edits).toEqual({ other: '그대로', v1: '김가상', v2: '010-1234-5678' })
    expect(result.filled).toEqual([
      { label: '성명', key: 'v1' },
      { label: '연락처', key: 'v2' },
    ])
  })
})

/** Claude API의 답을 흉내 낸다. 받은 요청을 적어 둔다. */
function fakeClaude(content: unknown[], stopReason = 'tool_use', status = 200) {
  const bodies: string[] = []
  const fetch = (async (_url: unknown, init?: RequestInit) => {
    bodies.push(String(init?.body))
    const body =
      status === 200
        ? { id: 'msg_test', type: 'message', role: 'assistant', model: FORM_FILE_MODEL, content, stop_reason: stopReason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }
        : { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }) as typeof globalThis.fetch
  return { fetch, bodies }
}

describe('틀과 표시만 있는 칸', () => {
  const dated: DocBlock[] = [
    {
      kind: 'table',
      cols: 2,
      widths: [],
      rows: [
        [cell(0, 0, para('a', '시험일')), cell(0, 1, para('d1', '.  .  .'))],
        [cell(1, 0, para('b', '성명')), cell(1, 1, para('d2', ''))],
        [cell(2, 0, para('c', '기간')), cell(2, 1, para('d3', '.    ~      .'))],
      ],
    },
  ]
  const more = { 성명: '김가상', '영문 성명': 'KIM GASANG', 생년월일: '2001-07-09', 입학: '2020.03', 졸업: '2024.02', 연락처: '01012345678' }

  it('적을 자리만 표시해 둔 칸도 빈 칸으로 보고, 표시를 Claude에게 알려 준다', () => {
    const outline = outlineDoc(dated, {}, [])
    expect([...outline.targets.values()].map((one) => one.key)).toEqual(['d1', 'd2', 'd3'])
    expect(outline.text).toContain('"marks":".  .  ."')
  })

  it('틀의 항목을 내용으로 바꾸고, 양식이 바라는 모양으로 바꿔 넣는다', () => {
    const outline = outlineDoc(dated, {}, [])
    const result = applyPicks(
      outline,
      [
        { blank: 'b1', text: '{생년월일:date_dots}' },
        { blank: 'b2', text: '(한글) {성명}  (영문) {영문 성명}' },
        { blank: 'b3', text: '{입학} ~ {졸업}' },
      ],
      more,
      {},
    )
    expect(result.edits).toEqual({ d1: '2001.07.09', d2: '(한글) 김가상  (영문) KIM GASANG', d3: '2020.03 ~ 2024.02' })
    expect(result.filled.map((one) => one.label)).toEqual(['생년월일', '성명', '영문 성명', '입학', '졸업'])
  })

  it('항목이 없는 글, 지어낸 긴 글, 바꿀 수 없는 모양은 넣지 않는다', () => {
    const outline = outlineDoc(dated, {}, [])
    const result = applyPicks(
      outline,
      [
        { blank: 'b1', text: '2001.07.09' },
        { blank: 'b2', text: '{성명}은 성실하고 책임감이 강하며 어떤 일이든 끝까지 해내는 사람이라고 생각합니다' },
        { blank: 'b3', text: '{성명:date_dots}' },
      ],
      more,
      {},
    )
    expect(result.edits).toEqual({})
  })

  it('내용을 모양에 맞게 바꾼다', () => {
    expect(shapeValue('2001-07-09', 'date_compact')).toBe('20010709')
    expect(shapeValue('2001년 7월 9일', 'date_short')).toBe('010709')
    expect(shapeValue('2020.03', 'year_month_dots')).toBe('2020.03')
    expect(shapeValue('2020.03', 'date_dots')).toBeNull()
    expect(shapeValue('01012345678', 'phone_dashed')).toBe('010-1234-5678')
    expect(shapeValue('김가상', 'year')).toBeNull()
  })
})

describe('pickBlanks', () => {
  it('양식의 모양과 항목 이름만 보내고, Claude가 고른 칸을 돌려준다', async () => {
    const outline = outlineDoc(blocks, {}, Object.values(values))
    const claude = fakeClaude([
      { type: 'tool_use', id: 'toolu_1', name: 'fill_blanks', input: { fills: [{ blank: 'b1', text: '{성명}' }, { blank: 'b2', text: '{연락처}' }], missing: ['생년월일', ' 생년월일 '] } },
    ])
    const { picks, missing } = await pickBlanks({ apiKey: 'test-key-0000', items, outline: outline.text, fetch: claude.fetch })
    expect(picks).toEqual([
      { blank: 'b1', text: '{성명}' },
      { blank: 'b2', text: '{연락처}' },
    ])
    expect(missing).toEqual(['생년월일'])
    expect(claude.bodies).toHaveLength(1)
    expect(claude.bodies[0]).toContain('지원자명')
    expect(claude.bodies[0]).toContain('성명')
    for (const secret of Object.values(values)) expect(claude.bodies[0]).not.toContain(secret)
    expect(applyPicks(outline, picks, values, {}).edits).toEqual({ v1: '김가상', v2: '010-1234-5678' })
  })

  it('Claude가 도구를 부르지 않으면 고른 칸이 없다', async () => {
    const claude = fakeClaude([{ type: 'text', text: '넣을 칸이 없습니다.' }], 'end_turn')
    expect(await pickBlanks({ apiKey: 'test-key-0000', items, outline: '[]', fetch: claude.fetch })).toEqual({ picks: [], missing: [] })
  })

  it('모양이 틀린 답은 받아들이지 않는다', async () => {
    const claude = fakeClaude([{ type: 'tool_use', id: 'toolu_1', name: 'fill_blanks', input: { fills: [{ blank: 7 }] } }])
    await expect(pickBlanks({ apiKey: 'test-key-0000', items, outline: '[]', fetch: claude.fetch })).rejects.toThrow(FormFileAgentError)
  })

  it('키가 맞지 않으면 까닭을 알려 준다', async () => {
    const claude = fakeClaude([], 'end_turn', 401)
    await expect(pickBlanks({ apiKey: 'test-key-0000', items, outline: '[]', fetch: claude.fetch })).rejects.toThrow('API 키가 맞지 않습니다')
  })
})
