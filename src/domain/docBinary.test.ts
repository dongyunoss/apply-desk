import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildDocx, docToDocx, readDocBinary, type WordBlock, type WordTable } from './docBinary.ts'
import { allParas, type DocBlock, type DocTable } from './formDoc.ts'
import { convertOldWord, openFormFile } from './formFile.ts'
import { FormFileError } from './zipFile.ts'

const bytesOf = (path: string) => new Uint8Array(readFileSync(path))
/**
 * 예시 양식(public/samples/sample-form.docx)을 LibreOffice로 "Word 97~2003 문서"로 저장한 것. 가상의 양식이다.
 * Word가 저장한 .doc로는 저장소 밖에서 따로 확인했다(README).
 */
const DOC = bytesOf('src/testing/sample-form.doc')
const DOCX = bytesOf('public/samples/sample-form.docx')

const tables = (blocks: DocBlock[]) => blocks.filter((block): block is DocTable => block.kind === 'table')
/** 표의 짜임. 칸마다 자리와 합친 크기를 적는다. */
const gridOf = (table: DocTable) => table.rows.map((row) => row.map((cell) => `${cell.col}+${cell.colSpan}x${cell.rowSpan}`).join(' '))
const textOf = (blocks: DocBlock[]) => allParas(blocks).map((para) => para.text.replace(/\s+/g, '')).filter((text) => text !== '')

describe('readDocBinary: 옛 Word 파일 읽기', () => {
  it('본문의 문단과 표를 차례대로 읽는다', () => {
    const blocks = readDocBinary(DOC)
    expect(blocks.map((block) => (block.kind === 'para' ? 'p' : `T${block.rows.map((row) => row.cells.length).join(',')}`)).join(' ')).toBe(
      'p p p p T5,5,2,2 p T4,4,4 p T1,1,1,1 p p p',
    )
    const first = blocks.find((block): block is WordTable => block.kind === 'table')!
    // 칸의 가장자리는 왼쪽에서 오른쪽으로 늘어난다.
    for (const row of first.rows) for (const cell of row.cells) expect(cell.right).toBeGreaterThan(cell.left)
  })

  it('Word 문서가 아닌 것과 깨진 것은 읽을 수 없다고 알린다', () => {
    expect(() => readDocBinary(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))).toThrow(FormFileError)
    expect(() => readDocBinary(DOC.slice(0, 3000))).toThrow('읽을 수 없습니다')
    const broken = DOC.slice()
    broken.fill(0xff, 512, 2048)
    expect(() => readDocBinary(broken)).toThrow(FormFileError)
  })
})

describe('docToDocx: 옛 Word 파일을 docx로 바꾸기', () => {
  it('바꾼 파일을 열면 원래 docx와 글이 같고, 표의 줄과 칸, 합친 칸이 같다', async () => {
    const converted = await openFormFile('예시.doc', DOC)
    const original = await openFormFile('예시.docx', DOCX)
    expect(converted.kind).toBe('docx')
    expect(textOf(converted.blocks)).toEqual(textOf(original.blocks))
    expect(tables(converted.blocks).map(gridOf)).toEqual(tables(original.blocks).map(gridOf))
    expect(tables(converted.blocks).map((table) => table.cols)).toEqual(tables(original.blocks).map((table) => table.cols))
  })

  it('바꾼 파일은 채우고 저장할 수 있다', async () => {
    const file = await openFormFile('예시.doc', DOC)
    const blank = allParas(file.blocks).find((para) => para.editable && para.text === '')!
    const saved = await file.save({ [blank.key]: '김가상' })
    const again = await openFormFile('예시-채움.docx', saved)
    expect(allParas(again.blocks).find((para) => para.key === blank.key)?.text).toBe('김가상')
  })

  it('같은 파일은 늘 같은 docx가 된다', () => {
    expect(docToDocx(DOC)).toEqual(docToDocx(DOC))
  })

  it('doc 파일만 바꾸고, 이름의 확장자를 docx로 바꾼다', () => {
    expect(convertOldWord('입사 지원서.DOC', DOC)?.name).toBe('입사 지원서.docx')
    expect(convertOldWord('지원서.docx', DOCX)).toBeNull()
    // 옛 한글 파일은 같은 틀을 쓰지만 바꾸지 않는다.
    expect(convertOldWord('지원서.hwp', DOC)).toBeNull()
  })
})

describe('buildDocx: 읽은 것으로 docx 만들기', () => {
  const para = (text: string, bold = false, size = 0): WordBlock => ({ kind: 'para', align: 'left', runs: text === '' ? [] : [{ text, bold, size }] })
  const cell = (left: number, right: number, text: string, more: object = {}) => ({
    blocks: [para(text)],
    left,
    right,
    vMerge: 'none' as const,
    fill: null,
    vAlign: 'top' as const,
    ...more,
  })

  it('칸의 가장자리로 가로로 합친 칸을, 표시로 세로로 합친 칸을 만든다. 바탕색과 표 안의 표도 옮긴다', async () => {
    const inner: WordBlock = { kind: 'table', rows: [{ height: 0, cells: [cell(0, 1000, '안1'), cell(1000, 2000, '안2')] }] }
    const blocks: WordBlock[] = [
      para('제목 <&>', true, 32),
      {
        kind: 'table',
        rows: [
          { height: 400, cells: [cell(-100, 1900, '사진', { vMerge: 'restart' }), cell(1900, 3900, '성명', { fill: 'D9D9D9' }), cell(3900, 9900, '')] },
          { height: 0, cells: [cell(-100, 1900, '', { vMerge: 'continue' }), cell(1900, 9900, '넓은 칸')] },
          { height: 0, cells: [{ ...cell(-100, 9900, ''), blocks: [inner] }] },
        ],
      },
    ]
    const file = await openFormFile('만든.docx', buildDocx(blocks))
    const [table] = tables(file.blocks)
    expect(table.cols).toBe(3)
    expect(gridOf(table)).toEqual(['0+1x2 1+1x1 2+1x1', '1+2x1', '0+3x1'])
    expect(table.rows[0][1].fill).toBe('#D9D9D9')
    expect(textOf(file.blocks)).toEqual(['제목<&>', '사진', '성명', '넓은칸', '안1', '안2'])
    expect(allParas(file.blocks)[0].bold).toBe(true)
  })
})
