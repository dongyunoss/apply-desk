import type { FormPart } from './docxForm.ts'
import type { DocBlock, DocCell, DocPara, DocTable } from './formDoc.ts'
import {
  attribute,
  childNamed,
  childrenNamed,
  closeTag,
  decodeXml,
  descendantsNamed,
  encodeXml,
  isElement,
  isSelfClosing,
  openTag,
  parseXml,
  rewriteElement,
  rewriteXml,
  sourceOf,
  type XmlDoc,
  type XmlElement,
} from './xml.ts'

/** hwpx의 Contents/header.xml에 적힌 모양 가운데 화면에 쓰는 것. 모두 id로 찾는다. */
export interface HwpxStyles {
  /** 글자 모양 id → 굵은 글씨인지 */
  bold: Map<string, boolean>
  /** 문단 모양 id → 정렬 */
  align: Map<string, DocPara['align']>
  /** 테두리/배경 id → 바탕색(#RRGGBB). 없으면 null */
  fill: Map<string, string | null>
}

export const NO_STYLES: HwpxStyles = { bold: new Map(), align: new Map(), fill: new Map() }

/** Contents/header.xml에서 굵기, 정렬, 칸 바탕색을 읽는다. */
export function readHwpxStyles(source: string): HwpxStyles {
  const doc = parseXml(source)
  const byId = <T>(name: string, read: (element: XmlElement) => T) =>
    new Map(descendantsNamed(doc.root, name).map((element) => [attribute(doc, element, 'id') ?? '', read(element)]))

  return {
    bold: byId('hh:charPr', (charPr) => childNamed(charPr, 'hh:bold') !== undefined),
    align: byId('hh:paraPr', (paraPr) => {
      const align = descendantsNamed(paraPr, 'hh:align')[0]
      const horizontal = align && attribute(doc, align, 'horizontal')
      return horizontal === 'CENTER' ? 'center' : horizontal === 'RIGHT' ? 'right' : 'left'
    }),
    fill: byId('hh:borderFill', (borderFill) => {
      const brush = descendantsNamed(borderFill, 'hc:winBrush')[0]
      const color = brush && attribute(doc, brush, 'faceColor')
      return color !== undefined && /^#[0-9a-fA-F]{6}$/.test(color) ? color : null
    }),
  }
}

/** hp:t 안에 글과 섞여 있어도 글로 바꿔 읽을 수 있는 것 */
const INLINE_TEXT: Record<string, string> = {
  'hp:lineBreak': '\n',
  'hp:tab': '\t',
  'hp:nbSpace': ' ',
  'hp:fwSpace': ' ',
  'hp:hyphen': '-',
}
/** 글 조각(hp:run) 안의 컨트롤 가운데 글의 자리와 상관없는 것. 단 설정, 머리말·꼬리말, 쪽 번호 */
const LOOSE_CONTROLS = new Set(['hp:colPr', 'hp:header', 'hp:footer', 'hp:pageNum', 'hp:pageNumCtrl', 'hp:pageHiding'])

const count = (text: string | undefined, least: number) => Math.max(least, Number(text) || 0)

/**
 * hwpx의 본문 XML(Contents/section0.xml 같은 것) 하나를 읽는다. part는 문단 key의 앞머리로 쓴다.
 *
 * 문단, 표, 글상자 안의 글을 읽는다. 머리말·꼬리말, 각주, 그림은 읽지 않는다(파일에는 그대로 남는다).
 */
