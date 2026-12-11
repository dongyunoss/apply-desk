import { describe, expect, it } from 'vitest'
import { fillDoc, type DocBlock, type DocCell, type DocPara, type DocTable } from './formDoc.ts'
import { referenceEntries, referenceNotice, referencePairs } from './referenceFill.ts'

let made = 0
const para = (text: string): DocPara => ({ kind: 'para', key: `r${made++}`, text, editable: true, bold: false, align: 'left' })

type Spec = string | { text: string; colSpan?: number; fill?: string } | null

function table(rows: Spec[][]): DocTable {
  return {
    kind: 'table',
    cols: rows[0].length,
    widths: [],
    rows: rows.map((row, r) =>
      row.flatMap((spec, col): DocCell[] => {
        if (spec === null) return []
        const cell = typeof spec === 'string' ? { text: spec } : spec
        return [{ row: r, col, rowSpan: 1, colSpan: cell.colSpan ?? 1, fill: cell.fill ?? null, blocks: [para(cell.text)] }]
      }),
    ),
  }
}

const old = (): DocBlock[] => [
  table([
    ['성 명', '김가상', '생년월일', '2000.01.02'],
    ['주 소', { text: '가상시 예시구 보기로 1', colSpan: 3 }, null, null],
  ]),
  table([[{ text: '지원동기', colSpan: 2 }, null], [{ text: '가상의 지원동기 글입니다.\n둘째 줄입니다.', colSpan: 2 }, null]]),
]

describe('referencePairs', () => {
  it('이름 칸의 오른쪽에 적힌 내용을 뽑고, 내용 칸을 이름으로 다시 보지 않는다', () => {
    const pairs = referencePairs(old(), {})
    expect(pairs.map((pair) => [pair.label, pair.value])).toEqual([
      ['성 명', '김가상'],
      ['생년월일', '2000.01.02'],
      ['주 소', '가상시 예시구 보기로 1'],
      ['지원동기', '가상의 지원동기 글입니다.\n둘째 줄입니다.'],
    ])
    expect(pairs[0].names).toContain('이름')
  })

  it('앱에서 채워 둔(고친) 내용도 뽑는다', () => {
    const blank = table([['연락처', '']])
    const key = (blank.rows[0][1].blocks[0] as DocPara).key
    expect(referencePairs([blank], { [key]: '010-0000-0000' })).toMatchObject([{ label: '연락처', value: '010-0000-0000' }])
    expect(referencePairs([blank], {})).toEqual([])
  })

  it('바탕색이 같은 오른쪽 칸은 이름으로 보고, 아래 칸에서 내용을 찾는다', () => {
    const pairs = referencePairs(
      [table([[{ text: '학교명', fill: '#EEEEEE' }, { text: '전공', fill: '#EEEEEE' }], ['가상대학교', '가상학과']])],
      {},
    )
    expect(pairs.map((pair) => [pair.label, pair.value])).toEqual([
      ['학교명', '가상대학교'],
      ['전공', '가상학과'],
    ])
  })

  it('같은 이름에 다른 내용이 여럿이면 버린다', () => {
    const pairs = referencePairs([table([['기간', '2019~2023']]), table([['기간', '2023~2024'], ['직위', '인턴']])], {})
    expect(pairs.map((pair) => pair.label)).toEqual(['직위'])
  })
})

describe('referenceEntries', () => {
  const form = (): DocBlock[] => [table([['이름', '', '주소', ''], ['지원 동기', { text: '', colSpan: 3 }, null, null]])]

  it('새 양식의 이름이 같은 빈 칸에 전에 쓴 내용을 채운다', () => {
    const target = form()
    const entries = referenceEntries([{ name: '옛지원서.docx', blocks: old(), edits: {} }], target, [])
    const result = fillDoc(target, entries, {})
    expect(result.filled.map((one) => one.label)).toEqual(['성 명', '주 소', '지원동기'])
    expect(Object.values(result.edits)).toEqual(['김가상', '가상시 예시구 보기로 1', '가상의 지원동기 글입니다.\n둘째 줄입니다.'])
    expect(referenceNotice(result.filled, entries)).toContain('옛지원서.docx에서 성 명, 주 소, 지원동기')
  })

  it('내 정보가 맡은 이름은 빼고, 앞에 놓인 파일을 먼저 쓴다', () => {
    const other: DocBlock[] = [table([['주소', '다른시 다른구']])]
    const entries = referenceEntries(
      [
        { name: 'a.docx', blocks: other, edits: {} },
        { name: 'b.docx', blocks: old(), edits: {} },
      ],
      form(),
      ['성명', '이름'],
    )
    expect(entries.map((entry) => [entry.source, entry.label])).toEqual([
      ['a.docx', '주소'],
      ['b.docx', '생년월일'],
      ['b.docx', '지원동기'],
    ])
  })

  it('빈 양식을 참고 파일로 골라도 이름이 내용으로 들어가지 않는다', () => {
    const empty: DocBlock[] = [table([['이름', '주소'], ['', '']]), table([['기간', '학교명', '전공']])]
    const target: DocBlock[] = [table([['기간', ''], ['학교명', '']])]
    expect(fillDoc(target, referenceEntries([{ name: '빈양식.docx', blocks: empty, edits: {} }], target, []), {}).filled).toEqual([])
    expect(referencePairs(empty, {}).map((pair) => pair.label)).toEqual(['기간'])
  })

  it('가져온 것이 없으면 알리는 말도 없다', () => {
    expect(referenceNotice([{ label: '성명' }], [])).toBe('')
  })
})
