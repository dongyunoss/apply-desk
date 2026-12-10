import { describe, expect, it } from 'vitest'
import { buildAutofillEntries } from './profileEntries.ts'
import { allParas, cellNames, fillDoc, fillDocNotice, paraText, type DocBlock, type DocCell, type DocPara, type DocTable } from './formDoc.ts'
import type { ProfileItem } from '../profile/profile.ts'

let made = 0
const para = (text: string, editable = true): DocPara => ({ kind: 'para', key: `p${made++}`, text, editable, bold: false, align: 'left' })

interface CellSpec {
  text?: string
  rowSpan?: number
  colSpan?: number
  editable?: boolean
  blocks?: DocBlock[]
}

/** 줄마다 칸의 글을 적어 표를 만든다. 합친 칸에 가려지는 자리는 null로 적는다. */
function table(rows: Array<Array<string | CellSpec | null>>): DocTable {
  return {
    kind: 'table',
    cols: rows[0].length,
    widths: [],
    rows: rows.map((row, r) =>
      row.flatMap((spec, col): DocCell[] => {
        if (spec === null) return []
        const cell = typeof spec === 'string' ? { text: spec } : spec
        return [
          {
            row: r,
            col,
            rowSpan: cell.rowSpan ?? 1,
            colSpan: cell.colSpan ?? 1,
            fill: null,
            blocks: cell.blocks ?? [para(cell.text ?? '', cell.editable ?? true)],
          },
        ]
      }),
    ),
  }
}

const profile: ProfileItem[] = [
  { id: 'name', label: '성명', type: 'short', value: '홍길동' },
  { id: 'phone', label: '연락처', type: 'short', value: '010-0000-0000' },
  { id: 'email', label: '이메일', type: 'short', value: 'gildong@example.com' },
  { id: 'school', label: '학교', type: 'short', value: '가상대학교' },
  { id: 'major', label: '전공', type: 'short', value: '' },
  { id: 'why', label: '지원 동기', type: 'long', value: '첫 줄\n둘째 줄' },
]
const entries = buildAutofillEntries(profile)

/** 채운 뒤 표의 칸마다 보이는 글 */
const shown = (blocks: DocBlock[], edits: Record<string, string>) => allParas(blocks).map((one) => paraText(one, edits))

describe('cellNames', () => {
  it('공백, 괄호 안의 말, 앞뒤의 표시를 뗀 이름으로 본다', () => {
    expect(cellNames('성  명')).toEqual(['성명'])
    expect(cellNames('* 연락처 :')).toEqual(['연락처'])
    expect(cellNames('성명(한글)')).toEqual(['성명'])
    expect(cellNames('Ｅ-mail')).toEqual(['e-mail'])
    expect(cellNames('휴대폰 번호')).toEqual(['휴대폰번호', '휴대폰'])
    expect(cellNames('주소')).toEqual(['주소'])
    expect(cellNames(' ※ ')).toEqual([])
  })
})