export function readHwpxPart(source: string, part: number, styles: HwpxStyles): FormPart {
  const doc: XmlDoc = parseXml(source)
  const elements = new Map<string, XmlElement>()
  const paras: DocPara[] = []
  let made = 0

  const value = (element: XmlElement | undefined, name: string) =>
    element === undefined ? undefined : attribute(doc, element, name)

  /** hp:t 하나에 든 글. plain은 글로 바꿔 읽지 못한 것(형광펜 표시, 고친 흔적 같은 것)이 없다는 뜻이다. */
  const readText = (t: XmlElement) => {
    let plain = true
    const text = t.children
      .map((child) => {
        if (!isElement(child)) return child.kind === 'text' ? decodeXml(sourceOf(doc, child)) : ''
        if (child.name in INLINE_TEXT) return INLINE_TEXT[child.name]
        plain = false
        return ''
      })
      .join('')
    return { text, plain }
  }

  /** 개체(글상자, 묶음 개체) 안에서 글이 든 곳(hp:subList)을 찾는다. 표 안은 표를 읽을 때 본다. */
  const textBoxesIn = (element: XmlElement): XmlElement[] =>
    element.children.flatMap((child) => {
      if (!isElement(child) || child.name === 'hp:tbl') return []
      return child.name === 'hp:subList' ? [child] : textBoxesIn(child)
    })

  const readSubList = (subList: XmlElement): DocBlock[] => childrenNamed(subList, 'hp:p').flatMap(readPara)

  /** 문단 하나를 읽는다. 문단에 표나 글상자가 걸려 있으면 그 내용이 문단 뒤에 이어진다. */
  const readPara = (p: XmlElement): DocBlock[] => {
    const runs = childrenNamed(p, 'hp:run')
    const after: DocBlock[] = []
    let text = ''
    let plain = p.children.filter(isElement).every((child) => child.name === 'hp:run' || child.name === 'hp:linesegarray')
    let hasObject = false
    let shown: XmlElement | undefined

    const key = `${part}:${made++}`
    for (const run of runs) {
      for (const child of run.children.filter(isElement)) {
        if (child.name === 'hp:t') {
          const read = readText(child)
          text += read.text
          plain &&= read.plain
          if (read.text !== '') shown ??= run
        } else if (child.name === 'hp:tbl') {
          hasObject = true
          after.push(readTable(child))
        } else if (child.name === 'hp:ctrl') {
          plain &&= child.children.filter(isElement).every((control) => LOOSE_CONTROLS.has(control.name))
        } else if (child.name !== 'hp:secPr') {
          hasObject = true
          after.push(...textBoxesIn(child).flatMap(readSubList))
        }
      }
    }

    // 표나 그림만 걸어 둔 빈 문단은 따로 보여 주지 않는다.
    if (hasObject && text.trim() === '') return after
    const para: DocPara = {
      kind: 'para',
      key,
      text,
      editable: plain && !hasObject,
      bold: styles.bold.get(value(shown ?? runs[0], 'charPrIDRef') ?? '') ?? false,
      align: styles.align.get(value(p, 'paraPrIDRef') ?? '') ?? 'left',
    }
    elements.set(key, p)
    paras.push(para)
    return [para, ...after]
  }

  const readTable = (tbl: XmlElement): DocTable => {
    const cells: Array<DocCell & { width: number }> = []
    const taken = new Set<string>()
    childrenNamed(tbl, 'hp:tr').forEach((tr, rowIndex) => {
      childrenNamed(tr, 'hp:tc').forEach((tc, colIndex) => {
        const addr = childNamed(tc, 'hp:cellAddr')
        const span = childNamed(tc, 'hp:cellSpan')
        const row = count(value(addr, 'rowAddr') ?? String(rowIndex), 0)
        const col = count(value(addr, 'colAddr') ?? String(colIndex), 0)
        // 합친 칸에 가려진 자리의 칸이 파일에 남아 있으면 보여 주지 않는다.
        if (taken.has(`${row},${col}`)) return
        const rowSpan = count(value(span, 'rowSpan'), 1)
        const colSpan = count(value(span, 'colSpan'), 1)
        for (let r = row; r < row + rowSpan; r++) for (let c = col; c < col + colSpan; c++) taken.add(`${r},${c}`)

        const subList = childNamed(tc, 'hp:subList')
        cells.push({
          row,
          col,
          rowSpan,
          colSpan,
          fill: styles.fill.get(value(tc, 'borderFillIDRef') ?? '') ?? null,
          blocks: subList ? readSubList(subList) : [],
          width: count(value(childNamed(tc, 'hp:cellSz'), 'width'), 0),
        })
      })
    })

    const cols = Math.max(count(value(tbl, 'colCnt'), 0), ...cells.map((cell) => cell.col + cell.colSpan))
    const rowCount = Math.max(0, ...cells.map((cell) => cell.row + 1))
    const widths = Array.from({ length: cols }, (_, col) => cells.find((cell) => cell.col === col && cell.colSpan === 1)?.width ?? 0)
    return {
      kind: 'table',
      cols,
      widths: widths.every((width) => width > 0) ? widths : [],
      rows: Array.from({ length: rowCount }, (_, row) =>
        cells
          .filter((cell) => cell.row === row)
          .sort((a, b) => a.col - b.col)
          .map(({ width: _width, ...cell }) => cell),
      ),
    }
  }

  /** 글을 hp:t 안에 넣을 모양으로 바꾼다. */
  const textContent = (text: string) =>
    text
      .split('\n')
      .map((line) => line.split('\t').map(encodeXml).join('<hp:tab/>'))
      .join('<hp:lineBreak/>')

  /**
   * 문단의 글을 text로 바꾼 XML. 글이 있던 첫 hp:t에 넣고 나머지 hp:t는 비운다. 글자 모양은 그 글 조각의 것이 된다.
   * 줄 나눔을 적어 둔 것(hp:linesegarray)은 뺀다. 남겨 두면 한글이 옛 줄 자리에 새 글을 겹쳐 그린다.
   */
  const writePara = (p: XmlElement, text: string): string => {
    const runs = childrenNamed(p, 'hp:run')
    const texts = runs.flatMap((run) => childrenNamed(run, 'hp:t'))
    const carrier = texts.find((t) => readText(t).text !== '') ?? texts[0]
    const emptyRun = runs.find((run) => !run.children.some(isElement))
    const fresh = `<hp:t>${textContent(text)}</hp:t>`
    const shape = value(runs[runs.length - 1], 'charPrIDRef') ?? ''
    const newRun = `<hp:run charPrIDRef="${/^\d+$/.test(shape) ? shape : '0'}">${fresh}</hp:run>`

    if (isSelfClosing(p)) return openTag(doc, p) + newRun + closeTag(p)
    const lastRun = runs[runs.length - 1]
    let placed = false
    const written = rewriteElement(doc, p, (child) => {
      if (child.name === 'hp:linesegarray' && p.children.includes(child)) return ''
      if (carrier !== undefined) {
        if (child === carrier) return openTag(doc, carrier) + textContent(text) + closeTag(carrier)
        return texts.includes(child) ? '<hp:t/>' : undefined
      }
      if (emptyRun !== undefined) return child === emptyRun ? openTag(doc, emptyRun) + fresh + closeTag(emptyRun) : undefined
      // 글을 넣을 곳이 없으면 마지막 글 조각 뒤에 새 글 조각을 둔다.
      if (child === lastRun) {
        placed = true
        return sourceOf(doc, lastRun) + newRun
      }
      return undefined
    })
    if (carrier !== undefined || emptyRun !== undefined || placed) return written
    return openTag(doc, p) + newRun + written.slice(p.openEnd - p.start)
  }

  const blocks = childrenNamed(doc.root, 'hp:p').flatMap(readPara)

  return {
    blocks,
    write(edits) {
      const replaced = new Map<XmlElement, string>()
      for (const para of paras) {
        const text = edits[para.key]
        const element = elements.get(para.key)
        if (text === undefined || text === para.text || !para.editable || element === undefined) continue
        replaced.set(element, writePara(element, text))
      }
      return replaced.size === 0 ? undefined : rewriteXml(doc, replaced)
    },
  }
}
