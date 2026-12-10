import type { DocBlock, DocCell, DocEdits, DocPara, DocTable } from './formDoc.ts'
import {
  attribute,
  childNamed,
  childrenNamed,
  closeTag,
  encodeXml,
  isElement,
  isSelfClosing,
  openTag,
  ownText,
  parseXml,
  rewriteElement,
  rewriteXml,
  sourceOf,
  type XmlElement,
} from './xml.ts'

/** 양식 파일 안의 XML 파일 하나를 읽은 것 */
export interface FormPart {
  blocks: DocBlock[]
  /** 고친 내용을 넣은 XML을 돌려준다. 이 파일에 고친 문단이 없으면 undefined */
  write(edits: DocEdits): string | undefined
}

/** 문단 바로 아래에 있어도 글을 바꾸는 데 걸리지 않는 것 */
const PLAIN_IN_PARA = new Set(['w:pPr', 'w:r', 'w:bookmarkStart', 'w:bookmarkEnd', 'w:proofErr', 'w:permStart', 'w:permEnd'])
/** 글 조각(run) 안에 있어도 글을 바꾸는 데 걸리지 않는 것. 그림, 필드, 각주 표시 같은 것이 있으면 고치지 않는다. */
const PLAIN_IN_RUN = new Set([
  'w:rPr',
  'w:t',
  'w:tab',
  'w:br',
  'w:cr',
  'w:noBreakHyphen',
  'w:softHyphen',
  'w:lastRenderedPageBreak',
])
/** 글 조각을 감싸는 것. 글을 읽을 때는 안까지 본다. */
const RUN_WRAPPERS = new Set(['w:hyperlink', 'w:smartTag', 'w:ins', 'w:fldSimple', 'w:sdtContent', 'w:customXml', 'w:sdt', 'w:dir', 'w:bdo'])
/** 문단 끝 표시의 글자 모양에만 쓸 수 있는 것. 글 조각으로 옮기면 안 된다. */
const MARK_ONLY = new Set(['w:ins', 'w:del', 'w:moveFrom', 'w:moveTo', 'w:rPrChange'])

const isOff = (value: string | undefined) => value === '0' || value === 'false' || value === 'off'

/**
 * docx의 본문 XML(word/document.xml)을 읽는다. part는 문단 key의 앞머리로 쓴다.
 *
 * 문단과 표만 읽는다. 머리말·꼬리말, 글상자, 그림은 읽지 않는다(파일에는 그대로 남는다).
 */
