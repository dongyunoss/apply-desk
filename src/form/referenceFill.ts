import { sameNames } from '../profile/labels.ts'
import { allTables, BLANK, cellNames, cellText, MAX_NAME_LENGTH, type DocBlock, type DocCell, type DocEdits } from './formDoc.ts'
import type { AutofillEntry } from './profileEntries.ts'

/**
 * 전에 올려 둔 입사지원서를 참고해 새 양식을 채운다.
 *
 * 전에 쓴 지원서의 표에서 "항목 이름 칸 → 그 옆(또는 바로 아래)에 적힌 내용"을 뽑아 두고,
 * 새 양식에서 이름이 같은 칸의 빈 자리에 그 내용을 넣는다. 모두 이 브라우저 안에서 하고, 밖으로 보내는 것은 없다.
 */

/** 전에 쓴 지원서에서 뽑은 것 하나 */
export interface ReferencePair {
  /** 표에 적혀 있던 항목 이름 */
  label: string
  /** 비교용 이름들 */
  names: string[]
  value: string
}

/** 참고할 파일 하나. 읽어 둔 모양과, 그 파일에 고쳐 적은 내용 */
export interface ReferenceSource {
  name: string
  blocks: DocBlock[]
  edits: DocEdits
}

/** 참고 파일에서 나온, 양식에 채울 내용 하나 */
export interface ReferenceEntry extends AutofillEntry {
  /** 이 내용이 적혀 있던 파일의 이름 */
  source: string
}

const namesOf = (text: string) => [...new Set(cellNames(text).flatMap((name) => [name, ...sameNames(name)]))]

/** 이름으로 볼 만한 칸인지. 비어 있거나, 길거나, 표가 든 칸은 이름이 아니다. */
const isName = (text: string) => !BLANK.test(text) && text.length <= MAX_NAME_LENGTH && !text.includes('\u0000')

/**
 * 채워진 지원서의 표에서 "항목 이름 → 적힌 내용"을 뽑는다.
 *
 * 틀린 내용을 뽑느니 뽑지 않는다.
 * - 이름 칸의 오른쪽 칸(같은 줄에서 시작하고 이름 칸보다 높지 않은 칸)에 적힌 글을 내용으로 본다.
 *   오른쪽에 그런 칸이 없을 때만, 너비가 꼭 같은 바로 아래 칸을 본다.
 * - 이름 칸과 바탕색이 같은 오른쪽 칸은 내용이 아니라 나란히 놓인 다른 이름으로 본다.
 * - 오른쪽 칸도 이름처럼 짧고 바로 아래 칸이 비어 있으면, 채우지 않은 표의 머리줄("기간 | 학교명 | 전공")로 보고 뽑지 않는다.
 * - 한 번 내용으로 쓴 칸은 이름으로 다시 보지 않는다("성명 | 김가상 | 생년월일 | …"에서 김가상을 이름으로 보지 않는다).
 * - 같은 이름이 서로 다른 내용으로 여러 번 나오면(학력의 기간, 경력의 기간) 어느 것인지 알 수 없으므로 모두 버린다.
 */
export function referencePairs(blocks: DocBlock[], edits: DocEdits): ReferencePair[] {
  const pairs: ReferencePair[] = []
  for (const table of allTables(blocks)) {
    const cells = table.rows.flat()
    const at = (row: number, col: number) =>
      cells.find(
        (cell) => row >= cell.row && row < cell.row + cell.rowSpan && col >= cell.col && col < cell.col + cell.colSpan,
      )
    const values = new Set<DocCell>()
    for (const cell of cells) {
      if (values.has(cell)) continue
      const text = cellText(cell, edits)
      if (!isName(text)) continue
      const names = namesOf(text)
      if (names.length === 0) continue

      const right = at(cell.row, cell.col + cell.colSpan)
      const below = at(cell.row + cell.rowSpan, cell.col)
      const beside =
        right !== undefined && right.row === cell.row && right.rowSpan <= cell.rowSpan && !(cell.fill !== null && right.fill === cell.fill)
          ? right
          : undefined
      const under =
        below !== undefined && below.row === cell.row + cell.rowSpan && below.col === cell.col && below.colSpan === cell.colSpan
          ? below
          : undefined
      const target = beside ?? under
      if (target === undefined) continue
      const value = cellText(target, edits)
      // 오른쪽도 이름 같고 바로 아래가 비어 있으면, 아직 채우지 않은 표의 머리줄이다.
      if (target === beside && isName(value) && under !== undefined && BLANK.test(cellText(under, edits))) continue
      if (BLANK.test(value) || value.includes('\u0000')) continue
      values.add(target)
      pairs.push({ label: text.replace(/\s+/g, ' ').trim(), names, value: value.trim() })
    }
  }
  // 같은 이름에 내용이 여럿이면 버린다. 내용이 같으면 하나만 둔다.
  return pairs.filter((pair, index) => {
    const same = pairs.filter((other) => other.names.some((name) => pair.names.includes(name)))
    return same.every((other) => other.value === pair.value) && pairs.indexOf(same[0]) === index
  })
}

/**
 * 참고 파일들에서 뽑은 내용 가운데 이 양식에 채워 볼 것을 고른다.
 * 앞에 놓인 파일이 먼저다. 같은 이름이 뒤의 파일에 또 있으면 앞의 것만 쓴다.
 *
 * @param target 채울 양식. 여기에 이름으로 적혀 있는 말은 내용으로 넣지 않는다(빈 양식을 참고 파일로 골랐을 때 이름이 내용으로 들어가지 않게).
 * @param taken 내 정보가 이미 맡은 이름들. 내 정보가 먼저이므로 이 이름의 항목은 뺀다.
 */
export function referenceEntries(sources: ReferenceSource[], target: DocBlock[], taken: string[]): ReferenceEntry[] {
  const targetNames = new Set(
    allTables(target).flatMap((table) =>
      table.rows.flat().flatMap((cell) => {
        const text = cellText(cell, {})
        return isName(text) ? namesOf(text) : []
      }),
    ),
  )
  const seen = new Set(taken)
  const entries: ReferenceEntry[] = []
  for (const source of sources) {
    for (const pair of referencePairs(source.blocks, source.edits)) {
      if (pair.names.some((name) => seen.has(name))) continue
      if (isName(pair.value) && namesOf(pair.value).some((name) => targetNames.has(name))) continue
      pair.names.forEach((name) => seen.add(name))
      entries.push({ ...pair, source: source.name })
    }
  }
  return entries
}

/** 참고 파일에서 가져와 채운 것을 알리는 말. 채운 것이 없으면 빈 글 */
export function referenceNotice(filled: Array<{ label: string }>, entries: ReferenceEntry[]): string {
  const bySource = new Map<string, string[]>()
  for (const one of filled) {
    const source = entries.find((entry) => entry.label === one.label)?.source
    if (source === undefined) continue
    bySource.set(source, [...(bySource.get(source) ?? []), one.label])
  }
  if (bySource.size === 0) return ''
  const parts = [...bySource].map(([source, labels]) => `${source}에서 ${[...new Set(labels)].join(', ')}`)
  return ` 전에 올린 지원서에서 가져온 항목: ${parts.join(' / ')}. 이 회사에 맞지 않는 내용일 수 있으니 꼭 읽어 보고 고치세요.`
}
