import { describe, expect, it } from 'vitest'
import {
  attribute,
  childNamed,
  childrenNamed,
  decodeXml,
  descendantsNamed,
  encodeXml,
  isSelfClosing,
  openTag,
  ownText,
  parseXml,
  rewriteElement,
  rewriteXml,
  sourceOf,
  XmlError,
} from './xml.ts'

const SOURCE =
  '<?xml version="1.0" encoding="UTF-8"?>\n<!-- 주석 <a> -->\n<w:body xmlns:w="urn:w" note="a > b">' +
  '<w:p w:id="1"><w:r><w:t xml:space="preserve">가 &amp; 나</w:t></w:r></w:p>' +
  "<w:p/><w:sectPr w:kind='끝 &quot;표시&quot;' /><![CDATA[<w:p>]]></w:body>\n"

describe('parseXml', () => {
  it('요소가 원문의 어디서 어디까지인지 적어 둔다', () => {
    const doc = parseXml(SOURCE)
    expect(doc.root.name).toBe('w:body')
    const [first, second] = childrenNamed(doc.root, 'w:p')
    expect(sourceOf(doc, first)).toBe('<w:p w:id="1"><w:r><w:t xml:space="preserve">가 &amp; 나</w:t></w:r></w:p>')
    expect(sourceOf(doc, second)).toBe('<w:p/>')
    expect(isSelfClosing(second)).toBe(true)
    expect(isSelfClosing(first)).toBe(false)
  })

  it('따옴표 안의 >와 주석·선언·CDATA 안의 태그를 요소로 읽지 않는다', () => {
    const doc = parseXml(SOURCE)
    expect(attribute(doc, doc.root, 'note')).toBe('a > b')
    expect(descendantsNamed(doc.root, 'w:p')).toHaveLength(2)
    expect(childNamed(doc.root, 'a')).toBeUndefined()
  })

  it('속성 값과 글의 &amp; 같은 것을 풀어 준다', () => {
    const doc = parseXml(SOURCE)
    expect(attribute(doc, childNamed(doc.root, 'w:sectPr')!, 'w:kind')).toBe('끝 "표시"')
    expect(attribute(doc, doc.root, 'w:없는것')).toBeUndefined()
    expect(ownText(doc, descendantsNamed(doc.root, 'w:t')[0])).toBe('가 & 나')
  })

  it('짝이 맞지 않거나 끝나지 않은 XML은 읽지 않는다', () => {
    expect(() => parseXml('<a><b></a></b>')).toThrow(XmlError)
    expect(() => parseXml('<a><b>')).toThrow(XmlError)
    expect(() => parseXml('<a attr="1')).toThrow(XmlError)
    expect(() => parseXml('<a/><b/>')).toThrow(XmlError)
    expect(() => parseXml('글만 있음')).toThrow(XmlError)
    expect(() => parseXml('<a><!-- 끝나지 않는 주석</a>')).toThrow(XmlError)
  })
})

describe('decodeXml, encodeXml', () => {
  it('글을 XML에 적을 수 있게 바꾸고 되돌린다', () => {
    const text = '1 < 2 & "따옴표" > \'작은\' 😀'
    expect(encodeXml(text)).toBe('1 &lt; 2 &amp; "따옴표" &gt; \'작은\' 😀')
    expect(decodeXml(encodeXml(text))).toBe(text)
    expect(decodeXml('&#44032;&#xAC01;&quot;&apos;&모르는것;')).toBe('가각"\'&모르는것;')
  })

  it('XML에 적을 수 없는 제어 글자는 뺀다', () => {
    expect(encodeXml('가\u0000나\u0008다\u001f라\ud800마')).toBe('가나다라마')
    expect(encodeXml('줄\n바꿈\t탭')).toBe('줄\n바꿈\t탭')
  })
})

describe('rewriteXml', () => {
  it('바꾼 요소의 자리만 새 글이 되고 나머지는 원문 그대로다', () => {
    const doc = parseXml(SOURCE)
    const [first, second] = childrenNamed(doc.root, 'w:p')
    const out = rewriteXml(doc, new Map([[second, '<w:p>새</w:p>'], [first, '<w:p>첫</w:p>']]))
    expect(out).toBe(SOURCE.replace(sourceOf(doc, first), '<w:p>첫</w:p>').replace('<w:p/>', '<w:p>새</w:p>'))
    expect(rewriteXml(doc, new Map())).toBe(SOURCE)
  })

  it('다른 요소 안에 든 요소를 같이 바꾸면 바깥 것만 쓰인다', () => {
    const doc = parseXml('<a><b><c/></b><d/></a>')
    const b = childNamed(doc.root, 'b')!
    expect(rewriteXml(doc, new Map([[childNamed(b, 'c')!, 'C'], [b, 'B']]))).toBe('<a>B<d/></a>')
  })
})

describe('rewriteElement', () => {
  it('고른 자손만 바꾸고 나머지는 원문 그대로 둔다', () => {
    const doc = parseXml('<p a="1"> <r><t>가</t></r><!-- 주석 --><r><t>나</t></r> </p>')
    const texts = descendantsNamed(doc.root, 't')
    expect(rewriteElement(doc, doc.root, (child) => (child === texts[1] ? '<t>다</t>' : undefined))).toBe(
      '<p a="1"> <r><t>가</t></r><!-- 주석 --><r><t>다</t></r> </p>',
    )
  })
})

describe('openTag', () => {
  it('스스로 닫는 요소는 내용을 넣을 수 있는 여는 태그로 바꾼다', () => {
    const doc = parseXml('<a><b x="1" /><c y="2">글</c></a>')
    expect(openTag(doc, childNamed(doc.root, 'b')!)).toBe('<b x="1">')
    expect(openTag(doc, childNamed(doc.root, 'c')!)).toBe('<c y="2">')
  })
})
