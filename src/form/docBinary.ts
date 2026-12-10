import { zipFiles } from './zip.ts'
import { FormFileError } from './zipFile.ts'

/**
 * 옛 Word 파일(.doc, Word 97~2003)을 읽어 docx로 바꾼다.
 *
 * .doc는 docx와 달리 XML이 아니라 이진 파일이다(파일 안에 작은 파일 시스템이 있고, 그 안의 WordDocument와
 * 표 스트림에 글과 모양이 흩어져 있다). 여기서는 본문의 글, 문단, 표의 짜임(줄, 칸, 합친 칸, 칸 너비, 칸 바탕색),
 * 문단 정렬, 굵은 글씨와 글자 크기만 읽어 새 docx를 만든다. 그림, 머리글·바닥글, 글상자, 글꼴, 선의 굵기와 종류,
 * 쪽 나눔 같은 꾸밈은 옮기지 않는다. 그래서 바꾼 파일은 원래 파일과 생김새가 다를 수 있다.
 *
 * 모두 이 브라우저 안에서 하고, 파일을 어디로도 보내지 않는다.
 */

const NOT_WORD = '이 .doc 파일은 읽을 수 없습니다. Word 97~2003 문서가 아니거나 파일이 깨졌습니다. Word에서 .docx로 다시 저장한 뒤 올려 주세요.'
const LOCKED = '암호가 걸린 파일은 읽을 수 없습니다. 암호를 풀어 다시 저장한 뒤 올려 주세요.'

const fail = (): never => {
  throw new FormFileError(NOT_WORD)
}

// ---------- 파일 안의 작은 파일 시스템 (Compound File Binary) ----------

const END_OF_CHAIN = 0xfffffffe
const FREE = 0xffffffff
/** 사슬이 돌고 돌 때 멈추는 한도 */
const MAX_SECTORS = 1 << 20

