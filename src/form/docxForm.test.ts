import { describe, expect, it } from 'vitest'
import { readDocxPart } from './docxForm.ts'
import { allParas, type DocTable } from './formDoc.ts'

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const body = (inner: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${W}><w:body>${inner}<w:sectPr/></w:body></w:document>`
const cell = (inner: string, props = '') => `<w:tc><w:tcPr><w:tcW w:w="100" w:type="dxa"/>${props}</w:tcPr>${inner}</w:tc>`
const p = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`
const EMPTY = '<w:p><w:pPr><w:jc w:val="center"/><w:rPr><w:rFonts w:ascii="Batang"/><w:b/><w:ins w:id="1" w:author="x"/><w:sz w:val="20"/></w:rPr></w:pPr></w:p>'

describe('readDocxPart: 읽기', () => {
  it('문단의 글, 굵기, 정렬을 읽는다', () => {
    const { blocks } = readDocxPart(
      body(
        '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>입사</w:t></w:r><w:r><w:t xml:space="preserve"> 지원서 &amp; 양식</w:t></w:r></w:p>' +
          '<w:p><w:pPr><w:jc w:val="end"/></w:pPr><w:r><w:rPr><w:b w:val="0"/></w:rPr><w:t>첫 줄</w:t><w:br/><w:t>둘째</w:t><w:tab/><w:t>줄</w:t></w:r></w:p>' +
          '<w:p/>',
      ),
      0,
    )
    expect(blocks).toEqual([
      { kind: 'para', key: '0:0', text: '입사 지원서 & 양식', editable: true, bold: true, align: 'center' },
      { kind: 'para', key: '0:1', text: '첫 줄\n둘째\t줄', editable: true, bold: false, align: 'right' },
      { kind: 'para', key: '0:2', text: '', editable: true, bold: false, align: 'left' },
    ])
  })

  it('표의 칸, 가로·세로로 합친 칸, 바탕색을 읽는다', () => {
    const { blocks } = readDocxPart(
      body(
        '<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="3000"/><w:gridCol w:w="2000"/></w:tblGrid>' +
          `<w:tr>${cell(p('성명'), '<w:shd w:val="clear" w:color="auto" w:fill="D9D9D9"/>')}${cell(p(''))}${cell(p('사진'), '<w:vMerge w:val="restart"/>')}</w:tr>` +
          `<w:tr>${cell(p('주소'))}${cell(p(''))}${cell('<w:p/>', '<w:vMerge/>')}</w:tr>` +
          `<w:tr>${cell(p('메모'), '<w:gridSpan w:val="2"/><w:shd w:fill="auto"/>')}${cell(p('끝'))}</w:tr>` +
          '</w:tbl>',
      ),
      0,
    )
    const table = blocks[0] as DocTable
    expect(table).toMatchObject({ kind: 'table', cols: 3, widths: [1000, 3000, 2000] })
    expect(table.rows.map((row) => row.map((one) => [one.row, one.col, one.rowSpan, one.colSpan, one.fill]))).toEqual([
      [[0, 0, 1, 1, '#D9D9D9'], [0, 1, 1, 1, null], [0, 2, 2, 1, null]],
      [[1, 0, 1, 1, null], [1, 1, 1, 1, null]],
      [[2, 0, 1, 2, null], [2, 2, 1, 1, null]],
    ])
    // 위 칸에 합쳐진 칸의 문단은 보여 주지 않는다.
    expect(allParas(blocks).map((one) => one.text)).toEqual(['성명', '', '사진', '주소', '', '메모', '끝'])
  })

  it('칸 안의 표와 내용 컨트롤 안의 글도 읽는다', () => {
    const { blocks } = readDocxPart(
      body(
        `<w:tbl><w:tr>${cell(`${p('바깥')}<w:tbl><w:tr>${cell(p('안쪽'))}</w:tr></w:tbl><w:p/>`)}</w:tr></w:tbl>` +
          `<w:sdt><w:sdtPr><w:showingPlcHdr/></w:sdtPr><w:sdtContent>${p('여기를 눌러 입력')}</w:sdtContent></w:sdt>`,
      ),
      0,
    )
    const outer = (blocks[0] as DocTable).rows[0][0]
    expect(outer.blocks.map((one) => one.kind)).toEqual(['para', 'table', 'para'])
    expect(allParas(blocks).map((one) => [one.text, one.editable])).toEqual([
      ['바깥', true],
      ['안쪽', true],
      ['', true],
      ['여기를 눌러 입력', false],
    ])
  })

  it('글만 바꾸면 망가지는 것이 든 문단은 고칠 수 없다고 적는다', () => {
    const locked = [
      '<w:p><w:hyperlink r:id="rId1"><w:r><w:t>링크</w:t></w:r></w:hyperlink></w:p>',
      '<w:p><w:r><w:t>그림</w:t><w:drawing><wp:inline/></w:drawing></w:r></w:p>',
      '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>PAGE</w:instrText></w:r><w:r><w:t>1</w:t></w:r></w:p>',
      '<w:p><w:ins w:id="1"><w:r><w:t>넣은 글</w:t></w:r></w:ins></w:p>',
      '<w:p><w:r><w:br w:type="page"/></w:r></w:p>',
      '<w:p><w:r><w:t>각주</w:t><w:footnoteReference w:id="2"/></w:r></w:p>',
    ]
    const { blocks, write } = readDocxPart(body(locked.join('')), 0)
    expect(allParas(blocks).map((one) => [one.text, one.editable])).toEqual([
      ['링크', false],
      ['그림', false],
      ['1', false],
      ['넣은 글', false],
      ['', false],
      ['각주', false],
    ])
    expect(write(Object.fromEntries(allParas(blocks).map((one) => [one.key, '바꿈'])))).toBeUndefined()
  })
})

describe('readDocxPart: 쓰기', () => {
  it('고친 문단만 바뀌고 나머지는 한 글자도 달라지지 않는다', () => {
    const source = body(`${p('제목')}<w:tbl><w:tr>${cell(p('성명'))}${cell(EMPTY)}</w:tr></w:tbl>${p('끝')}`)
    const part = readDocxPart(source, 0)
    const out = part.write({ '0:2': '홍길동' })!
    const run = '<w:r><w:rPr><w:rFonts w:ascii="Batang"/><w:b/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">홍길동</w:t></w:r>'
    expect(out).toBe(source.replace(EMPTY, EMPTY.replace('</w:p>', `${run}</w:p>`)))
    // 다시 읽으면 고친 글이 나온다.
    expect(allParas(readDocxPart(out, 0).blocks).map((one) => one.text)).toEqual(['제목', '성명', '홍길동', '끝'])
  })

  it('고친 것이 없거나 원래 글과 같으면 다시 쓰지 않는다', () => {
    const part = readDocxPart(body(p('제목') + p('')), 0)
    expect(part.write({})).toBeUndefined()
    expect(part.write({ '0:0': '제목', '0:1': '', '9:9': '없는 문단' })).toBeUndefined()
  })

  it('글이 있던 첫 글 조각의 글자 모양을 쓰고 나머지 글 조각은 없앤다', () => {
    const source = body(
      '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:bookmarkStart w:id="0" w:name="a"/><w:r><w:rPr><w:b/></w:rPr></w:r>' +
        '<w:r w:rsidR="00A1"><w:rPr><w:color w:val="FF0000"/></w:rPr><w:t>20</w:t></w:r><w:r><w:t xml:space="preserve">  년</w:t></w:r><w:bookmarkEnd w:id="0"/></w:p>',
    )
    const out = readDocxPart(source, 0).write({ '0:0': '2026년 12월' })!
    expect(out).toContain(
      '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:bookmarkStart w:id="0" w:name="a"/>' +
        '<w:r w:rsidR="00A1"><w:rPr><w:color w:val="FF0000"/></w:rPr><w:t xml:space="preserve">2026년 12월</w:t></w:r><w:bookmarkEnd w:id="0"/></w:p>',
    )
  })

  it('줄바꿈, 탭, XML에서 뜻이 있는 글자를 알맞게 적는다', () => {
    const part = readDocxPart(body('<w:p/>' + p('지움')), 0)
    const out = part.write({ '0:0': '첫 줄 <b> & "따옴표"\n\n둘째\t줄', '0:1': '' })!
    expect(out).toContain(
      '<w:p><w:r><w:t xml:space="preserve">첫 줄 &lt;b&gt; &amp; "따옴표"</w:t><w:br/><w:br/>' +
        '<w:t xml:space="preserve">둘째</w:t><w:tab/><w:t xml:space="preserve">줄</w:t></w:r></w:p><w:p><w:r></w:r></w:p>',
    )
    expect(allParas(readDocxPart(out, 0).blocks).map((one) => one.text)).toEqual(['첫 줄 <b> & "따옴표"\n\n둘째\t줄', ''])
  })
})
