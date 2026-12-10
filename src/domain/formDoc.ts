import type { AutofillEntry } from './autofillPage.ts'

/**
 * 올린 양식 파일(docx, hwpx)을 화면에 보여 주고 채우기 위한 모양.
 *
 * 파일의 종류와 상관없이 문단과 표로만 본다. 문단마다 key가 있고, 고친 내용은 "key → 새 글"로 적어 둔다.
 * 원래 파일은 건드리지 않고, 내려받을 때 고친 문단만 바꿔 넣는다.
 */

export type FormKind = 'docx' | 'hwpx'

export interface DocPara {
  kind: 'para'
  /** 이 문단을 가리키는 이름. 같은 파일이면 늘 같다. */
  key: string
  /** 파일에 적혀 있던 글 */
  text: string
  /** 고칠 수 있는 문단인지. 입력 필드나 수식처럼 글만 바꾸면 망가지는 것이 든 문단은 고치지 않는다. */
  editable: boolean
  bold: boolean
  align: 'left' | 'center' | 'right'
}

export interface DocCell {
  /** 표에서의 자리. 0부터 센다. 합친 칸은 왼쪽 위 자리를 적는다. */
  row: number
  col: number
  rowSpan: number
  colSpan: number
  /** 칸의 바탕색(#RRGGBB). 없으면 null */
  fill: string | null
  blocks: DocBlock[]
}

export interface DocTable {
  kind: 'table'
  /** 표의 열 수 */
  cols: number
  /** 열의 너비 비율. 알 수 없으면 빈 배열 */
  widths: number[]
  /** 줄마다 그 줄에서 시작하는 칸들 */
  rows: DocCell[][]
}

export type DocBlock = DocPara | DocTable

/** 고친 내용. 문단의 key → 새 글 */
export type DocEdits = Record<string, string>

/** 문단에 지금 보이는 글. 고쳤으면 고친 글이다. */
export const paraText = (para: DocPara, edits: DocEdits): string => edits[para.key] ?? para.text

/** 문서의 모든 문단을 차례로 돌려준다. 표 안의 문단도 든다. */
export function allParas(blocks: DocBlock[]): DocPara[] {
  return blocks.flatMap((block) =>
    block.kind === 'para' ? [block] : block.rows.flatMap((row) => row.flatMap((cell) => allParas(cell.blocks))),
  )
}

/** 문서의 모든 표를 차례로 돌려준다. 표 안의 표도 든다. */
function allTables(blocks: DocBlock[]): DocTable[] {
  return blocks.flatMap((block) =>
    block.kind === 'para'
      ? []
      : [block, ...block.rows.flatMap((row) => row.flatMap((cell) => allTables(cell.blocks)))],
  )
}

const BLANK = /^[\s 　]*$/

/** 칸에 든 글을 한 줄로 */
const cellText = (cell: DocCell, edits: DocEdits) =>
  cell.blocks.map((block) => (block.kind === 'para' ? paraText(block, edits) : '\u0000')).join('\n')

/**
 * 표의 칸에 적힌 이름을 비교용 이름들로 바꾼다. "성  명", "* 연락처 :", "E-mail", "성명(한글)" 같은 것을 맞춰 보려는 것이다.
 * 공백, 괄호 안의 말, 앞뒤의 표시 글자, 대소문자를 무시한다. "휴대폰 번호", "이메일 주소"처럼 뒤에 말이 붙은 이름은
 * 그 말을 뗀 이름으로도 본다. 채용 사이트의 칸 이름을 맞출 때(autofillPage.ts)와 같은 기준이다.
 */
export function cellNames(text: string): string[] {
  const name = text
    .normalize('NFKC')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, '')
    .replace(/\s+/g, '')
    .replace(/^[*※·ㆍ•■□▶▷○●\-–—]+|[*※:]+$/g, '')
    .toLowerCase()
  return [name, name.replace(/(번호|주소)$/, '')].filter((one, index, all) => one !== '' && all.indexOf(one) === index)
}

/** 표 이름으로 보기에는 긴 글. 이보다 길면 설명으로 본다. */
const MAX_NAME_LENGTH = 20