/** 파일 맨 위에 있는 스트림들을 이름으로 꺼낸다. */
function readStreams(bytes: Uint8Array<ArrayBuffer>): Map<string, Uint8Array> {
  if (bytes.length < 512) fail()
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u16 = (at: number) => (at + 2 <= bytes.length ? view.getUint16(at, true) : fail())
  const u32 = (at: number) => (at + 4 <= bytes.length ? view.getUint32(at, true) : fail())

  const sectorSize = 1 << u16(0x1e)
  const miniSize = 1 << u16(0x20)
  if (sectorSize < 512 || sectorSize > 4096 || miniSize > sectorSize) fail()
  const miniCutoff = u32(0x38)
  const sectorAt = (sector: number) => (sector + 1) * sectorSize
  const perSector = sectorSize / 4

  // FAT가 든 구역의 목록(DIFAT). 109개까지는 머리에, 나머지는 따로 이어진 구역에 있다.
  const fatSectors: number[] = []
  for (let n = 0; n < 109; n++) {
    const sector = u32(0x4c + n * 4)
    if (sector < END_OF_CHAIN) fatSectors.push(sector)
  }
  let difat = u32(0x44)
  for (let guard = 0; difat < END_OF_CHAIN && guard < MAX_SECTORS; guard++) {
    const at = sectorAt(difat)
    for (let n = 0; n < perSector - 1; n++) {
      const sector = u32(at + n * 4)
      if (sector < END_OF_CHAIN) fatSectors.push(sector)
    }
    difat = u32(at + (perSector - 1) * 4)
  }
  const fat = new Uint32Array(fatSectors.length * perSector)
  fatSectors.forEach((sector, index) => {
    const at = sectorAt(sector)
    for (let n = 0; n < perSector; n++) fat[index * perSector + n] = u32(at + n * 4)
  })

  /** start에서 시작하는 구역들의 사슬 */
  const chain = (start: number, table: Uint32Array): number[] => {
    const sectors: number[] = []
    for (let sector = start; sector < END_OF_CHAIN && sector !== FREE; sector = table[sector]) {
      if (sector >= table.length || sectors.length > MAX_SECTORS) fail()
      sectors.push(sector)
    }
    return sectors
  }
  const joined = (sectors: number[], size: number, each: number, offsetOf: (sector: number) => number, from: Uint8Array) => {
    const out = new Uint8Array(sectors.length * each)
    sectors.forEach((sector, index) => {
      const at = offsetOf(sector)
      out.set(from.subarray(at, Math.min(at + each, from.length)), index * each)
    })
    return out.subarray(0, Math.min(size, out.length))
  }
  const big = (start: number, size: number) => joined(chain(start, fat), size, sectorSize, sectorAt, bytes)

  const directory = big(u32(0x30), Number.MAX_SAFE_INTEGER)
  const dir = new DataView(directory.buffer, directory.byteOffset, directory.byteLength)
  const count = Math.floor(directory.length / 128)
  if (count === 0) fail()
  const entry = (index: number) => {
    const at = index * 128
    const length = Math.max(0, Math.min(64, dir.getUint16(at + 0x40, true)) - 2)
    let name = ''
    for (let n = 0; n < length; n += 2) name += String.fromCharCode(dir.getUint16(at + n, true))
    return {
      name,
      type: directory[at + 0x42],
      left: dir.getUint32(at + 0x44, true),
      right: dir.getUint32(at + 0x48, true),
      child: dir.getUint32(at + 0x4c, true),
      start: dir.getUint32(at + 0x74, true),
      size: dir.getUint32(at + 0x78, true),
    }
  }

  const root = entry(0)
  const miniStream = big(root.start, root.size)
  const miniFatBytes = big(u32(0x3c), Number.MAX_SAFE_INTEGER)
  const miniFat = new Uint32Array(Math.floor(miniFatBytes.length / 4))
  const miniView = new DataView(miniFatBytes.buffer, miniFatBytes.byteOffset, miniFatBytes.byteLength)
  for (let n = 0; n < miniFat.length; n++) miniFat[n] = miniView.getUint32(n * 4, true)

  // 맨 위 폴더에 든 것만 본다. 문서 안에 끼워 넣은 다른 문서의 스트림과 헷갈리지 않게 한다.
  const streams = new Map<string, Uint8Array>()
  const seen = new Set<number>()
  const walk = (index: number) => {
    if (index >= count || seen.has(index) || seen.size > 10000) return
    seen.add(index)
    const one = entry(index)
    walk(one.left)
    if (one.type === 2) {
      streams.set(
        one.name,
        one.size < miniCutoff
          ? joined(chain(one.start, miniFat), one.size, miniSize, (sector) => sector * miniSize, miniStream)
          : big(one.start, one.size),
      )
    }
    walk(one.right)
  }
  walk(root.child)
  return streams
}

// ---------- Word 문서 읽기 ----------

/** 글 조각 하나의 글자 모양 */
interface Run {
  text: string
  bold: boolean
  /** 글자 크기(반 포인트). 문서에 따로 적혀 있지 않으면 0 */
  size: number
}

export interface WordPara {
  kind: 'para'
  runs: Run[]
  align: 'left' | 'center' | 'right' | 'both'
}

export interface WordCell {
  blocks: WordBlock[]
  /** 칸의 왼쪽과 오른쪽 가장자리(twip. 1/1440인치) */
  left: number
  right: number
  /** 세로로 합친 칸인지. restart는 합친 칸의 맨 위, continue는 그 아래 */
  vMerge: 'none' | 'restart' | 'continue'
  /** 바탕색(RRGGBB). 없으면 null */
  fill: string | null
  vAlign: 'top' | 'center' | 'bottom'
}

export interface WordRow {
  cells: WordCell[]
  /** 줄의 높이(twip). 정해져 있지 않으면 0 */
  height: number
}

export interface WordTable {
  kind: 'table'
  rows: WordRow[]
}

export type WordBlock = WordPara | WordTable

/** 문단 하나의 속성 */
interface ParaProps {
  inTable: boolean
  ttp: boolean
  innerCell: boolean
  innerTtp: boolean
  itap: number | null
  align: WordPara['align']
  row: RowProps | null
}