export function readDocxPart(source: string, part: number): FormPart {
  const doc = parseXml(source)
  const elements = new Map<string, XmlElement>()
  const paras: DocPara[] = []
  let count = 0

  const value = (element: XmlElement | undefined, name = 'w:val') =>
    element === undefined ? undefined : attribute(doc, element, name)

  /** 문단 안의 글 조각을 차례로 돌려준다. 하이퍼링크처럼 글 조각을 감싼 것 안도 본다. */
  const runsIn = (element: XmlElement): XmlElement[] =>
    element.children.flatMap((child) => {
      if (!isElement(child)) return []
      if (child.name === 'w:r') return [child]
      return RUN_WRAPPERS.has(child.name) ? runsIn(child) : []
    })

  const isPageBreak = (br: XmlElement) => {
    const type = value(br, 'w:type')
    return type !== undefined && type !== 'textWrapping'
  }

  const runText = (run: XmlElement) =>
    run.children
      .filter(isElement)
      .map((child) => {
        if (child.name === 'w:t') return ownText(doc, child)
        if (child.name === 'w:tab') return '\t'
        if (child.name === 'w:cr') return '\n'
        if (child.name === 'w:br') return isPageBreak(child) ? '' : '\n'
        return child.name === 'w:noBreakHyphen' ? '-' : ''
      })
      .join('')

  const readPara = (p: XmlElement, locked: boolean): DocPara => {
    const runs = runsIn(p)
    const plain =
      p.children.filter(isElement).every((child) => PLAIN_IN_PARA.has(child.name)) &&
      childrenNamed(p, 'w:r').every((run) =>
        run.children.filter(isElement).every((child) => PLAIN_IN_RUN.has(child.name) && !(child.name === 'w:br' && isPageBreak(child))),
      )
    const pPr = childNamed(p, 'w:pPr')
    const shown = runs.find((run) => childNamed(run, 'w:t') !== undefined)
    const rPr = shown ? childNamed(shown, 'w:rPr') : pPr && childNamed(pPr, 'w:rPr')
    const b = rPr && childNamed(rPr, 'w:b')
    const jc = value(pPr && childNamed(pPr, 'w:jc'))

    const para: DocPara = {
      kind: 'para',
      key: `${part}:${count++}`,
      text: runs.map(runText).join(''),
      editable: plain && !locked,
      bold: b !== undefined && !isOff(value(b)),
      align: jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : 'left',
    }
    elements.set(para.key, p)
    paras.push(para)
    return para
  }

  /**
   * 본문이나 표의 칸 안에 든 문단과 표를 읽는다.
   * locked는 내용 컨트롤(w:sdt) 안이라는 뜻이다. 그 안의 글은 안내글인지 입력한 글인지 따로 적혀 있어, 글만 바꾸면 어긋난다.
   */
  const readBlocks = (container: XmlElement, locked: boolean): DocBlock[] =>
    container.children.flatMap((child): DocBlock[] => {
      if (!isElement(child)) return []
      if (child.name === 'w:p') return [readPara(child, locked)]
      if (child.name === 'w:tbl') return [readTable(child, locked)]
      if (child.name === 'w:sdt') {
        const content = childNamed(child, 'w:sdtContent')
        return content ? readBlocks(content, true) : []
      }
      return child.name === 'w:customXml' ? readBlocks(child, locked) : []
    })

  /** 표의 줄이나 줄의 칸을 돌려준다. 내용 컨트롤로 감싼 것도 찾는다. */
  const inside = (container: XmlElement, name: string, locked: boolean): Array<{ element: XmlElement; locked: boolean }> =>
    container.children.flatMap((child) => {
      if (!isElement(child)) return []
      if (child.name === name) return [{ element: child, locked }]
      if (child.name === 'w:sdt') {
        const content = childNamed(child, 'w:sdtContent')
        return content ? inside(content, name, true) : []
      }
      return child.name === 'w:customXml' ? inside(child, name, locked) : []
    })

  const readTable = (tbl: XmlElement, tableLocked: boolean): DocTable => {
    const grid = childNamed(tbl, 'w:tblGrid')
    const widths = grid ? childrenNamed(grid, 'w:gridCol').map((col) => Number(value(col, 'w:w')) || 0) : []
    const rows: DocCell[][] = []
    /** 세로로 합치는 중인 칸. 열 번호 → 맨 위 칸 */
    const merging = new Map<number, DocCell>()
    let cols = widths.length

    inside(tbl, 'w:tr', tableLocked).forEach((tr, row) => {
      const trPr = childNamed(tr.element, 'w:trPr')
      let col = Number(value(trPr && childNamed(trPr, 'w:gridBefore'))) || 0
      const cells: DocCell[] = []
      const continued = new Set<number>()

      for (const tc of inside(tr.element, 'w:tc', tr.locked)) {
        const tcPr = childNamed(tc.element, 'w:tcPr')
        const colSpan = Math.max(1, Number(value(tcPr && childNamed(tcPr, 'w:gridSpan'))) || 1)
        const vMerge = tcPr && childNamed(tcPr, 'w:vMerge')
        const above = merging.get(col)
        if (vMerge !== undefined && value(vMerge) !== 'restart' && above !== undefined) {
          // 위 칸에 합쳐진 칸. 따로 보여 주지 않고 위 칸을 한 줄 늘린다.
          above.rowSpan = row - above.row + 1
          continued.add(col)
        } else {
          const fill = value(tcPr && childNamed(tcPr, 'w:shd'), 'w:fill')
          const cell: DocCell = {
            row,
            col,
            rowSpan: 1,
            colSpan,
            fill: fill !== undefined && /^[0-9a-fA-F]{6}$/.test(fill) ? `#${fill}` : null,
            blocks: readBlocks(tc.element, tc.locked),
          }
          cells.push(cell)
          if (vMerge !== undefined) {
            merging.set(col, cell)
            continued.add(col)
          }
        }
        col += colSpan
      }
      for (const key of [...merging.keys()]) if (!continued.has(key)) merging.delete(key)
      cols = Math.max(cols, col)
      rows.push(cells)
    })

    return { kind: 'table', cols, widths: widths.length === cols ? widths : [], rows }
  }

  /** 글을 글 조각 안에 넣을 모양으로 바꾼다. 줄바꿈은 w:br, 탭은 w:tab이 된다. */
  const runContent = (text: string) =>
    text
      .split('\n')
      .map((line) =>
        line
          .split('\t')
          .map((piece) => (piece === '' ? '' : `<w:t xml:space="preserve">${encodeXml(piece)}</w:t>`))
          .join('<w:tab/>'),
      )
      .join('<w:br/>')

  /** 문단의 글을 text로 바꾼 XML. 글자 모양은 원래 글이 있던 첫 글 조각의 것을 쓴다. */
  const writePara = (p: XmlElement, text: string): string => {
    const runs = childrenNamed(p, 'w:r')
    const carrier =
      runs.find((run) => runText(run).trim() !== '') ??
      runs.find((run) => run.children.some((child) => isElement(child) && child.name !== 'w:rPr')) ??
      runs[0]

    if (carrier === undefined) {
      // 빈 문단. 문단 끝 표시의 글자 모양을 물려받은 글 조각을 새로 넣는다.
      const pPr = childNamed(p, 'w:pPr')
      const markProps = pPr && childNamed(pPr, 'w:rPr')
      const kept = (markProps?.children ?? [])
        .filter((child) => isElement(child) && !MARK_ONLY.has(child.name))
        .map((child) => sourceOf(doc, child))
        .join('')
      const run = `<w:r>${kept === '' ? '' : `<w:rPr>${kept}</w:rPr>`}${runContent(text)}</w:r>`
      if (isSelfClosing(p)) return openTag(doc, p) + run + closeTag(p)
      return doc.source.slice(p.start, p.closeStart) + run + doc.source.slice(p.closeStart, p.end)
    }

    const rPr = childNamed(carrier, 'w:rPr')
    return rewriteElement(doc, p, (child) => {
      if (child === carrier) return openTag(doc, carrier) + (rPr ? sourceOf(doc, rPr) : '') + runContent(text) + closeTag(carrier)
      return runs.includes(child) ? '' : undefined
    })
  }

  const blocks = readBlocks(childNamed(doc.root, 'w:body') ?? doc.root, false)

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