describe('fillDoc', () => {
  it('이름이 같은 칸의 오른쪽 빈 칸에 내 정보를 채운다', () => {
    const blocks = [table([['성 명', '', 'E-mail', ''], ['휴대폰 번호', '', '생년월일', '']])]
    const { edits, filled } = fillDoc(blocks, entries, {})
    expect(shown(blocks, edits)).toEqual(['성 명', '홍길동', 'E-mail', 'gildong@example.com', '휴대폰 번호', '010-0000-0000', '생년월일', ''])
    expect(filled.map((one) => one.label)).toEqual(['성명', '이메일', '연락처'])
  })

  it('오른쪽이 차 있으면 아래 빈 칸에 채운다', () => {
    const blocks = [table([['학교명', '전공', '학점'], ['', '', ''], ['', '', '']])]
    const { edits } = fillDoc(blocks, entries, {})
    // 전공은 내 정보에 내용이 없어 비워 둔다.
    expect(shown(blocks, edits)).toEqual(['학교명', '전공', '학점', '가상대학교', '', '', '', '', ''])
  })

  it('합친 칸의 오른쪽과 아래는 합친 칸이 끝나는 자리에서 찾는다', () => {
    const blocks = [
      table([
        [{ text: '성명', rowSpan: 2 }, { text: '', rowSpan: 2 }, '사진'],
        [null, null, ''],
        [{ text: '지원 동기', colSpan: 3 }, null, null],
        [{ text: '', colSpan: 3 }, null, null],
      ]),
    ]
    const { edits } = fillDoc(blocks, entries, {})
    expect(shown(blocks, edits)).toEqual(['성명', '홍길동', '사진', '', '지원 동기', '첫 줄\n둘째 줄'])
  })

  it('옆에 길게 놓인 칸과 아래 줄의 넓게 합친 칸에는 채우지 않는다', () => {
    const blocks = [
      table([
        ['이름', '김철수', '연락처', '010-1111-1111', { text: '', rowSpan: 2 }],
        ['학교', '다른대학교', 'E-mail', 'a@example.com', null],
        ['주 소', { text: '', colSpan: 4 }, null, null, null],
        ['성명', { text: '', rowSpan: 2 }, '이메일', { text: '', colSpan: 2 }, null],
        ['연락처', null, '학교', { text: '', colSpan: 2 }, null],
      ]),
    ]
    const { edits, filled } = fillDoc(blocks, entries, {})
    // 첫 두 줄의 이름 칸은 옆이 차 있다. 그 아래의 주소 칸이나 옆의 사진 칸에 채우지 않는다.
    // 넷째 줄의 성명은 옆 칸이 두 줄을 차지해 채우지 않는다. 이메일과 학교는 제 옆 칸에 채운다.
    expect(filled.map((one) => one.label)).toEqual(['이메일', '학교'])
    expect(shown(blocks, edits)).toEqual([
      ...['이름', '김철수', '연락처', '010-1111-1111', ''],
      ...['학교', '다른대학교', 'E-mail', 'a@example.com'],
      ...['주 소', ''],
      ...['성명', '', '이메일', 'gildong@example.com'],
      ...['연락처', '학교', '가상대학교'],
    ])
  })

  it('이미 글이 있는 칸, 고칠 수 없는 칸, 표가 든 칸은 건드리지 않는다', () => {
    const inner = table([['안쪽', '']])
    const blocks = [
      table([
        ['성명', '김철수'],
        ['연락처', { text: '', editable: false }],
        ['이메일', { blocks: [para(''), inner] }],
        ['학교', '   '],
      ]),
    ]
    const { edits, filled } = fillDoc(blocks, entries, {})
    expect(filled.map((one) => one.label)).toEqual(['학교'])
    expect(Object.values(edits)).toEqual(['가상대학교'])
  })

  it('앞서 직접 적은 칸은 빈 칸으로 보지 않는다', () => {
    const blocks = [table([['성명', ''], ['연락처', '']])]
    const mine = { [allParas(blocks)[1].key]: '직접 적은 이름' }
    const { edits, filled } = fillDoc(blocks, entries, mine)
    expect(shown(blocks, edits)).toEqual(['성명', '직접 적은 이름', '연락처', '010-0000-0000'])
    expect(filled.map((one) => one.label)).toEqual(['연락처'])
    expect(mine).toEqual({ [allParas(blocks)[1].key]: '직접 적은 이름' })
  })

  it('같은 항목은 처음 찾은 한 곳에만 채우고, 이름이 일부만 겹치는 칸에는 채우지 않는다', () => {
    const blocks = [table([['보호자 성명', ''], ['성명', ''], ['성명', ''], ['이름을 한글로 정확히 적어 주시기 바랍니다', '']])]
    const { edits } = fillDoc(blocks, entries, {})
    expect(shown(blocks, edits)).toEqual(['보호자 성명', '', '성명', '홍길동', '성명', '', '이름을 한글로 정확히 적어 주시기 바랍니다', ''])
  })

  it('채울 자리가 없는 이름 칸은 넘어가고 다음 같은 이름에서 채운다', () => {
    const blocks = [table([['성명', '(서명)'], ['성명', '']])]
    expect(shown(blocks, fillDoc(blocks, entries, {}).edits)).toEqual(['성명', '(서명)', '성명', '홍길동'])
  })

  it('표 안의 표도 채우고, 표 밖의 글은 채우지 않는다', () => {
    const inner = table([['이메일', '']])
    const blocks: DocBlock[] = [para('성명:'), para(''), table([[{ blocks: [inner] }, '']])]
    const { edits, filled } = fillDoc(blocks, entries, {})
    expect(filled.map((one) => one.label)).toEqual(['이메일'])
    expect(shown(blocks, edits)).toEqual(['성명:', '', '이메일', 'gildong@example.com', ''])
  })
})

describe('fillDocNotice', () => {
  it('채운 항목을 알리고, 채운 것이 없으면 직접 적으라고 알린다', () => {
    expect(fillDocNotice([{ label: '성명', key: 'a' }, { label: '연락처', key: 'b' }])).toEqual({
      done: true,
      text: expect.stringContaining('성명, 연락처 항목을 채웠습니다'),
    })
    expect(fillDocNotice([])).toEqual({ done: false, text: expect.stringContaining('찾지 못했습니다') })
  })
})