/** 표의 한 줄의 속성. 줄 끝 표시에 붙어 있다. */
interface RowProps {
  /** 칸들의 가장자리. 칸이 n개면 n+1개 */
  edges: number[]
  cells: Array<{ hMerge: number; vMerge: number; vAlign: number; fill: string | null }>
  height: number
}

interface Stretch {
  start: number
  end: number
  /** 속성이 든 곳 */
  from: Uint8Array
  at: number
  length: number
}

/** 속성 목록(grpprl)을 하나씩 읽는다. */
function eachSprm(bytes: Uint8Array, start: number, length: number, visit: (code: number, at: number, size: number) => void) {
  const end = Math.min(bytes.length, start + length)
  let at = start
  while (at + 2 <= end) {
    const code = bytes[at] | (bytes[at + 1] << 8)
    at += 2
    let size: number
    let operand = at
    switch (code >> 13) {
      case 0:
      case 1:
        size = 1
        break
      case 2:
      case 4:
      case 5:
        size = 2
        break
      case 3:
        size = 4
        break
      case 7:
        size = 3
        break
      default:
        if (code === 0xd608 || code === 0xd606) {
          // 칸의 정의. 길이가 두 바이트이고, 적힌 값은 실제보다 1 크다.
          if (at + 2 > end) return
          size = Math.max(0, (bytes[at] | (bytes[at + 1] << 8)) - 1)
          operand = at + 2
        } else {
          if (at + 1 > end) return
          size = bytes[at]
          operand = at + 1
          // 탭 자리를 바꾸는 속성은 길이가 255이면 따로 세야 한다. 드물어서 여기서 읽기를 멈춘다.
          if (code === 0xc615 && size === 255) return
        }
    }
    if (operand + size > end) return
    visit(code, operand, size)
    at = operand + size
  }
}

const hex = (byte: number) => byte.toString(16).padStart(2, '0').toUpperCase()

interface Parsed {
  blocks: WordBlock[]
}

