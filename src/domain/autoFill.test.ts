import { describe, expect, it } from 'vitest'
import { freshFields, isFormPage, rememberFields } from './autoFill.ts'
import type { PageField, PageSnapshot } from './pageAgent.ts'

const field = (label: string, more: Partial<PageField> = {}): PageField => ({
  id: `doc1-${label}`,
  kind: 'text',
  label,
  filled: false,
  ...more,
})
const pageOf = (fields: PageField[], host = 'www.saramin.co.kr'): PageSnapshot => ({
  title: '지원서',
  host,
  fields,
  openers: [],
})

describe('freshFields', () => {
  it('처음 보는 빈 칸을 새로 보인 칸으로 센다', () => {
    const pages = [pageOf([field('이름'), field('휴대폰'), field('학교', { filled: true })])]
    expect(freshFields(pages, new Set()).map((found) => found.label)).toEqual(['이름', '휴대폰'])
  })

  it('한 번 본 칸은 비어 있어도 다시 세지 않는다', () => {
    const seen = new Set<string>()
    const pages = [pageOf([field('이름'), field('추천인')])]
    rememberFields(pages, seen)
    expect(freshFields(pages, seen)).toEqual([])
  })

  it('페이지가 같은 칸을 다시 그려 번호만 달라진 것은 같은 칸으로 본다', () => {
    const seen = new Set<string>()
    rememberFields([pageOf([field('이름', { id: 'abcd-1' })])], seen)
    expect(freshFields([pageOf([field('이름', { id: 'abcd-7' })])], seen)).toEqual([])
  })

  it('페이지를 새로 열거나 다시 불러오면 같은 양식이라도 새 칸이다', () => {
    const seen = new Set<string>()
    rememberFields([pageOf([field('이름', { id: 'abcd-1' })])], seen)
    expect(freshFields([pageOf([field('이름', { id: 'wxyz-1' })])], seen)).toHaveLength(1)
  })

  it('같은 이름의 칸이 하나 더 생기면 그 칸은 새 칸이다', () => {
    const seen = new Set<string>()
    rememberFields([pageOf([field('학교명', { name: 'school[]' })])], seen)
    const more = [pageOf([field('학교명', { name: 'school[]' }), field('학교명', { name: 'school[]', id: 'doc1-second' })])]
    expect(freshFields(more, seen).map((found) => found.id)).toEqual(['doc1-second'])
  })

  it('다른 탭에 열린 페이지의 같은 이름 칸은 따로 센다', () => {
    const seen = new Set<string>()
    rememberFields([pageOf([field('이름', { id: 'tab1-1' })], 'www.saramin.co.kr')], seen)
    expect(freshFields([pageOf([field('이름', { id: 'tab2-1' })], 'www.saramin.co.kr')], seen)).toHaveLength(1)
  })

  it('검색창과 댓글 칸은 지원서의 칸으로 세지 않는다', () => {
    const pages = [
      pageOf([
        field('링커리어', { placeholder: '대외활동, 인턴, 채용 정보를 검색해보세요', name: 'search' }),
        field('담당자 Q&A (0)', { kind: 'textarea', placeholder: '댓글을 작성해주세요.' }),
        field('', { inputType: 'search' }),
        field('통합검색'),
      ]),
    ]
    expect(freshFields(pages, new Set())).toEqual([])
  })
})

describe('isFormPage', () => {
  it('지원서 칸이 하나라도 있으면 양식이 있는 페이지다', () => {
    expect(isFormPage(pageOf([field('검색', { name: 'q' }), field('이름', { filled: true })]))).toBe(true)
  })

  it('검색창과 댓글 칸뿐이거나 칸이 없으면 양식이 있는 페이지가 아니다', () => {
    expect(isFormPage(pageOf([field('검색어', { name: 'keyword' })]))).toBe(false)
    expect(isFormPage(pageOf([]))).toBe(false)
  })
})
