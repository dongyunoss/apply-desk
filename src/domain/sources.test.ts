import { describe, expect, it } from 'vitest'
import type { Posting } from './posting.ts'
import { canEmbed, isListingPage, keepFromSources, otherSite, sourceName, SOURCE_DOMAINS } from './sources.ts'

describe('sourceName', () => {
  it.each([
    ['https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=1', '사람인'],
    ['https://m.saramin.co.kr/job-search/view?rec_idx=1', '사람인'],
    ['https://www.jobkorea.co.kr/Recruit/GI_Read/1', '잡코리아'],
    ['https://m.jobkorea.co.kr/Recruit/GI_Read/1', '잡코리아'],
    ['https://linkareer.com/activity/1', '링커리어'],
    ['https://LINKAREER.com/activity/1', '링커리어'],
  ])('%s 는 %s', (url, name) => {
    expect(sourceName(url)).toBe(name)
  })

  it.each([
    'https://careers.example.com/jobs/1',
    'https://saramin.co.kr.example.com/jobs/1',
    'https://notsaramin.co.kr/jobs/1',
    'https://example.com/?from=linkareer.com',
    '주소가 아닌 글',
  ])('%s 는 세 사이트가 아니다', (url) => {
    expect(sourceName(url)).toBeUndefined()
  })
})

describe('SOURCE_DOMAINS', () => {
  it('웹 검색을 묶을 세 사이트의 주소다', () => {
    expect(SOURCE_DOMAINS).toEqual(['saramin.co.kr', 'jobkorea.co.kr', 'linkareer.com'])
  })
})

describe('isListingPage', () => {
  it.each([
    'https://m.saramin.co.kr/job-industry/recently-list?is_detail_search=y&cat_mcls=14',
    'https://www.saramin.co.kr/zf_user/jobs/list/job-category?cat_kewd=1629',
    'https://www.saramin.co.kr/zf_user/search?searchword=%EC%9D%B8%ED%84%B4',
    'https://www.jobkorea.co.kr/Search/?stext=%EB%A7%88%EC%BC%80%ED%8C%85+%EC%9D%B8%ED%84%B4',
    'https://www.jobkorea.co.kr/Search?stext=%EC%9D%B8%ED%84%B4',
  ])('%s 는 목록·검색 페이지다', (url) => {
    expect(isListingPage(url)).toBe(true)
  })

  it.each([
    'https://www.saramin.co.kr/zf_user/jobs/view?rec_idx=38413465',
    'https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=1',
    'https://m.saramin.co.kr/job-search/view?rec_idx=53416164&cn=location-job&cns=recently-list',
    'https://www.jobkorea.co.kr/Recruit/GI_Read/48385931',
    'https://m.jobkorea.co.kr/Recruit/GI_Read/49912308?PageGbn=MST&sc=226',
    'https://linkareer.com/activity/343858',
    'https://linkareer.com/some/new/page',
    '주소가 아닌 글',
  ])('%s 는 목록·검색 페이지가 아니다', (url) => {
    expect(isListingPage(url)).toBe(false)
  })
})

describe('keepFromSources', () => {
  const posting = (url: string, company: string): Posting => ({ url, company, title: '인턴', deadline: null, fields: [] })
  const saramin = posting('https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=1', '가상소프트')
  const linkareer = posting('https://linkareer.com/activity/1', '예시테크')
  const other = posting('https://careers.example.com/jobs/1', '샘플랩스')

  it('세 사이트의 공고만 남기고, 뺀 공고는 이유를 알린다', () => {
    expect(keepFromSources({ postings: [saramin, other, linkareer], errors: [] })).toEqual({
      postings: [saramin, linkareer],
      errors: [
        '샘플랩스 공고: 사람인, 잡코리아, 링커리어에 올라온 공고가 아니어서 저장하지 않았습니다 (careers.example.com)',
      ],
    })
  })

  it('목록·검색 페이지를 주소로 적은 공고는 빼고 이유를 알린다', () => {
    const listing = posting('https://www.jobkorea.co.kr/Search/?stext=%EB%A7%88%EC%BC%80%ED%8C%85+%EC%9D%B8%ED%84%B4', '보기기업')
    expect(keepFromSources({ postings: [listing, saramin], errors: [] })).toEqual({
      postings: [saramin],
      errors: [
        '보기기업 공고: 공고 하나의 주소가 아니라 목록·검색 페이지의 주소여서 저장하지 않았습니다 (www.jobkorea.co.kr/Search/)',
      ],
    })
  })

  it('이미 있던 오류 문장 뒤에 이유를 더한다', () => {
    const result = keepFromSources({ postings: [other], errors: ['2번째 공고: 공고 제목이 없습니다'] })
    expect(result.postings).toEqual([])
    expect(result.errors).toHaveLength(2)
    expect(result.errors[0]).toBe('2번째 공고: 공고 제목이 없습니다')
  })
})

