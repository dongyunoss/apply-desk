import { paraText, type DocBlock, type DocCell, type DocEdits, type DocPara, type FillResult } from './formDoc.ts'

/**
 * 올린 양식 파일을 Claude에게 보여 주고, Claude가 고른 빈 칸에 내 정보를 넣기 위한 규칙.
 *
 * Claude에게 가는 것은 양식에 원래 적혀 있던 글(칸 이름, 안내 글)과 빈 칸의 자리뿐이다.
 * 사용자가 적었거나 채운 칸의 글, 내 정보의 내용이 든 글은 "(적혀 있음)"으로 바꿔 보낸다.
 * 내 정보의 내용을 칸에 넣는 일은 이 브라우저 안에서 한다.
 */

const BLANK = /^[\s 　]*$/
/** 글자도 숫자도 없이 표시만 있는 칸(". . .", "~", "/", "(   )" 같은 것). 적을 자리를 표시해 둔 것으로 보고 빈 칸처럼 채운다. */
const MARKS_ONLY = /^[\s 　.\-~/·:,()년월일]*$/
const fillable = (text: string) => BLANK.test(text) || MARKS_ONLY.test(text)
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

/**
 * 채워도 되는 빈 칸이면 채울 문단을 돌려준다. 표가 든 칸, 글이 있는 칸, 고칠 수 없는 칸은 아니다.
 * 적을 자리만 표시해 둔 칸(". . .")은 문단이 하나이고 사용자가 손대지 않았을 때만 빈 칸으로 본다.
 */
function blankPara(cell: DocCell, edits: DocEdits): DocPara | undefined {
  if (cell.blocks.some((block) => block.kind === 'table')) return undefined
  const paras = cell.blocks.filter((block): block is DocPara => block.kind === 'para')
  const first = paras[0]
  if (first === undefined || !first.editable) return undefined
  if (paras.every((para) => BLANK.test(paraText(para, edits)))) return first
  return paras.length === 1 && !Object.hasOwn(edits, first.key) && MARKS_ONLY.test(first.text) ? first : undefined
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
          const marks = blank.text.trim()
          return { ...place, blank: id, ...(marks === '' ? {} : { marks }) }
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

/** Claude가 고른 것 하나. 빈 칸의 id와 그 칸에 적을 글의 틀 */
export interface DocPick {
  blank: string
  /**
   * 칸에 적을 글의 틀. 내 정보 항목을 {항목 이름}이나 {항목 이름:모양}으로 적는다.
   * 예: "{성명}", "{생년월일:date_dots}", "{입학년월} ~ {졸업년월}"
   */
  text: string
}

/** 항목 밖에 Claude가 직접 적을 수 있는 글자 수. 구분 기호나 "(한글)" 같은 짧은 말만 적게 하려는 것이다. */
const MAX_LITERAL = 30

/** 내용을 양식이 바라는 모양으로 바꾼다. 바꿀 수 없으면 null */
export function shapeValue(value: string, shape: string): string | null {
  if (shape === 'whole') return value
  const digits = value.replace(/\D/g, '')
  if (shape === 'phone_digits') return digits.length >= 9 ? digits : null
  if (shape === 'phone_dashed') {
    const phone = /^(0\d{1,2})(\d{3,4})(\d{4})$/.exec(digits)
    return phone ? `${phone[1]}-${phone[2]}-${phone[3]}` : null
  }
  const date = /^((?:19|20)\d{2})\D{0,3}(\d{1,2})(?:\D{1,3}(\d{1,2}))?\D?$/.exec(value.trim()) ?? /^((?:19|20)\d{2})(\d{2})(\d{2})$/.exec(digits)
  if (!date) return null
  const [, year, m, d] = date
  const month = m.padStart(2, '0')
  const day = d === undefined ? null : d.padStart(2, '0')
  if (shape === 'year') return year
  if (shape === 'month') return month
  if (shape === 'year_month_dots') return `${year}.${month}`
  if (day === null) return null
  if (shape === 'day') return day
  if (shape === 'date_dots') return `${year}.${month}.${day}`
  if (shape === 'date_iso') return `${year}-${month}-${day}`
  if (shape === 'date_compact') return `${year}${month}${day}`
  if (shape === 'date_short') return `${year.slice(2)}${month}${day}`
  return null
}

/** 틀의 {항목}을 내용으로 바꾼다. 모르는 항목이 있거나, 항목이 하나도 없거나, 직접 적은 글이 길면 null */
function fillTemplate(template: string, values: Record<string, string>): { text: string; items: string[] } | null {
  const items: string[] = []
  let failed = false
  const text = template.replace(/\{([^{}]+)\}/g, (_all, inner: string) => {
    const cut = inner.lastIndexOf(':')
    const [name, shape] =
      Object.hasOwn(values, inner.trim()) || cut < 0 ? [inner.trim(), 'whole'] : [inner.slice(0, cut).trim(), inner.slice(cut + 1).trim()]
    const shaped = Object.hasOwn(values, name) ? shapeValue(values[name], shape) : null
    if (shaped === null) {
      failed = true
      return ''
    }
    items.push(name)
    return shaped
  })
  const literal = template.replace(/\{[^{}]+\}/g, '').replace(/\s/g, '')
  if (failed || items.length === 0 || literal.length > MAX_LITERAL || /[{}]/.test(literal)) return null
  return { text, items }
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
    if (para === undefined || done.has(pick.blank)) continue
    if (Object.hasOwn(edits, para.key) ? !BLANK.test(edits[para.key]) : !fillable(para.text)) continue
    const made = fillTemplate(pick.text, values)
    if (made === null) continue
    edits[para.key] = made.text
    done.add(pick.blank)
    for (const label of new Set(made.items)) filled.push({ label, key: para.key })
  }
  return { edits, filled }
}

/**
 * Claude가 고른 것 가운데 지금 채울 수 있는 칸을, 채울 문단의 key → 들어갈 항목 이름들로 돌려준다.
 * 채우기 전에 어느 칸이 채워질지 화면에 표시하는 데 쓴다.
 */
export function plannedCells(outline: DocOutline, picks: DocPick[], values: Record<string, string>, current: DocEdits): Record<string, string> {
  const planned: Record<string, string> = {}
  for (const pick of picks) {
    const para = outline.targets.get(pick.blank)
    if (para === undefined || Object.hasOwn(planned, para.key)) continue
    if (Object.hasOwn(current, para.key) ? !BLANK.test(current[para.key]) : !fillable(para.text)) continue
    const made = fillTemplate(pick.text, values)
    if (made !== null) planned[para.key] = [...new Set(made.items)].join(', ')
  }
  return planned
}
