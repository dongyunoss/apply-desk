import { paraText, type DocBlock, type DocCell, type DocEdits, type DocPara, type FillResult } from './formDoc.ts'

/**
 * 올린 양식 파일을 Claude에게 보여 주고, Claude가 고른 빈 칸에 내 정보를 넣기 위한 규칙.
 *
 * Claude에게 가는 것은 양식에 원래 적혀 있던 글(칸 이름, 안내 글)과 빈 칸의 자리뿐이다.
 * 사용자가 적었거나 채운 칸의 글, 내 정보의 내용이 든 글은 "(적혀 있음)"으로 바꿔 보낸다.
 * 내 정보의 내용을 칸에 넣는 일은 이 브라우저 안에서 한다.
 */

const BLANK = /^[\s 　]*$/
const HIDDEN = '(적혀 있음)'
/** 한 칸이나 한 문단에서 Claude에게 보여 주는 글자 수 */
const MAX_TEXT = 80
/** Claude에게 보여 주는 빈 칸의 수 */
const MAX_TARGETS = 400
/** Claude에게 보여 주는 양식 글의 길이 */
const MAX_OUTLINE = 60_000

export interface DocOutline {
  /** Claude에게 보여 줄 양식의 모양(JSON 글) */
  text: string
  /** 빈 칸의 id → 채울 문단 */
  targets: Map<string, DocPara>
}

/** 양식이 너무 크거나 채울 빈 칸이 없어서 Claude에게 보여 줄 수 없을 때. message는 사용자에게 보여 주는 문장이다. */
export class OutlineError extends Error {}

/** 채워도 되는 빈 칸이면 채울 문단을 돌려준다. 표가 든 칸, 글이 있는 칸, 고칠 수 없는 칸은 아니다. */
function blankPara(cell: DocCell, edits: DocEdits): DocPara | undefined {
  if (cell.blocks.some((block) => block.kind === 'table')) return undefined
  const paras = cell.blocks.filter((block): block is DocPara => block.kind === 'para')
  if (!paras.every((para) => BLANK.test(paraText(para, edits)))) return undefined
  return paras[0]?.editable ? paras[0] : undefined
}

/**
 * 양식을 Claude에게 보여 줄 모양으로 바꾼다. 표는 칸마다 자리(r, c)와 합친 크기(rs, cs), 글(text)이나 빈 칸의 id를 적는다.
 * secrets는 내 정보의 내용이다. 그 글이 든 칸은 내용을 가린다.
 */
export function outlineDoc(blocks: DocBlock[], edits: DocEdits, secrets: string[]): DocOutline {
  const targets = new Map<string, DocPara>()
  const hide = secrets.map((secret) => secret.trim()).filter((secret) => secret.length >= 2)

  const shown = (para: DocPara): string => {
    if (Object.hasOwn(edits, para.key)) return HIDDEN
    const text = para.text.trim()
    if (hide.some((secret) => text.includes(secret))) return HIDDEN
    return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text
  }

  const walk = (list: DocBlock[]): unknown[] =>
    list.flatMap((block): unknown[] => {
      if (block.kind === 'para') {
        const text = shown(block)
        return text === '' ? [] : [{ p: text }]
      }
      const cells = block.rows.flat().map((cell) => {
        const place = {
          r: cell.row,
          c: cell.col,
          ...(cell.rowSpan > 1 ? { rs: cell.rowSpan } : {}),
          ...(cell.colSpan > 1 ? { cs: cell.colSpan } : {}),
        }
        const blank = blankPara(cell, edits)
        if (blank !== undefined && targets.size < MAX_TARGETS) {
          const id = `b${targets.size + 1}`
          targets.set(id, blank)
          return { ...place, blank: id }
        }
        if (cell.blocks.some((one) => one.kind === 'table')) return { ...place, inside: walk(cell.blocks) }
        const text = cell.blocks
          .filter((one): one is DocPara => one.kind === 'para')
          .map(shown)
          .filter((one) => one !== '')
          .join(' / ')
        return { ...place, text }
      })
      return [{ table: cells }]
    })

  const text = JSON.stringify(walk(blocks))
  if (targets.size === 0) throw new OutlineError('양식의 표에 채울 빈 칸이 없습니다. 칸을 눌러 직접 적을 수 있습니다.')
  if (text.length > MAX_OUTLINE) {
    throw new OutlineError('양식이 너무 커서 AI에게 보여 줄 수 없습니다. 자동입력으로 이름이 같은 칸만 채워 보세요.')
  }
  return { text, targets }
}

/** Claude가 고른 것 하나. 빈 칸의 id와 내 정보 항목의 이름 */
export interface DocPick {
  blank: string
  item: string
}

/**
 * Claude가 고른 빈 칸에 내 정보를 넣는다. 모르는 칸, 모르는 항목, 그 사이에 글이 생긴 칸, 이미 고른 칸은 건너뛴다.
 * values는 항목 이름별 내용이다.
 */
export function applyPicks(outline: DocOutline, picks: DocPick[], values: Record<string, string>, current: DocEdits): FillResult {
  const edits: DocEdits = { ...current }
  const filled: FillResult['filled'] = []
  const done = new Set<string>()
  for (const pick of picks) {
    const para = outline.targets.get(pick.blank)
    if (para === undefined || done.has(pick.blank) || !Object.hasOwn(values, pick.item)) continue
    if (!BLANK.test(paraText(para, edits))) continue
    edits[para.key] = values[pick.item]
    done.add(pick.blank)
    filled.push({ label: pick.item, key: para.key })
  }
  return { edits, filled }
}
