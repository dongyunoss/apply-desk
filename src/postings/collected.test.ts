import { describe, expect, it } from 'vitest'
import data from './collected.json'
import { COLLECTED_AT, COLLECTED_CATEGORIES, countCollected, findCollected } from './collected.ts'
import { postingSchema } from './posting.ts'
import { CATEGORY_EXAMPLES } from './searchPrompt.ts'
import { isListingPage, sourceName } from './sources.ts'

const COLLECTED_DAY = new Date(2026, 11, 10)

describe('collected.json', () => {
  it('모은 날이 날짜 형식으로 적혀 있다', () => {
    expect(COLLECTED_AT).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('공고가 모두 공고 규격에 맞다', () => {
    expect(data.postings.length).toBeGreaterThan(0)
    for (const { category, ...posting } of data.postings) {
      expect(postingSchema.parse(posting), `${category} ${posting.url}`).toEqual(posting)
    }
  })

  it('공고가 모두 사람인, 잡코리아, 링커리어에 올라온 공고 하나의 주소다', () => {
    for (const posting of data.postings) {
      expect(sourceName(posting.url), posting.url).toBeDefined()
      expect(isListingPage(posting.url), posting.url).toBe(false)
    }
  })

  it('같은 주소의 공고가 두 번 들어 있지 않다', () => {
    const urls = data.postings.map((posting) => posting.url)
    expect(new Set(urls).size).toBe(urls.length)
  })

  it('분야는 화면에 보여 주는 분야 예시 가운데 하나다', () => {
    for (const posting of data.postings) {
      expect(CATEGORY_EXAMPLES, posting.url).toContain(posting.category)
    }
    expect(COLLECTED_CATEGORIES.toSorted()).toEqual(CATEGORY_EXAMPLES.toSorted())
  })

  it('확인하지 못한 양식 항목은 지어내지 않고 비워 둔다', () => {
    for (const posting of data.postings) {
      expect(posting.fields, posting.url).toEqual([])
    }
  })
})

describe('findCollected', () => {
  const urlsOf = (category: string) =>
    data.postings.filter((posting) => posting.category === category).map((posting) => posting.url)
  const found = (query: string, today = COLLECTED_DAY) => findCollected(query, today).map((posting) => posting.url)

  it('분야 이름을 적으면 그 분야의 공고를 모두 고른다', () => {
    expect(found('마케팅').toSorted()).toEqual(expect.arrayContaining(urlsOf('마케팅').toSorted()))
    expect(found('경영지원').toSorted()).toEqual(urlsOf('경영지원').toSorted())
  })

  it('분야 이름이 들어 있는 말로 적어도 그 분야의 공고를 고른다', () => {
    expect(found('백엔드 개발')).toEqual(expect.arrayContaining(urlsOf('개발')))
    expect(found('  콘텐츠 마케팅 ')).toEqual(expect.arrayContaining(urlsOf('마케팅')))
  })

  it('띄어쓰기가 달라도, 분야 이름의 일부만 적어도 고른다', () => {
    expect(found('데이터분석').toSorted()).toEqual(expect.arrayContaining(urlsOf('데이터 분석').toSorted()))
    expect(found('경영').toSorted()).toEqual(expect.arrayContaining(urlsOf('경영지원').toSorted()))
  })

  it('적은 말이 제목이나 회사 이름에 들어 있는 공고도 고르고, 그런 공고가 앞에 온다', () => {
    const naver = data.postings.filter((posting) => posting.company.includes('네이버웹툰')).map((posting) => posting.url)
    expect(naver.length).toBeGreaterThan(0)
    expect(found('네이버웹툰').toSorted()).toEqual(naver.toSorted())

    const designers = found('디자인')
    const inTitle = data.postings.filter((posting) => posting.title.includes('디자인')).length
    const titles = findCollected('디자인', COLLECTED_DAY).map((posting) => posting.title)
    expect(designers.length).toBeGreaterThanOrEqual(urlsOf('디자인').length)
    expect(titles.slice(0, inTitle).every((title) => title.includes('디자인'))).toBe(true)
  })

  it('맞는 공고가 없거나 아무것도 적지 않으면 빈 목록이다', () => {
    expect(found('간호')).toEqual([])
    expect(found('   ')).toEqual([])
  })

  it('고른 공고에는 분야가 붙지 않아 공고 규격 그대로다', () => {
    for (const posting of findCollected('기획', COLLECTED_DAY)) {
      expect(Object.keys(posting).toSorted()).toEqual(['company', 'deadline', 'fields', 'title', 'url'])
    }
  })

  it('마감이 지난 공고는 고르지 않는다', () => {
    const later = new Date(2027, 5, 1)
    const open = findCollected('마케팅', later)
    expect(open.length).toBeGreaterThan(0)
    expect(open.every((posting) => posting.deadline === null)).toBe(true)
    expect(open.length).toBeLessThan(findCollected('마케팅', COLLECTED_DAY).length)
  })
})

describe('countCollected', () => {
  it('오늘도 지원할 수 있는 공고만 센다', () => {
    expect(countCollected(COLLECTED_DAY)).toBe(data.postings.length)
    expect(countCollected(new Date(2027, 5, 1))).toBe(data.postings.filter((posting) => posting.deadline === null).length)
  })
})