export interface FillResult {
  /** 채운 뒤의 고친 내용. 앞서 고친 것도 그대로 들어 있다. */
  edits: DocEdits
  /** 채운 내 정보 항목의 이름과, 채운 문단의 key */
  filled: Array<{ label: string; key: string }>
}

/**
 * 표에서 이름이 내 정보 항목과 같은 칸을 찾아, 그 오른쪽 빈 칸에 내 정보를 채운다.
 * 오른쪽에 채울 칸이 없으면(이름이 가로로 늘어선 표) 바로 아래 빈 칸에 채운다.
 *
 * 틀린 칸에 채우느니 비워 둔다.
 * - 이미 글이 있는 칸, 고칠 수 없는 칸, 표가 든 칸은 건드리지 않는다.
 * - 오른쪽 칸은 이름 칸과 같은 줄에서 시작하고 이름 칸보다 높지 않아야 한다. 옆에 길게 놓인 사진 칸 같은 곳에 채우지 않으려는 것이다.
 * - 아래 칸은 이름 칸과 너비가 꼭 같아야 한다. 아래 줄의 넓게 합친 칸(다른 항목의 칸)에 채우지 않으려는 것이다.
 * - 이름이 일부만 겹치는 칸(예: 보호자 성명)에는 채우지 않는다. 같은 항목은 처음 찾은 한 곳에만 채운다.
 * - 표 밖의 글("성명: ____" 같은 것)은 채우지 않는다.
 */
export function fillDoc(blocks: DocBlock[], entries: AutofillEntry[], current: DocEdits): FillResult {
  const edits: DocEdits = { ...current }
  const filled: FillResult['filled'] = []
  const used = new Set<AutofillEntry>()

  for (const table of allTables(blocks)) {
    const cells = table.rows.flat()
    /** 표의 (row, col) 자리를 차지한 칸. 합친 칸은 차지한 모든 자리에서 찾아진다. */
    const at = (row: number, col: number) =>
      cells.find(
        (cell) => row >= cell.row && row < cell.row + cell.rowSpan && col >= cell.col && col < cell.col + cell.colSpan,
      )
    /** 채워도 되는 빈 칸이면 채울 문단을 돌려준다. */
    const blankPara = (cell: DocCell | undefined): DocPara | undefined => {
      if (cell === undefined || cell.blocks.some((block) => block.kind === 'table')) return undefined
      if (!BLANK.test(cellText(cell, edits))) return undefined
      const para = cell.blocks.find((block): block is DocPara => block.kind === 'para')
      return para?.editable ? para : undefined
    }

    for (const cell of cells) {
      const text = cellText(cell, edits)
      if (BLANK.test(text) || text.length > MAX_NAME_LENGTH || text.includes('\u0000')) continue
      const names = cellNames(text)
      const entry = entries.find((one) => !used.has(one) && names.some((name) => one.names.includes(name)))
      if (entry === undefined) continue

      const right = at(cell.row, cell.col + cell.colSpan)
      const below = at(cell.row + cell.rowSpan, cell.col)
      const target =
        blankPara(right !== undefined && right.row === cell.row && right.rowSpan <= cell.rowSpan ? right : undefined) ??
        blankPara(
          below !== undefined && below.row === cell.row + cell.rowSpan && below.col === cell.col && below.colSpan === cell.colSpan
            ? below
            : undefined,
        )
      if (target === undefined) continue
      edits[target.key] = entry.value
      used.add(entry)
      filled.push({ label: entry.label, key: target.key })
    }
  }
  return { edits, filled }
}

/** 채운 결과를 사용자에게 알리는 말 */
export function fillDocNotice(filled: FillResult['filled']): { done: boolean; text: string } {
  if (filled.length === 0) {
    return {
      done: false,
      text: '표에서 이름이 내 정보 항목과 같고 옆이 비어 있는 칸을 찾지 못했습니다. 칸을 눌러 직접 적을 수 있습니다.',
    }
  }
  const labels = [...new Set(filled.map((one) => one.label))]
  return {
    done: true,
    text: `양식에 ${labels.join(', ')} 항목을 채웠습니다. 초록색으로 표시한 칸입니다. 내용을 확인하고 고친 뒤 내려받으세요.`,
  }
}