function parseWord(streams: Map<string, Uint8Array>): Parsed {
  const doc = streams.get('WordDocument')
  if (doc === undefined || doc.length < 0x1aa) return fail()
  const view = new DataView(doc.buffer, doc.byteOffset, doc.byteLength)
  if (view.getUint16(0, true) !== 0xa5ec) fail()
  const flags = view.getUint16(0x0a, true)
  if ((flags & 0x0100) !== 0) throw new FormFileError(LOCKED)
  const table = streams.get((flags & 0x0200) !== 0 ? '1Table' : '0Table')
  if (table === undefined) return fail()
  const tableView = new DataView(table.buffer, table.byteOffset, table.byteLength)
  const data = streams.get('Data') ?? new Uint8Array(0)

  const ccpText = view.getInt32(0x4c, true)
  const fcClx = view.getUint32(0x1a2, true)
  const lcbClx = view.getUint32(0x1a6, true)
  const fcPapx = view.getUint32(0x102, true)
  const lcbPapx = view.getUint32(0x106, true)
  const fcChpx = view.getUint32(0xfa, true)
  const lcbChpx = view.getUint32(0xfe, true)
  if (ccpText <= 0 || fcClx + lcbClx > table.length || lcbClx === 0) fail()

  // ----- 글 조각 표: 글이 파일의 어디에 어떤 모양(한 바이트, 두 바이트)으로 있는지 -----
  let at = fcClx
  while (at < fcClx + lcbClx && table[at] === 1) at += 3 + tableView.getUint16(at + 1, true)
  if (table[at] !== 2) fail()
  const lcb = tableView.getUint32(at + 1, true)
  const plc = at + 5
  const pieceCount = Math.floor((lcb - 4) / 12)
  if (pieceCount <= 0 || plc + lcb > table.length) fail()
  const pieces: Array<{ cpStart: number; cpEnd: number; fc: number; wide: boolean }> = []
  for (let n = 0; n < pieceCount; n++) {
    const cpStart = tableView.getUint32(plc + n * 4, true)
    const cpEnd = tableView.getUint32(plc + (n + 1) * 4, true)
    const raw = tableView.getUint32(plc + (pieceCount + 1) * 4 + n * 8 + 2, true)
    const compressed = (raw & 0x40000000) !== 0
    pieces.push({ cpStart, cpEnd, fc: compressed ? (raw & 0x3fffffff) >> 1 : raw, wide: !compressed })
  }

  // 본문의 글자와, 글자마다 파일에서의 자리
  const length = Math.min(ccpText, pieces[pieces.length - 1].cpEnd)
  const codes = new Uint16Array(length)
  const places = new Uint32Array(length)
  const narrow = new TextDecoder('windows-1252')
  for (const piece of pieces) {
    const end = Math.min(piece.cpEnd, length)
    for (let cp = piece.cpStart; cp < end; cp++) {
      const fc = piece.fc + (cp - piece.cpStart) * (piece.wide ? 2 : 1)
      if (fc + (piece.wide ? 2 : 1) > doc.length) fail()
      places[cp] = fc
      const byte = doc[fc]
      codes[cp] = piece.wide ? view.getUint16(fc, true) : byte < 0x80 ? byte : narrow.decode(doc.subarray(fc, fc + 1)).charCodeAt(0)
    }
  }

  // ----- 문단 속성과 글자 속성이 적힌 쪽들 -----
  const stretches = (fc: number, size: number, paragraph: boolean): Stretch[] => {
    const found: Stretch[] = []
    const pages = Math.floor((size - 4) / 8)
    if (size < 12 || fc + size > table.length) return found
    for (let n = 0; n < pages; n++) {
      const page = tableView.getUint32(fc + (pages + 1) * 4 + n * 4, true) * 512
      if (page + 512 > doc.length) continue
      const runs = doc[page + 511]
      for (let run = 0; run < runs; run++) {
        const start = view.getUint32(page + run * 4, true)
        const end = view.getUint32(page + (run + 1) * 4, true)
        const offset = doc[page + (runs + 1) * 4 + run * (paragraph ? 13 : 1)] * 2
        if (offset === 0) {
          found.push({ start, end, from: doc, at: 0, length: 0 })
          continue
        }
        let where = page + offset
        let bytes: number
        if (paragraph) {
          // 길이는 두 바이트 단위로 적혀 있다. 0이면 다음 바이트가 길이다.
          bytes = doc[where] * 2 - 1
          where += 1
          if (bytes < 0) {
            bytes = doc[where] * 2
            where += 1
          }
          // 맨 앞 두 바이트는 스타일 번호다.
          where += 2
          bytes -= 2
        } else {
          bytes = doc[where]
          where += 1
        }
        found.push({ start, end, from: doc, at: where, length: Math.max(0, Math.min(bytes, page + 512 - where)) })
      }
    }
    return found.sort((a, b) => a.start - b.start)
  }
  const papx = stretches(fcPapx, lcbPapx, true)
  const chpx = stretches(fcChpx, lcbChpx, false)
  const find = (list: Stretch[], fc: number): Stretch | undefined => {
    let low = 0
    let high = list.length - 1
    while (low <= high) {
      const middle = (low + high) >> 1
      const one = list[middle]
      if (fc < one.start) high = middle - 1
      else if (fc >= one.end) low = middle + 1
      else return one
    }
    return undefined
  }

  /** Data 스트림에 따로 적어 둔 속성 목록 */
  const inData = (offset: number): { from: Uint8Array; at: number; length: number } | null => {
    if (offset + 2 > data.length) return null
    const size = data[offset] | (data[offset + 1] << 8)
    return { from: data, at: offset + 2, length: Math.min(size, data.length - offset - 2) }
  }

  const paraProps = (fc: number): ParaProps => {
    const props: ParaProps = { inTable: false, ttp: false, innerCell: false, innerTtp: false, itap: null, align: 'left', row: null }
    const read = (from: Uint8Array, start: number, size: number, depth: number) => {
      const fromView = new DataView(from.buffer, from.byteOffset, from.byteLength)
      const row = (): RowProps => (props.row ??= { edges: [], cells: [], height: 0 })
      eachSprm(from, start, size, (code, operand, bytes) => {
        switch (code) {
          case 0x2416:
            props.inTable = from[operand] !== 0
            break
          case 0x2417:
            props.ttp = from[operand] !== 0
            break
          case 0x244b:
            props.innerCell = from[operand] !== 0
            break
          case 0x244c:
            props.innerTtp = from[operand] !== 0
            break
          case 0x6649:
            props.itap = fromView.getInt32(operand, true)
            break
          case 0x2403:
          case 0x2461:
            props.align = (['left', 'center', 'right', 'both'] as const)[from[operand]] ?? 'left'
            break
          case 0x6645:
          case 0x6646:
          case 0x646b: {
            // 속성이 길어 Data 스트림에 따로 적어 둔 것
            const more = depth < 3 ? inData(fromView.getUint32(operand, true)) : null
            if (more !== null) read(more.from, more.at, more.length, depth + 1)
            break
          }
          case 0xd608: {
            const count = from[operand]
            if (count === 0 || bytes < 1 + (count + 1) * 2) break
            const edges: number[] = []
            for (let n = 0; n <= count; n++) edges.push(fromView.getInt16(operand + 1 + n * 2, true))
            const cells: RowProps['cells'] = []
            const first = operand + 1 + (count + 1) * 2
            for (let n = 0; n < count; n++) {
              const where = first + n * 20
              const grf = where + 2 <= operand + bytes ? fromView.getUint16(where, true) : 0
              cells.push({ hMerge: grf & 3, vMerge: (grf >> 5) & 3, vAlign: (grf >> 7) & 3, fill: null })
            }
            const current = row()
            current.edges = edges
            current.cells = cells
            break
          }
          case 0x5624: {
            // 가로로 합친 칸들
            const cells = row().cells
            for (let n = from[operand]; n < from[operand + 1] && n < cells.length; n++) cells[n].hMerge = n === from[operand] ? 2 : 1
            break
          }
          case 0xd62b: {
            const cell = row().cells[from[operand]]
            if (cell !== undefined && bytes >= 2) cell.vMerge = from[operand + 1] & 3
            break
          }
          case 0x9407:
            row().height = Math.abs(fromView.getInt16(operand, true))
            break
          case 0xd612:
          case 0xd616:
          case 0xd60c: {
            // 칸의 바탕색. 한 칸에 10바이트이고, 22칸씩 나눠 적는다.
            const cells = row().cells
            const base = code === 0xd612 ? 0 : code === 0xd616 ? 22 : 44
            for (let n = 0; n * 10 + 10 <= bytes && base + n < cells.length; n++) {
              const where = operand + n * 10
              const pattern = fromView.getUint16(where + 8, true)
              // 무늬가 없으면 바탕색을, 꽉 채운 무늬면 무늬 색을 쓴다. 넷째 바이트가 0xFF이면 "자동"이다.
              const color = pattern === 1 ? where : pattern === 0 ? where + 4 : -1
              if (color >= 0 && from[color + 3] !== 0xff) {
                const fill = hex(from[color]) + hex(from[color + 1]) + hex(from[color + 2])
                if (fill !== 'FFFFFF') cells[base + n].fill = fill
              }
            }
            break
          }
        }
      })
    }
    const stretch = find(papx, fc)
    if (stretch !== undefined && stretch.length > 0) read(stretch.from, stretch.at, stretch.length, 0)
    return props
  }

  const charProps = (stretch: Stretch | undefined): { bold: boolean; size: number } => {
    const props = { bold: false, size: 0 }
    if (stretch === undefined || stretch.length === 0) return props
    eachSprm(stretch.from, stretch.at, stretch.length, (code, operand) => {
      if (code === 0x0835) props.bold = stretch.from[operand] === 1 || stretch.from[operand] === 0x81
      if (code === 0x4a43) props.size = stretch.from[operand] | (stretch.from[operand + 1] << 8)
    })
    return props
  }

  // ----- 글을 문단으로 나누고, 표의 깊이에 따라 쌓는다 -----
  interface Level {
    blocks: WordBlock[]
    cells: WordBlock[][]
    rows: Array<{ cells: WordBlock[][]; props: RowProps | null }>
  }
  const levels: Level[] = [{ blocks: [], cells: [], rows: [] }]
  const level = (depth: number): Level => (levels[depth] ??= { blocks: [], cells: [], rows: [] })

  /** 모아 둔 줄들로 표를 만든다. */
  const tableOf = (rows: Level['rows']): WordTable => ({
    kind: 'table',
    rows: rows.map(({ cells, props }) => {
      const out: WordCell[] = []
      cells.forEach((blocks, index) => {
        const made = props?.cells[index]
        const left = props?.edges[index] ?? index * 1500
        const right = props?.edges[index + 1] ?? left + 1500
        // 왼쪽 칸에 합쳐진 칸은 따로 두지 않고 왼쪽 칸을 넓힌다.
        const before = out[out.length - 1]
        if (made?.hMerge === 1 && before !== undefined) {
          before.right = Math.max(before.right, right)
          before.blocks.push(...blocks.filter((block) => block.kind === 'table' || block.runs.length > 0))
          return
        }
        out.push({
          blocks,
          left,
          right: Math.max(right, left + 1),
          vMerge: made?.vMerge === 3 ? 'restart' : made?.vMerge === 1 ? 'continue' : 'none',
          fill: made?.fill ?? null,
          vAlign: made?.vAlign === 1 ? 'center' : made?.vAlign === 2 ? 'bottom' : 'top',
        })
      })
      return { cells: out, height: props?.height ?? 0 }
    }),
  })

  /** depth보다 깊은 곳에 모아 둔 표를 마무리해 바로 위에 넣는다. */
  const close = (depth: number) => {
    for (let deep = levels.length - 1; deep > depth; deep--) {
      const one = levels[deep]
      if (one === undefined) continue
      // 줄 끝 표시 없이 끝난 칸과 글도 버리지 않는다.
      if (one.blocks.length > 0) one.cells.push(one.blocks)
      if (one.cells.length > 0) one.rows.push({ cells: one.cells, props: null })
      if (one.rows.length > 0) level(deep - 1).blocks.push(tableOf(one.rows))
      levels[deep] = { blocks: [], cells: [], rows: [] }
    }
  }

  /** 필드 안에서 지금 어디를 읽고 있는지. 지시문(instruction)은 버리고 결과만 남긴다. */
  const fields: Array<'instruction' | 'result'> = []
  let chpxNow: Stretch | undefined
  let formatNow = { bold: false, size: 0 }
  let start = 0
  for (let cp = 0; cp < length; cp++) {
    const code = codes[cp]
    if (code !== 13 && code !== 7 && code !== 12 && cp !== length - 1) continue
    const ends = code === 13 || code === 7 || code === 12
    const stop = ends ? cp : cp + 1

    const runs: Run[] = []
    for (let n = start; n < stop; n++) {
      const char = codes[n]
      if (char === 0x13) {
        fields.push('instruction')
        continue
      }
      if (char === 0x14) {
        if (fields.length > 0) fields[fields.length - 1] = 'result'
        continue
      }
      if (char === 0x15) {
        fields.pop()
        continue
      }
      if (fields.includes('instruction')) continue
      const text = char === 0x0b ? '\n' : char === 0x1e ? '-' : char === 9 ? '\t' : char < 32 ? '' : String.fromCharCode(char)
      if (text === '') continue
      const fc = places[n]
      if (chpxNow === undefined || fc < chpxNow.start || fc >= chpxNow.end) {
        chpxNow = find(chpx, fc)
        formatNow = charProps(chpxNow)
      }
      const last = runs[runs.length - 1]
      if (last !== undefined && last.bold === formatNow.bold && last.size === formatNow.size) last.text += text
      else runs.push({ text, ...formatNow })
    }

    const props = paraProps(places[Math.min(cp, length - 1)])
    const depth = props.inTable || code === 7 ? Math.max(1, props.itap ?? 1) : 0
    close(depth)
    const here = level(depth)
    const rowEnd = depth === 1 ? props.ttp && code === 7 : depth > 1 && props.innerTtp
    if (rowEnd) {
      here.rows.push({ cells: here.cells, props: props.row })
      here.cells = []
      here.blocks = []
    } else {
      // 쪽 나눔 표시만 있는 빈 문단은 넣지 않는다.
      if (!(code === 12 && runs.length === 0)) here.blocks.push({ kind: 'para', runs, align: props.align })
      const cellEnd = depth === 1 ? code === 7 : depth > 1 && props.innerCell
      if (cellEnd) {
        here.cells.push(here.blocks)
        here.blocks = []
      }
    }
    start = cp + 1
  }
  close(0)
  return { blocks: levels[0].blocks }
}

