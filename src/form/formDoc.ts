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

/** 자동입력으로 채운 것. 채운 문단의 key와, 화면에 알릴 때 쓰는 이름 */
export interface FillResult {
  /** 채운 뒤의 고친 내용. 앞서 고친 것도 그대로 들어 있다. */
  edits: DocEdits
  filled: Array<{ label: string; key: string }>
}
