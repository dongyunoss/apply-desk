import { type DocBlock, type DocEdits, type DocPara, type FillResult } from './formDoc.ts'

/**
 * 올린 양식 파일 전체를 Claude에게 보여 주고, Claude가 고른 자리에 내 정보를 넣기 위한 규칙.
 *
 * Claude에게는 문서의 모든 문단과 표의 모든 칸을 차례대로, 글을 줄이지 않고 보여 준다.
 * 다만 사용자가 적었거나 채운 글, 내 정보의 내용이 든 글은 "(적혀 있음)"으로 바꿔 보낸다.
 * 고칠 수 있는 문단에는 모두 id가 있어서, 빈 칸뿐 아니라 "성명 :      "이나 "(평점)   /   (만점)"처럼
 * 글 사이에 적을 자리가 있는 문단도 Claude가 고를 수 있다.
 * 내 정보의 내용을 넣는 일은 이 브라우저 안에서 한다.
 */

const BLANK = /^[\s 　]*$/
/** 글자도 숫자도 없이 표시만 있는 칸(". . .", "~", "/", "(   )" 같은 것). 적을 자리를 표시해 둔 것으로 보고 빈 칸처럼 채운다. */
const MARKS_ONLY = /^[\s 　.\-~/·:,()_년월일]*$/
const fillable = (text: string) => BLANK.test(text) || MARKS_ONLY.test(text)
const HIDDEN = '(적혀 있음)'
/** Claude가 고를 수 있는 문단의 수 */
const MAX_TARGETS = 3000
/** Claude에게 보여 주는 양식 글의 길이 */
const MAX_OUTLINE = 300_000

export interface DocOutline {
  /** Claude에게 보여 줄 양식 전체(JSON 글) */
  text: string
  /** 문단의 id → 채울 수 있는 문단 */
  targets: Map<string, DocPara>
}

/** 양식이 너무 크거나 채울 자리가 없어서 Claude에게 보여 줄 수 없을 때. message는 사용자에게 보여 주는 문장이다. */
export class OutlineError extends Error {}

/**
 * 양식 전체를 Claude에게 보여 줄 모양으로 바꾼다.
 * 문단은 { id, text }, 표는 { table: 칸들 }이고 칸마다 자리(r, c)와 합친 크기(rs, cs)가 있다.
 * 칸에 문단이 하나면 칸에 바로 id와 text를 적고, 여럿이면 paras에 적는다. 표 안의 표는 inside에 있다.
 * id가 없는 문단은 고칠 수 없는 문단이다. secrets는 내 정보의 내용이다. 그 글이 든 문단은 내용을 가린다.
 * open이면 가리지 않고 지금 적혀 있는 글을 그대로 보여 준다(내 정보의 내용까지 Claude에게 보여 주기로 했을 때).
 */