/** 옛 Word 파일의 본문을 문단과 표로 읽는다. 읽지 못하면 FormFileError를 던진다. */
export function readDocBinary(bytes: Uint8Array<ArrayBuffer>): WordBlock[] {
  try {
    return parseWord(readStreams(bytes)).blocks
  } catch (error) {
    if (error instanceof FormFileError) throw error
    // 자리를 벗어나 읽은 것(RangeError)은 깨진 파일로 본다.
    throw new FormFileError(NOT_WORD)
  }
}

// ---------- docx 만들기 ----------

const xml = (text: string) =>
  text
    .replace(/[^\t\n\u0020-\uD7FF\uE000-\uFFFD]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

const runXml = (run: Run) => {
  const look = (run.bold ? '<w:b/><w:bCs/>' : '') + (run.size > 0 ? `<w:sz w:val="${run.size}"/><w:szCs w:val="${run.size}"/>` : '')
  const content = run.text
    .split('\n')
    .map((line) =>
      line
        .split('\t')
        .map((piece) => (piece === '' ? '' : `<w:t xml:space="preserve">${xml(piece)}</w:t>`))
        .join('<w:tab/>'),
    )
    .join('<w:br/>')
  return `<w:r>${look === '' ? '' : `<w:rPr>${look}</w:rPr>`}${content}</w:r>`
}

const paraXml = (para: WordPara) =>
  `<w:p>${para.align === 'left' ? '' : `<w:pPr><w:jc w:val="${para.align}"/></w:pPr>`}${para.runs.map(runXml).join('')}</w:p>`

/** 가장자리 값이 이만큼 안쪽으로 다르면 같은 세로줄로 본다(twip). */
const SNAP = 30

function tableXml(table: WordTable): string {
  // 모든 줄의 칸 가장자리를 모아 표 전체의 세로줄을 만든다.
  const lines: number[] = []
  for (const edge of table.rows.flatMap((row) => row.cells.flatMap((cell) => [cell.left, cell.right])).sort((a, b) => a - b)) {
    if (lines.length === 0 || edge - lines[lines.length - 1] > SNAP) lines.push(edge)
  }
  if (lines.length < 2) return ''
  const lineOf = (edge: number) => {
    let best = 0
    for (let n = 1; n < lines.length; n++) if (Math.abs(lines[n] - edge) < Math.abs(lines[best] - edge)) best = n
    return best
  }
  const grid = lines.slice(1).map((line, index) => `<w:gridCol w:w="${line - lines[index]}"/>`).join('')
  const border = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`

  const rows = table.rows
    .map((row) => {
      if (row.cells.length === 0) return ''
      let at = lineOf(row.cells[0].left)
      const before = at
      const cells = row.cells
        .map((cell) => {
          const end = Math.max(at + 1, lineOf(cell.right))
          const span = end - at
          const width = lines[Math.min(end, lines.length - 1)] - lines[at]
          at = end
          const props =
            `<w:tcW w:w="${Math.max(1, width)}" w:type="dxa"/>` +
            (span > 1 ? `<w:gridSpan w:val="${span}"/>` : '') +
            (cell.vMerge === 'restart' ? '<w:vMerge w:val="restart"/>' : cell.vMerge === 'continue' ? '<w:vMerge/>' : '') +
            (cell.fill === null ? '' : `<w:shd w:val="clear" w:color="auto" w:fill="${cell.fill}"/>`) +
            (cell.vAlign === 'top' ? '' : `<w:vAlign w:val="${cell.vAlign}"/>`)
          const blocks = cell.blocks.map(blockXml).join('')
          // 칸은 문단으로 끝나야 한다.
          const closing = cell.blocks.length === 0 || cell.blocks[cell.blocks.length - 1].kind === 'table' ? '<w:p/>' : ''
          return `<w:tc><w:tcPr>${props}</w:tcPr>${blocks}${closing}</w:tc>`
        })
        .join('')
      const after = Math.max(0, lines.length - 1 - at)
      const props =
        (before > 0 ? `<w:gridBefore w:val="${before}"/>` : '') +
        (after > 0 ? `<w:gridAfter w:val="${after}"/>` : '') +
        (row.height > 0 ? `<w:trHeight w:val="${row.height}" w:hRule="atLeast"/>` : '')
      return `<w:tr>${props === '' ? '' : `<w:trPr>${props}</w:trPr>`}${cells}</w:tr>`
    })
    .join('')

  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${lines[lines.length - 1] - lines[0]}" w:type="dxa"/><w:tblInd w:w="${lines[0]}" w:type="dxa"/>` +
    `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders>` +
    `<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rows}</w:tbl>`
  )
}