describe('canEmbed', () => {
  it.each([
    'https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=1',
    'https://www.jobkorea.co.kr/Recruit/GI_Read/1',
    'https://linkareer.com/activity/1',
  ])('세 사이트의 https 공고 페이지는 화면 안에 넣을 수 있다: %s', (url) => {
    expect(canEmbed(url)).toBe(true)
  })

  it.each([
    'https://careers.gasang.co.kr/apply/12',
    'https://recruit.gasang-corp.com/',
    'https://gasang.kr:8443/apply?id=1',
  ])('다른 사이트의 https 주소도 화면 안에 넣어 본다: %s', (url) => {
    expect(canEmbed(url, 'https://dongyunoss.github.io')).toBe(true)
  })

  it.each([
    'https://example.com/careers/yesi-tech/frontend-intern',
    'https://careers.example.org/apply/12',
    'https://gasang.example/apply',
    'https://gasang.test/apply',
    'https://localhost/apply',
    'https://intranet/apply',
    'http://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=1',
    'http://careers.gasang.co.kr/apply/12',
    'https://saramin.co.kr.example.com/zf_user/jobs/relay/view?rec_idx=1',
    'javascript:alert(1)',
    'data:text/html,<h1>x</h1>',
    '주소가 아님',
  ])('실제로 없는 사이트(예시 공고)나 https가 아닌 주소는 넣지 않는다: %s', (url) => {
    expect(canEmbed(url, 'https://dongyunoss.github.io')).toBe(false)
  })

  it('이 앱과 같은 사이트의 주소는 넣지 않는다', () => {
    expect(canEmbed('https://dongyunoss.github.io/apply-desk/', 'https://dongyunoss.github.io')).toBe(false)
    expect(canEmbed('https://dongyunoss.github.io/other/', 'https://dongyunoss.github.io')).toBe(false)
    expect(canEmbed('https://dongyunoss.github.io/apply-desk/', 'http://localhost:5173')).toBe(true)
  })
})

describe('otherSite', () => {
  it('세 사이트가 아닌 사이트면 그 사이트를 돌려준다. 포트와 경로는 뗀다', () => {
    expect(otherSite('https://Careers.Gasang.co.kr/apply/12?x=1')).toBe('https://careers.gasang.co.kr')
    expect(otherSite('https://gasang.kr:8443/apply')).toBe('https://gasang.kr')
  })

  it.each([
    'https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=1',
    'https://m.jobkorea.co.kr/Recruit/GI_Read/1',
    'https://linkareer.com/activity/1',
  ])('세 사이트면 undefined: %s', (url) => {
    expect(otherSite(url)).toBeUndefined()
  })

  it.each(['https://example.com/careers/yesi-tech/frontend-intern', 'http://careers.gasang.co.kr/apply', '주소가 아님'])(
    '앱 안에 넣을 수 없는 주소면 undefined: %s',
    (url) => {
      expect(otherSite(url)).toBeUndefined()
    },
  )

  it('세 사이트처럼 보이게 지은 다른 사이트는 다른 사이트로 본다', () => {
    expect(otherSite('https://www.saramin.co.kr.gasang.kr/apply')).toBe('https://www.saramin.co.kr.gasang.kr')
  })

  it('이 앱과 같은 사이트면 undefined', () => {
    expect(otherSite('https://dongyunoss.github.io/x', 'https://dongyunoss.github.io')).toBeUndefined()
  })
})
