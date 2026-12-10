import { describe, expect, it } from 'vitest'
import { agentItems } from './domain/agentPrompt.ts'
import type { DocBlock, DocCell, DocPara } from './domain/formDoc.ts'
import { AI_LABEL, applyPicks, applyTexts, docText, outlineDoc, OutlineError, plannedCells, plannedTexts, shapeValue, type DocOutline } from './domain/formDocAi.ts'
import type { ProfileItem } from './domain/profile.ts'
import { FORM_FILE_MODEL, FormFileAgentError, pickBlanks, writeBlanks } from './formFileAgent.ts'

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

/** 문단의 key로 Claude에게 보여 준 id를 찾는다. */
const idOf = (outline: DocOutline, key: string) => [...outline.targets].find(([, one]) => one.key === key)?.[0] ?? 'none'

describe('outlineDoc', () => {
  it('양식의 글과 빈 칸의 자리를 적고, 내 정보의 내용이 든 글과 사용자가 적은 글은 가린다', () => {
    const outline = outlineDoc(blocks, { v3: '내가 적은 메일' }, Object.values(values))
    expect(outline.text).toContain('지원자명')
    expect(outline.text).toContain('H.P')
    expect(outline.text).not.toContain('김가상')
    expect(outline.text).not.toContain('내가 적은 메일')
    expect(outline.text).toContain('(적혀 있음)')
    // 고칠 수 있는 문단은 모두 고를 수 있다. 사용자가 적은 v3, 내 정보가 든 v5, 고칠 수 없는 v6는 아니다.
    const keys = [...outline.targets.values()].map((one) => one.key)
    expect(keys).toEqual(['title', 'l1', 'v1', 'l2', 'v2', 'l3', 'l4', 'v4', 'l5', 'l6'])
    // 글을 줄이지 않고 문서 전체를 보여 준다.
    expect(outline.text).toContain('가상상사 입사지원서')
    expect(outline.text).toContain('접수번호')
  })

  it('고칠 수 있는 곳이 없으면 그렇다고 알린다', () => {
    expect(() => outlineDoc([para('only', '고칠 수 없는 양식', false)], {}, [])).toThrow(OutlineError)
  })
})