const blockXml = (block: WordBlock): string => (block.kind === 'para' ? paraXml(block) : tableXml(block))

const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

/** A4 종이의 너비와 높이(twip) */
const PAGE = { width: 11906, height: 16838 }

const widest = (blocks: WordBlock[]): number =>
  Math.max(
    0,
    ...blocks.flatMap((block) =>
      block.kind === 'table' ? block.rows.flatMap((row) => row.cells.map((cell) => cell.right - Math.min(0, row.cells[0].left))) : [],
    ),
  )

/** 읽은 문단과 표로 docx 파일을 만든다. */
export function buildDocx(blocks: WordBlock[]): Uint8Array<ArrayBuffer> {
  // 가장 넓은 표가 종이 안에 들어오도록 옆 여백을 정한다.
  const margin = Math.round(Math.max(567, Math.min(1440, (PAGE.width - widest(blocks)) / 2)))
  const document =
    `${HEAD}<w:document xmlns:w="${WORD_NS}"><w:body>${blocks.map(blockXml).join('')}${blocks.length === 0 || blocks[blocks.length - 1].kind === 'table' ? '<w:p/>' : ''}` +
    `<w:sectPr><w:pgSz w:w="${PAGE.width}" w:h="${PAGE.height}"/>` +
    `<w:pgMar w:top="1134" w:right="${margin}" w:bottom="1134" w:left="${margin}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`
  const styles =
    `${HEAD}<w:styles xmlns:w="${WORD_NS}"><w:docDefaults><w:rPrDefault><w:rPr>` +
    '<w:rFonts w:ascii="맑은 고딕" w:hAnsi="맑은 고딕" w:eastAsia="맑은 고딕" w:cs="맑은 고딕"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="en-US" w:eastAsia="ko-KR"/>' +
    '</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="a"><w:name w:val="Normal"/></w:style></w:styles>'
  return zipFiles(
    [
      {
        name: '[Content_Types].xml',
        text:
          `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
          '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
      },
      {
        name: '_rels/.rels',
        text:
          `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      },
      { name: 'word/document.xml', text: document },
      { name: 'word/styles.xml', text: styles },
      {
        name: 'word/_rels/document.xml.rels',
        text:
          `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
      },
    ],
    // 같은 파일을 바꾸면 늘 같은 결과가 나오게 날짜를 정해 둔다.
    new Date(Date.UTC(2020, 0, 1)),
  )
}

/** 옛 Word 파일(.doc)을 docx로 바꾼다. 읽지 못하면 FormFileError를 던진다. */
export function docToDocx(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  return buildDocx(readDocBinary(bytes))
}
