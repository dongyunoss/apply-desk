/**
 * 양식 파일(docx, hwpx) 안의 XML을 읽고, 고친 곳만 바꿔 다시 적는 데 쓰는 작은 XML 읽개.
 *
 * 브라우저의 DOMParser로 읽고 다시 적으면 고치지 않은 곳의 글자까지 조금씩 달라진다.
 * 여기서는 요소가 원문의 어디서 어디까지인지만 적어 두고, 고친 요소의 자리만 새 글로 갈아 끼운다.
 * 그래서 고치지 않은 곳은 원문과 한 글자도 다르지 않다.
 */

/** 요소 하나. 숫자는 모두 원문에서의 자리다. */
export interface XmlElement {
  /** 접두어까지 붙은 이름. 예: w:p */
  name: string
  /** 여는 태그의 "<" 자리 */
  start: number
  /** 여는 태그의 ">" 바로 다음 자리 */
  openEnd: number
  /** 닫는 태그의 "<" 자리. 스스로 닫는 요소(<a/>)면 openEnd와 같다. */
  closeStart: number
  /** 닫는 태그의 ">" 바로 다음 자리 */
  end: number
  children: XmlNode[]
}

/** 요소가 아닌 것. 글(text)과, 주석이나 선언처럼 그대로 두는 것(other)이 있다. */
export interface XmlChunk {
  name: null
  kind: 'text' | 'other'
  start: number
  end: number
}

export type XmlNode = XmlElement | XmlChunk

export interface XmlDoc {
  source: string
  root: XmlElement
}

/** XML을 읽지 못했을 때 */
export class XmlError extends Error {}

export const isElement = (node: XmlNode): node is XmlElement => node.name !== null

/** 여는 태그가 끝나는 ">"의 자리를 찾는다. 따옴표 안의 ">"는 건너뛴다. */
function tagEnd(source: string, from: number): number {
  let quote = ''
  for (let at = from; at < source.length; at++) {
    const char = source[at]
    if (quote !== '') {
      if (char === quote) quote = ''
    } else if (char === '"' || char === "'") quote = char
    else if (char === '>') return at
  }
  throw new XmlError('태그가 끝나지 않았습니다')
}

const closing = (source: string, from: number, mark: string) => {
  const at = source.indexOf(mark, from)
  if (at === -1) throw new XmlError('끝나지 않은 부분이 있습니다')
  return at + mark.length
}

/** XML 글을 읽어 요소의 자리를 적은 나무로 만든다. */
export function parseXml(source: string): XmlDoc {
  const top: XmlNode[] = []
  const open: XmlElement[] = []
  const add = (node: XmlNode) => (open.length > 0 ? open[open.length - 1].children : top).push(node)
  let at = 0

  while (at < source.length) {
    const next = source.indexOf('<', at)
    if (next === -1) {
      add({ name: null, kind: 'text', start: at, end: source.length })
      break
    }
    if (next > at) add({ name: null, kind: 'text', start: at, end: next })

    if (source.startsWith('<?', next)) {
      at = closing(source, next, '?>')
      add({ name: null, kind: 'other', start: next, end: at })
    } else if (source.startsWith('<!--', next)) {
      at = closing(source, next, '-->')
      add({ name: null, kind: 'other', start: next, end: at })
    } else if (source.startsWith('<![CDATA[', next)) {
      at = closing(source, next, ']]>')
      add({ name: null, kind: 'other', start: next, end: at })
    } else if (source.startsWith('<!', next)) {
      at = tagEnd(source, next) + 1
      add({ name: null, kind: 'other', start: next, end: at })
    } else if (source.startsWith('</', next)) {
      const end = tagEnd(source, next) + 1
      const name = source.slice(next + 2, end - 1).trim()
      const element = open.pop()
      if (element === undefined || element.name !== name) throw new XmlError(`짝이 맞지 않는 태그가 있습니다 (${name})`)
      element.closeStart = next
      element.end = end
      at = end
    } else {
      const end = tagEnd(source, next) + 1
      const selfClosing = source[end - 2] === '/'
      const name = /^[^\s/>]+/.exec(source.slice(next + 1, end))?.[0] ?? ''
      if (name === '') throw new XmlError('이름이 없는 태그가 있습니다')
      const element: XmlElement = { name, start: next, openEnd: end, closeStart: end, end, children: [] }
      add(element)
      if (!selfClosing) open.push(element)
      at = end
    }
  }

  if (open.length > 0) throw new XmlError(`닫히지 않은 태그가 있습니다 (${open[open.length - 1].name})`)
  const roots = top.filter(isElement)
  if (roots.length !== 1) throw new XmlError('맨 위 요소가 하나가 아닙니다')
  return { source, root: roots[0] }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

/** XML에 적힌 글(&amp; 같은 것)을 보통 글로 바꾼다. */
export function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (whole, name: string) => {
    if (name.startsWith('#x')) return String.fromCodePoint(Number.parseInt(name.slice(2), 16))
    if (name.startsWith('#')) return String.fromCodePoint(Number.parseInt(name.slice(1), 10))
    return ENTITIES[name] ?? whole
  })
}

