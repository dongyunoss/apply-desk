import { describe, expect, it } from 'vitest'
import { allParas, type DocTable } from './formDoc.ts'
import { NO_STYLES, readHwpxPart, readHwpxStyles } from './hwpxForm.ts'

const NS = 'xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section"'
const sec = (inner: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?><hs:sec ${NS}>${inner}</hs:sec>`
const LINES = '<hp:linesegarray><hp:lineseg textpos="0" vertpos="0" vertsize="1000" textheight="1000" baseline="850" spacing="600" horzpos="0" horzsize="42520" flags="393216"/></hp:linesegarray>'
/** 한글이 저장한 모양의 문단. 글자 모양과 줄 나눔 기록이 붙어 있다. */
const p = (runs: string, paraPr = '0') => `<hp:p id="0" paraPrIDRef="${paraPr}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">${runs}${LINES}</hp:p>`
const run = (text: string, charPr = '0') => `<hp:run charPrIDRef="${charPr}"><hp:t>${text}</hp:t></hp:run>`
const tc = (inner: string, row: number, col: number, span = '1,1', borderFill = '3') =>
  `<hp:tc name="" header="0" borderFillIDRef="${borderFill}"><hp:subList id="" textDirection="HORIZONTAL">${inner}</hp:subList>` +
  `<hp:cellAddr colAddr="${col}" rowAddr="${row}"/><hp:cellSpan colSpan="${span.split(',')[0]}" rowSpan="${span.split(',')[1]}"/><hp:cellSz width="${(col + 1) * 1000}" height="282"/></hp:tc>`
const tbl = (rows: string[], cols: number) =>
  p(`<hp:run charPrIDRef="0"><hp:tbl id="1" rowCnt="${rows.length}" colCnt="${cols}" borderFillIDRef="3"><hp:sz width="42520"/>${rows.map((row) => `<hp:tr>${row}</hp:tr>`).join('')}</hp:tbl><hp:t/></hp:run>`)

const HEADER =
  '<?xml version="1.0" encoding="UTF-8"?><hh:head xmlns:hh="h" xmlns:hc="c"><hh:refList>' +
  '<hh:borderFills itemCnt="2"><hh:borderFill id="3"><hh:slash/></hh:borderFill>' +
  '<hh:borderFill id="4"><hc:fillBrush><hc:winBrush faceColor="#D9D9D9" hatchColor="#000000" alpha="0"/></hc:fillBrush></hh:borderFill>' +
  '<hh:borderFill id="5"><hc:fillBrush><hc:winBrush faceColor="none"/></hc:fillBrush></hh:borderFill></hh:borderFills>' +
  '<hh:charProperties><hh:charPr id="0" height="1000"><hh:fontRef hangul="0"/></hh:charPr><hh:charPr id="7" height="1000"><hh:bold/></hh:charPr></hh:charProperties>' +
  '<hh:paraProperties><hh:paraPr id="0"><hh:align horizontal="JUSTIFY" vertical="BASELINE"/></hh:paraPr>' +
  '<hh:paraPr id="20"><hh:align horizontal="CENTER"/></hh:paraPr><hh:paraPr id="21"><hh:align horizontal="RIGHT"/></hh:paraPr></hh:paraProperties>' +
  '</hh:refList></hh:head>'

describe('readHwpxStyles', () => {
  it('굵기, 정렬, 칸 바탕색을 id별로 읽는다', () => {
    const styles = readHwpxStyles(HEADER)
    expect([...styles.bold]).toEqual([['0', false], ['7', true]])
    expect([...styles.align]).toEqual([['0', 'left'], ['20', 'center'], ['21', 'right']])
    expect([...styles.fill]).toEqual([['3', null], ['4', '#D9D9D9'], ['5', null]])
  })
})

describe('readHwpxPart: 읽기', () => {
  const FIRST =
    '<hp:run charPrIDRef="0"><hp:secPr id="" textDirection="HORIZONTAL"><hp:grid lineGrid="0"/></hp:secPr><hp:ctrl><hp:colPr id="" type="NEWSPAPER"/></hp:ctrl></hp:run>'

  it('문단의 글, 굵기, 정렬을 읽는다', () => {
    const { blocks } = readHwpxPart(
      sec(
        p(FIRST + run('입 사 지 원 서', '7'), '20') +
          p(run('첫 줄<hp:lineBreak/>둘째<hp:tab width="4000" leader="0" type="1"/>줄 &amp; 끝') + run('<hp:nbSpace/>뒤'), '21') +
          p('<hp:run charPrIDRef="0"/>'),
      ),
      2,
      readHwpxStyles(HEADER),
    )
    expect(blocks).toEqual([
      { kind: 'para', key: '2:0', text: '입 사 지 원 서', editable: true, bold: true, align: 'center' },
      { kind: 'para', key: '2:1', text: '첫 줄\n둘째\t줄 & 끝 뒤', editable: true, bold: false, align: 'right' },
      { kind: 'para', key: '2:2', text: '', editable: true, bold: false, align: 'left' },
    ])
  })

  it('표의 칸, 합친 칸, 바탕색을 읽고, 표만 걸어 둔 빈 문단은 보여 주지 않는다', () => {
    const { blocks } = readHwpxPart(
      sec(
        tbl(
          [
            tc(p(run('성 명')), 0, 0, '1,1', '4') + tc(p(run('')), 0, 1) + tc(p(run('사진')), 0, 2, '1,2'),
            // 합친 칸에 가려진 자리(1,2)의 칸이 파일에 남아 있어도 보여 주지 않는다.
            tc(p(run('주소')), 1, 0) + tc(p('<hp:run charPrIDRef="0"/>'), 1, 1) + tc(p(run('가려진 칸')), 1, 2),
            tc(p(run('메모')), 2, 0, '3,1'),
          ],
          3,
        ) + p(run('끝')),
      ),
      0,
      readHwpxStyles(HEADER),
    )
    expect(blocks.map((one) => one.kind)).toEqual(['table', 'para'])
    const table = blocks[0] as DocTable
    expect(table).toMatchObject({ cols: 3, widths: [1000, 2000, 3000] })
    expect(table.rows.map((row) => row.map((one) => [one.row, one.col, one.rowSpan, one.colSpan, one.fill]))).toEqual([
      [[0, 0, 1, 1, '#D9D9D9'], [0, 1, 1, 1, null], [0, 2, 2, 1, null]],
      [[1, 0, 1, 1, null], [1, 1, 1, 1, null]],
      [[2, 0, 1, 3, null]],
    ])
    expect(allParas(blocks).map((one) => one.text)).toEqual(['성 명', '', '사진', '주소', '', '메모', '끝'])
  })

  it('글상자 안의 글과 칸 안의 표도 읽는다', () => {
    const box = '<hp:rect id="9"><hp:drawText lastWidth="100"><hp:subList id="">' + p(run('글상자 제목')) + '</hp:subList></hp:drawText></hp:rect>'
    const inner = tbl([tc(p(run('안쪽')), 0, 0)], 1)
    const { blocks } = readHwpxPart(sec(p(`<hp:run charPrIDRef="0">${box}<hp:t/></hp:run>`) + tbl([tc(p(run('바깥')) + inner, 0, 0)], 1)), 0, NO_STYLES)
    expect(allParas(blocks).map((one) => [one.text, one.editable])).toEqual([
      ['글상자 제목', true],
      ['바깥', true],
      ['안쪽', true],
    ])
  })

  it('누름틀이나 고친 흔적처럼 글만 바꾸면 망가지는 것이 든 문단은 고칠 수 없다고 적는다', () => {
    const field = '<hp:run charPrIDRef="0"><hp:ctrl><hp:fieldBegin id="1" type="CLICK_HERE" name="성명"/></hp:ctrl><hp:t>여기에 입력</hp:t><hp:ctrl><hp:fieldEnd beginIDRef="1"/></hp:ctrl></hp:run>'
    const { blocks, write } = readHwpxPart(
      sec(p(field) + p(run('앞<hp:markpenBegin color="#FFFF00"/>형광<hp:markpenEnd/>')) + p(run('그림 옆 글') + '<hp:run charPrIDRef="0"><hp:pic id="3"/></hp:run>')),
      0,
      NO_STYLES,
    )
    expect(allParas(blocks).map((one) => [one.text, one.editable])).toEqual([
      ['여기에 입력', false],
      ['앞형광', false],
      ['그림 옆 글', false],
    ])
    expect(write(Object.fromEntries(allParas(blocks).map((one) => [one.key, '바꿈'])))).toBeUndefined()
  })
})

describe('readHwpxPart: 쓰기', () => {
  it('고친 문단만 바뀌고, 그 문단의 줄 나눔 기록만 빠진다', () => {
    const cells = [tc(p(run('성명')), 0, 0), tc(p('<hp:run charPrIDRef="5"/>'), 0, 1)]
    const source = sec(p(run('제목')) + tbl([cells.join('')], 2) + p(run('끝')))
    const part = readHwpxPart(source, 0, NO_STYLES)
    const key = allParas(part.blocks)[2].key
    const out = part.write({ [key]: '홍길동' })!
    const before = p('<hp:run charPrIDRef="5"/>')
    const after = before.replace('<hp:run charPrIDRef="5"/>', '<hp:run charPrIDRef="5"><hp:t>홍길동</hp:t></hp:run>').replace(LINES, '')
    expect(out).toBe(source.replace(before, after))
    expect(allParas(readHwpxPart(out, 0, NO_STYLES).blocks).map((one) => one.text)).toEqual(['제목', '성명', '홍길동', '끝'])
  })

  it('글이 있던 첫 hp:t에 넣고 나머지 hp:t는 비운다', () => {
    const source = sec(p('<hp:run charPrIDRef="3"><hp:t/></hp:run>' + run('20', '7') + run('  년', '8')))
    const out = readHwpxPart(source, 0, NO_STYLES).write({ '0:0': '2026년' })!
    expect(out).toContain('<hp:run charPrIDRef="3"><hp:t/></hp:run><hp:run charPrIDRef="7"><hp:t>2026년</hp:t></hp:run><hp:run charPrIDRef="8"><hp:t/></hp:run></hp:p>')
  })

  it('글을 넣을 곳이 없는 문단에는 새 글 조각을 만든다', () => {
    const first = '<hp:run charPrIDRef="4"><hp:secPr id=""><hp:grid lineGrid="0"/></hp:secPr><hp:ctrl><hp:colPr id=""/></hp:ctrl></hp:run>'
    const source = sec(p(first) + '<hp:p id="1" paraPrIDRef="0"/>' + '<hp:p id="2" paraPrIDRef="0"></hp:p>')
    const out = readHwpxPart(source, 0, NO_STYLES).write({ '0:0': '가', '0:1': '나', '0:2': '다' })!
    expect(out).toBe(
      sec(
        `<hp:p id="0" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">${first}<hp:run charPrIDRef="4"><hp:t>가</hp:t></hp:run></hp:p>` +
          '<hp:p id="1" paraPrIDRef="0"><hp:run charPrIDRef="0"><hp:t>나</hp:t></hp:run></hp:p>' +
          '<hp:p id="2" paraPrIDRef="0"><hp:run charPrIDRef="0"><hp:t>다</hp:t></hp:run></hp:p>',
      ),
    )
  })

  it('줄바꿈, 탭, XML에서 뜻이 있는 글자를 알맞게 적고, 원래 글과 같으면 다시 쓰지 않는다', () => {
    const part = readHwpxPart(sec(p(run('가')) + p(run('나'))), 0, NO_STYLES)
    expect(part.write({ '0:0': '가', '0:1': '나' })).toBeUndefined()
    const out = part.write({ '0:0': '첫 줄 <b> & 끝\n둘째\t줄', '0:1': '' })!
    expect(out).toContain('<hp:t>첫 줄 &lt;b&gt; &amp; 끝<hp:lineBreak/>둘째<hp:tab/>줄</hp:t>')
    expect(allParas(readHwpxPart(out, 0, NO_STYLES).blocks).map((one) => one.text)).toEqual(['첫 줄 <b> & 끝\n둘째\t줄', ''])
  })
})