export function outlineDoc(blocks: DocBlock[], edits: DocEdits, secrets: string[], open = false): DocOutline {
  const targets = new Map<string, DocPara>()
  const hide = secrets.map((secret) => secret.trim()).filter((secret) => secret.length >= 2)

  const show = (para: DocPara): { id?: string; text: string } => {
    // 내용까지 보여 주는 방식(open)에서는 지금 적혀 있는 글을 그대로 보여 준다. Claude가 이미 적힌 곳을 알아야 한다.
    if (open) {
      const now = (edits[para.key] ?? para.text).trim()
      if (!para.editable || targets.size >= MAX_TARGETS) return { text: now }
      const id = `p${targets.size + 1}`
      targets.set(id, para)
      return { id, text: now }
    }
    // 사용자가 손댄 문단은 글을 보내지 않는다. 비워 둔 것이면 빈 칸으로 보여 준다.
    const edited = Object.hasOwn(edits, para.key)
    if (edited && !BLANK.test(edits[para.key])) return { text: HIDDEN }
    if (!edited && hide.some((secret) => para.text.includes(secret))) return { text: HIDDEN }
    const text = edited ? '' : para.text.trim()
    if (!para.editable || targets.size >= MAX_TARGETS) return { text }
    const id = `p${targets.size + 1}`
    targets.set(id, para)
    return { id, text }
  }

  const walk = (list: DocBlock[]): unknown[] =>
    list.flatMap((block): unknown[] => {
      if (block.kind === 'para') return [show(block)]
      const cells = block.rows.flat().map((cell) => {
        const place = {
          r: cell.row,
          c: cell.col,
          ...(cell.rowSpan > 1 ? { rs: cell.rowSpan } : {}),
          ...(cell.colSpan > 1 ? { cs: cell.colSpan } : {}),
        }
        if (cell.blocks.some((one) => one.kind === 'table')) return { ...place, inside: walk(cell.blocks) }
        const paras = cell.blocks.filter((one): one is DocPara => one.kind === 'para').map(show)
        return paras.length === 1 ? { ...place, ...paras[0] } : { ...place, paras }
      })
      return [{ table: cells }]
    })

  const text = JSON.stringify(walk(blocks))
  if (targets.size === 0) throw new OutlineError('양식에 고칠 수 있는 칸이 없습니다.')
  if (text.length > MAX_OUTLINE) {
    throw new OutlineError('양식이 너무 커서 AI에게 보여 줄 수 없습니다. 자동입력으로 이름이 같은 칸만 채워 보세요.')
  }
  return { text, targets }
}

/** Claude가 고른 것 하나. 문단의 id와 그 문단에 적을 글의 틀 */
export interface DocPick {
  blank: string
  /**
   * 칸에 적을 글의 틀. 내 정보 항목을 {항목 이름}이나 {항목 이름:모양}으로 적는다.
   * 예: "{성명}", "{생년월일:date_dots}", "{입학년월} ~ {졸업년월}"
   */
  text: string
}

/** 빈 칸에서 항목 밖에 Claude가 직접 적을 수 있는 글자 수. 구분 기호나 "(한글)" 같은 짧은 말만 적게 하려는 것이다. */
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
function fillTemplate(template: string, values: Record<string, string>, maxLiteral: number): { text: string; items: string[] } | null {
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
  if (failed || items.length === 0 || literal.length > maxLiteral || /[{}]/.test(literal)) return null
  return { text, items }
}

/** 글 사이의 띄어쓰기와 적을 자리를 표시한 밑줄을 뺀 글. 틀이 양식에 있던 글을 그대로 두었는지 견줄 때 쓴다. */
const bare = (text: string) => text.normalize('NFKC').replace(/[\s 　_]/g, '')

/**
 * 고른 것 하나를 지금 넣을 수 있으면 넣을 글과 항목 이름을 돌려준다.
 * - 사용자가 적은 문단은 건드리지 않는다.
 * - 빈 칸이나 적을 자리만 표시해 둔 칸은 틀대로 넣는다.
 * - 글이 있는 문단("성명 :      ", "(평점)   /   (만점)")은 틀에서 항목을 뺀 글이 원래 글과 같을 때만 넣는다.
 *   Claude가 양식의 글을 고치거나 지어 적지 못하고, 글 사이에 항목을 끼워 넣기만 하게 하려는 것이다.
 */
function resolve(
  outline: DocOutline,
  pick: DocPick,
  values: Record<string, string>,
  current: DocEdits,
): { para: DocPara; text: string; items: string[] } | null {
  const para = outline.targets.get(pick.blank)
  if (para === undefined) return null
  if (Object.hasOwn(current, para.key) && !BLANK.test(current[para.key])) return null
  const original = Object.hasOwn(current, para.key) ? '' : para.text
  if (fillable(original)) {
    const made = fillTemplate(pick.text, values, MAX_LITERAL)
    return made === null ? null : { para, ...made }
  }
  if (bare(pick.text.replace(/\{[^{}]+\}/g, '')) !== bare(original)) return null
  const made = fillTemplate(pick.text, values, Infinity)
  return made === null ? null : { para, ...made }
}