describe('applyPicks', () => {
  it('고른 빈 칸에 내 정보를 넣고, 모르는 칸과 모르는 항목, 이미 고른 칸은 건너뛴다', () => {
    const outline = outlineDoc(blocks, {}, Object.values(values))
    const result = applyPicks(
      outline,
      [
        { blank: idOf(outline, 'v1'), text: '{성명}' },
        { blank: idOf(outline, 'v1'), text: '{이메일}' },
        { blank: idOf(outline, 'v2'), text: '{연락처}' },
        { blank: 'p999', text: '{성명}' },
        { blank: idOf(outline, 'v4'), text: '{없는 항목}' },
        // 이름표의 글을 바꾸려는 것은 버린다.
        { blank: idOf(outline, 'l1'), text: '{성명}' },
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
    expect(outline.text).toContain('"text":".  .  ."')
  })

  it('틀의 항목을 내용으로 바꾸고, 양식이 바라는 모양으로 바꿔 넣는다', () => {
    const outline = outlineDoc(dated, {}, [])
    const result = applyPicks(
      outline,
      [
        { blank: idOf(outline, 'd1'), text: '{생년월일:date_dots}' },
        { blank: idOf(outline, 'd2'), text: '(한글) {성명}  (영문) {영문 성명}' },
        { blank: idOf(outline, 'd3'), text: '{입학} ~ {졸업}' },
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
        { blank: idOf(outline, 'd1'), text: '2001.07.09' },
        { blank: idOf(outline, 'd2'), text: '{성명}은 성실하고 책임감이 강하며 어떤 일이든 끝까지 해내는 사람이라고 생각합니다' },
        { blank: idOf(outline, 'd3'), text: '{성명:date_dots}' },
      ],
      more,
      {},
    )
    expect(result.edits).toEqual({})
  })

  it('글 사이에 적을 자리가 있는 문단은 원래 글을 그대로 둔 틀만 받아들인다', () => {
    const doc: DocBlock[] = [
      para('n', '성 명 :              (인)'),
      para('b', '생년월일 :      년    월    일'),
      para('g', '(평점)          /          (만점)'),
      para('u', '연락처: ____________'),
      para('x', '지원 분야 : 영업'),
    ]
    const outline = outlineDoc(doc, {}, [])
    const picks = [
      { blank: idOf(outline, 'n'), text: '성 명 : {성명} (인)' },
      { blank: idOf(outline, 'b'), text: '생년월일 : {생년월일:year}년 {생년월일:month}월 {생년월일:day}일' },
      { blank: idOf(outline, 'u'), text: '연락처: {연락처:phone_dashed}' },
      // 원래 글을 바꾼 것, 글만 덧붙인 것은 버린다.
      { blank: idOf(outline, 'g'), text: '(학점) {성명} / (만점)' },
      { blank: idOf(outline, 'x'), text: '지원 분야 : 영업 {성명}팀' },
    ]
    expect(plannedCells(outline, picks, more, {})).toEqual({ n: '성명', b: '생년월일', u: '연락처' })
    expect(applyPicks(outline, picks, more, {}).edits).toEqual({
      n: '성 명 : 김가상 (인)',
      b: '생년월일 : 2001년 07월 09일',
      u: '연락처: 010-1234-5678',
    })
    // 사용자가 적은 문단은 건드리지 않는다.
    expect(applyPicks(outline, picks, more, { n: '내가 적음' }).edits.n).toBe('내가 적음')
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
      { type: 'tool_use', id: 'toolu_1', name: 'fill_blanks', input: { fills: [{ blank: idOf(outline, 'v1'), text: '{성명}' }, { blank: idOf(outline, 'v2'), text: '{연락처}' }], missing: ['생년월일', ' 생년월일 '] } },
    ])
    const { picks, missing } = await pickBlanks({ apiKey: 'test-key-0000', items, outline: outline.text, fetch: claude.fetch })
    expect(picks.map((one) => one.text)).toEqual(['{성명}', '{연락처}'])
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

describe('Claude 앱처럼 채우기', () => {
  it('내용까지 보여 주는 방식에서는 지금 적혀 있는 글을 가리지 않고 보여 준다', () => {
    const outline = outlineDoc(blocks, { v3: '내가 적은 메일' }, [], true)
    expect(outline.text).toContain('내가 적은 메일')
    expect(outline.text).toContain('김가상이 적어 둔 글')
    expect(outline.text).not.toContain('(적혀 있음)')
  })

  it('참고 파일을 글로 바꾼다. 표는 줄마다 칸을 이어 적고, 고친 내용이 들어간다', () => {
    expect(docText(blocks, { v1: '김가상' }).split('\n').slice(0, 2)).toEqual(['가상상사 입사지원서', '지원자명 | 김가상 | H.P | '])
  })

  it('Claude가 쓴 글을 문단에 넣는다. 사용자가 적은 곳, 고칠 수 없는 곳, 모르는 곳은 건너뛴다', () => {
    const outline = outlineDoc(blocks, { v3: '내가 적은 메일' }, [], true)
    const picks = [
      { blank: idOf(outline, 'v1'), text: '(한글) 김가상  (영문) KIM GASANG' },
      { blank: idOf(outline, 'v2'), text: '010-1234-5678\r\n' },
      { blank: idOf(outline, 'v3'), text: '덮어쓰려는 글' },
      { blank: 'p999', text: '모르는 곳' },
      { blank: idOf(outline, 'v4'), text: '   ' },
    ]
    const result = applyTexts(outline, picks, { v3: '내가 적은 메일' })
    expect(result.edits).toEqual({ v3: '내가 적은 메일', v1: '(한글) 김가상  (영문) KIM GASANG', v2: '010-1234-5678' })
    expect(result.filled).toEqual([
      { label: AI_LABEL, key: 'v1' },
      { label: AI_LABEL, key: 'v2' },
    ])
    expect(plannedTexts(outline, picks, { v3: '내가 적은 메일' })).toEqual({ v1: '(한글) 김가상 (영문) KIM GASANG', v2: '010-1234-5678' })
  })

  it('내 정보의 내용과 참고 파일의 글, 양식 전체를 보내고 Claude가 쓴 글을 돌려준다', async () => {
    const outline = outlineDoc(blocks, {}, [], true)
    const claude = fakeClaude([
      { type: 'tool_use', id: 'toolu_1', name: 'fill_blanks', input: { fills: [{ blank: idOf(outline, 'v1'), text: '김가상' }], missing: ['주소'] } },
    ])
    const result = await writeBlanks({
      apiKey: 'test-key-0000',
      profile: [{ name: '성명', value: '김가상' }],
      references: [{ name: '전에 낸 지원서.docx', text: '학교 | 가상대학교' }],
      outline: outline.text,
      fetch: claude.fetch,
    })
    expect(result).toEqual({ picks: [{ blank: idOf(outline, 'v1'), text: '김가상' }], missing: ['주소'] })
    expect(claude.bodies[0]).toContain('김가상')
    expect(claude.bodies[0]).toContain('가상대학교')
    expect(claude.bodies[0]).toContain('전에 낸 지원서.docx')
    expect(claude.bodies[0]).toContain('지원자명')
  })
})