/** XML에 적을 수 있는 글자인지. 탭과 줄바꿈을 뺀 제어 글자, 짝이 없는 대리 글자는 적을 수 없다. */
const writable = (code: number) =>
  code === 0x9 || code === 0xa || code === 0xd || (code >= 0x20 && code <= 0xd7ff) || (code >= 0xe000 && code <= 0xfffd) || code >= 0x10000

/** 보통 글을 XML에 적을 수 있게 바꾼다. XML에 적을 수 없는 글자는 뺀다. */
export function encodeXml(text: string): string {
  return Array.from(text)
    .filter((char) => writable(char.codePointAt(0) ?? 0))
    .join('')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/** 여는 태그에 적힌 속성 하나의 값. 없으면 undefined. */
export function attribute(doc: XmlDoc, element: XmlElement, name: string): string | undefined {
  const tag = doc.source.slice(element.start, element.openEnd)
  for (const match of tag.matchAll(/\s([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    if (match[1] === name) return decodeXml(match[2] ?? match[3] ?? '')
  }
  return undefined
}

/** 바로 아래의 요소 가운데 이름이 name인 것들 */
export function childrenNamed(element: XmlElement, name: string): XmlElement[] {
  return element.children.filter((child): child is XmlElement => child.name === name)
}

/** 바로 아래의 요소 가운데 이름이 name인 첫 번째 것 */
export function childNamed(element: XmlElement, name: string): XmlElement | undefined {
  return element.children.find((child): child is XmlElement => child.name === name)
}

/** 요소의 원문 그대로 */
export function sourceOf(doc: XmlDoc, node: XmlNode): string {
  return doc.source.slice(node.start, node.end)
}

/** 스스로 닫는 요소(<a/>)인지 */
export const isSelfClosing = (element: XmlElement) => element.end === element.openEnd

/** 요소의 여는 태그. 스스로 닫는 요소(<a/>)면 안에 내용을 넣을 수 있게 <a>로 바꿔 돌려준다. */
export function openTag(doc: XmlDoc, element: XmlElement): string {
  const tag = doc.source.slice(element.start, element.openEnd)
  return isSelfClosing(element) ? `${tag.slice(0, -2).trimEnd()}>` : tag
}

/** 요소의 닫는 태그 */
export const closeTag = (element: XmlElement) => `</${element.name}>`

/** 요소 아래의 모든 요소(자식, 자식의 자식…) 가운데 이름이 name인 것들. 문서에 적힌 순서대로다. */
export function descendantsNamed(element: XmlElement, name: string): XmlElement[] {
  return element.children.flatMap((child) =>
    isElement(child) ? [...(child.name === name ? [child] : []), ...descendantsNamed(child, name)] : [],
  )
}

/** 요소 바로 아래에 적힌 글(자식 요소 안의 글은 빼고)을 보통 글로 돌려준다. */
export function ownText(doc: XmlDoc, element: XmlElement): string {
  return element.children
    .filter((child) => child.name === null && child.kind === 'text')
    .map((child) => decodeXml(doc.source.slice(child.start, child.end)))
    .join('')
}

/**
 * 문서 전체를 다시 적는다. replaced에 든 요소는 그 자리에 새 글을 끼우고, 나머지는 원문 그대로 둔다.
 * 다른 요소 안에 든 요소를 같이 바꾸면 바깥 것만 쓰인다.
 */
export function rewriteXml(doc: XmlDoc, replaced: Map<XmlElement, string>): string {
  const spots = [...replaced.entries()].sort(([a], [b]) => a.start - b.start)
  let out = ''
  let at = 0
  for (const [element, text] of spots) {
    if (element.start < at) continue
    out += doc.source.slice(at, element.start) + text
    at = element.end
  }
  return out + doc.source.slice(at)
}

/**
 * 요소 하나를 다시 적는다. change가 글을 돌려준 자식(자손)은 그 글로 바꾸고, undefined를 돌려준 것은 그대로 둔다.
 * 요소 자신은 change에 넘기지 않는다.
 */
export function rewriteElement(
  doc: XmlDoc,
  element: XmlElement,
  change: (child: XmlElement) => string | undefined,
): string {
  const walk = (node: XmlNode): string => {
    if (!isElement(node)) return doc.source.slice(node.start, node.end)
    const changed = change(node)
    if (changed !== undefined) return changed
    return inner(node)
  }
  const inner = (node: XmlElement): string =>
    doc.source.slice(node.start, node.openEnd) +
    node.children.map(walk).join('') +
    doc.source.slice(node.closeStart, node.end)
  return inner(element)
}