/**
 * Claude가 고른 자리에 내 정보를 넣는다. 모르는 문단, 모르는 항목, 그 사이에 글이 생긴 문단, 이미 고른 문단은 건너뛴다.
 * values는 항목 이름별 내용이다.
 */
export function applyPicks(outline: DocOutline, picks: DocPick[], values: Record<string, string>, current: DocEdits): FillResult {
  const edits: DocEdits = { ...current }
  const filled: FillResult['filled'] = []
  const done = new Set<string>()
  for (const pick of picks) {
    if (done.has(pick.blank)) continue
    const made = resolve(outline, pick, values, edits)
    if (made === null) continue
    edits[made.para.key] = made.text
    done.add(pick.blank)
    for (const label of new Set(made.items)) filled.push({ label, key: made.para.key })
  }
  return { edits, filled }
}

/**
 * Claude가 고른 것 가운데 지금 채울 수 있는 자리를, 채울 문단의 key → 들어갈 항목 이름들로 돌려준다.
 * 채우기 전에 어느 칸이 채워질지 화면에 표시하는 데 쓴다.
 */
export function plannedCells(outline: DocOutline, picks: DocPick[], values: Record<string, string>, current: DocEdits): Record<string, string> {
  const planned: Record<string, string> = {}
  for (const pick of picks) {
    const made = resolve(outline, pick, values, current)
    if (made !== null && !Object.hasOwn(planned, made.para.key)) planned[made.para.key] = [...new Set(made.items)].join(', ')
  }
  return planned
}

/** 참고 자료로 쓸 문서 하나를 글로 바꾼다. 표는 줄마다 칸을 " | "로 이어 적는다. 고친 내용이 들어간 글이다. */
export function docText(blocks: DocBlock[], edits: DocEdits): string {
  const lines = (list: DocBlock[]): string[] =>
    list.flatMap((block) => {
      if (block.kind === 'para') {
        const text = (edits[block.key] ?? block.text).trim()
        return text === '' ? [] : [text]
      }
      return block.rows.map((row) =>
        row
          .map((cell) => lines(cell.blocks).join(' / '))
          .join(' | '),
      )
    })
  return lines(blocks).join('\n')
}

/**
 * Claude가 직접 쓴 글을 문단에 넣는다(내용까지 보여 주는 방식). pick.text가 그 문단에 들어갈 글 전체다.
 * 모르는 문단, 고칠 수 없는 문단, 사용자가 이미 적은 문단, 원래 글과 같은 글은 건너뛴다.
 */
export function applyTexts(outline: DocOutline, picks: DocPick[], current: DocEdits): FillResult {
  const edits: DocEdits = { ...current }
  const filled: FillResult['filled'] = []
  for (const pick of picks) {
    const para = outline.targets.get(pick.blank)
    if (para === undefined || !para.editable) continue
    if (Object.hasOwn(edits, para.key) && !BLANK.test(edits[para.key])) continue
    const text = pick.text.replace(/\r\n?/g, '\n').trimEnd()
    if (BLANK.test(text) || text === para.text) continue
    edits[para.key] = text
    filled.push({ label: AI_LABEL, key: para.key })
  }
  return { edits, filled }
}

/** Claude가 직접 쓴 글로 채운 칸에 붙이는 이름 */
export const AI_LABEL = 'AI 작성'

/** Claude가 직접 쓴 글 가운데 지금 넣을 수 있는 것을, 문단의 key → 들어갈 글(앞부분)로 돌려준다. */
export function plannedTexts(outline: DocOutline, picks: DocPick[], current: DocEdits): Record<string, string> {
  const made = applyTexts(outline, picks, current)
  return Object.fromEntries(
    made.filled.map(({ key }) => {
      const text = made.edits[key].replace(/\s+/g, ' ')
      return [key, text.length > 60 ? `${text.slice(0, 60)}…` : text]
    }),
  )
}
