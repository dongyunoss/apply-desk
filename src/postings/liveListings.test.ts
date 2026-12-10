import { describe, expect, it } from 'vitest'
import {
  jobkoreaSearchUrl,
  linkareerListUrl,
  PER_SITE,
  pickListings,
  readJobkorea,
  readLinkareer,
  readSaramin,
  saraminSearchUrl,
  searchWord,
  type Listing,
} from './liveListings.ts'

// 아래 페이지 조각은 2026-12-10에 받아 본 실제 페이지와 모양만 같고, 회사와 공고는 모두 가상의 값이다.
const TODAY = new Date(2026, 11, 10)

describe('searchWord', () => {
  it('분야 뒤에 인턴을 붙인다', () => {
    expect(searchWord('  콘텐츠   마케팅 ')).toBe('콘텐츠 마케팅 인턴')
  })

  it('이미 인턴이 들어 있으면 그대로 쓴다', () => {
    expect(searchWord('마케팅 인턴')).toBe('마케팅 인턴')
    expect(searchWord('Marketing Intern')).toBe('Marketing Intern')
  })
})

describe('검색·목록 페이지 주소', () => {
  it('검색어를 주소에 넣을 수 있게 바꾼다', () => {
    expect(saraminSearchUrl('마케팅 인턴')).toBe(
      'https://www.saramin.co.kr/zf_user/search/recruit?searchType=search&searchword=%EB%A7%88%EC%BC%80%ED%8C%85%20%EC%9D%B8%ED%84%B4',
    )
    expect(jobkoreaSearchUrl('R&D 인턴')).toBe('https://www.jobkorea.co.kr/Search/?stext=R%26D%20%EC%9D%B8%ED%84%B4')
    expect(linkareerListUrl(2)).toBe('https://linkareer.com/list/intern?page=2')
  })
})

/** 사람인 검색 결과를 글로 바꾼 것에서 공고 하나에 해당하는 부분 */
function saraminBlock(number: string, title: string, closing: string, company: string): string {
  return [
    `## [${title}](https://www.saramin.co.kr/zf_user/jobs/relay/view?view_type=search&rec_idx=${number}&location=ts&searchword=%EB%A7%88&searchType=search&paid_fl=n "제목")`,
    '',
    '[![Image 1: 스크랩](https://www.saraminimage.co.kr/common/bul_sri_star.png)](https://www.saramin.co.kr/zf_user/search/recruit?searchType=search "스크랩")',
    '',
    '스크랩',
    '',
    closing,
    '',
    '[서울](https://www.saramin.co.kr/zf_user/area-recruit/area-list/area/101000)신입 대졸↑인턴직',
    '',
    '**[마케팅](https://www.saramin.co.kr/zf_user/jobs/list/job-category?cat_kewd=2201)**, [패션](https://www.saramin.co.kr/zf_user/jobs/list/industry?ind_key=20503)',
    '',
    `**[${company}](https://www.saramin.co.kr/zf_user/company-info/view?csn=abc123)**`,
    '',
    '관심기업 등록',
    '',
  ].join('\n')
}

function saraminPage(...blocks: string[]): string {
  return ["Title: 마케팅 인턴 채용정보 - 사람인", '', 'Markdown Content:', "## _'마케팅 인턴'_ 에 대한 채용정보", '', '총 3건', '', ...blocks].join('\n')
}

describe('readSaramin', () => {
  it('공고의 주소, 회사, 제목, 마감일을 읽는다', () => {
    const page = saraminPage(saraminBlock('50000001', '가상패션 **마케팅 인턴** 채용', '~ 12/31(목)', '(주)가상패션'))

    expect(readSaramin(page, TODAY)).toEqual([
      {
        url: 'https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=50000001',
        company: '(주)가상패션',
        title: '가상패션 마케팅 인턴 채용',
        deadline: '2026-12-31',
        fields: [],
        tags: [],
      },
    ])
  })

  it('제목이 대괄호로 시작해도 읽는다', () => {
    const page = saraminPage(saraminBlock('50000002', '[가상랩] 일본 마케팅 (채용연계형 인턴) 채용', '채용시', '가상랩'))

    expect(readSaramin(page, TODAY)[0].title).toBe('[가상랩] 일본 마케팅 (채용연계형 인턴) 채용')
  })

  it('마감 표시를 날짜로 바꾼다', () => {
    const deadlineOf = (closing: string) =>
      readSaramin(saraminPage(saraminBlock('50000003', '인턴', closing, '가상회사')), TODAY)[0]?.deadline

    expect(deadlineOf('채용시')).toBeNull()
    expect(deadlineOf('상시채용')).toBeNull()
    expect(deadlineOf('오늘마감')).toBe('2026-12-10')
    expect(deadlineOf('내일마감')).toBe('2026-12-11')
    expect(deadlineOf('~ 12/10(목)')).toBe('2026-12-10')
    expect(deadlineOf('~ 01/02(토)')).toBe('2027-01-02')
  })

  it('마감 표시 뒤에 지원 방법이 붙어 있어도 읽는다', () => {
    const closing = '~ 12/17(목)[홈페이지 지원](https://www.saramin.co.kr/zf_user/jobs/relay/view?view_type=etc&rec_idx=50000004)'
    const page = saraminPage(saraminBlock('50000004', '인턴', closing, '가상회사'))

    expect(readSaramin(page, TODAY)[0].deadline).toBe('2026-12-17')
  })

  it('며칠 전에 마감된 것으로 보이는 공고와 마감 표시를 읽지 못한 공고는 뺀다', () => {
    const page = saraminPage(
      saraminBlock('50000005', '어제 마감 인턴', '~ 12/09(수)', '가상회사'),
      saraminBlock('50000006', '모르는 표시 인턴', 'D-3', '가상회사'),
    )

    expect(readSaramin(page, TODAY)).toEqual([])
  })

  it('공고가 여러 개면 나온 순서대로 읽는다', () => {
    const page = saraminPage(
      saraminBlock('50000007', '첫째 인턴', '채용시', '가회사'),
      saraminBlock('50000008', '둘째 인턴', '채용시', '나회사'),
    )

    expect(readSaramin(page, TODAY).map((listing) => listing.title)).toEqual(['첫째 인턴', '둘째 인턴'])
  })

  it('공고가 없는 글에서는 빈 목록을 돌려준다', () => {
    expect(readSaramin('Title: 사람인\n\nMarkdown Content:\n검색 결과가 없습니다.', TODAY)).toEqual([])
    expect(readSaramin('', TODAY)).toEqual([])
  })
})

/** 잡코리아 페이지가 데이터를 싣는 방식대로, 글을 JS 글자열 조각으로 나눠 담는다. */
function jobkoreaPage(data: string, cut = data.length): string {
  const push = (piece: string) => `<script>self.__next_f.push([1,${JSON.stringify(piece)}])</script>`
  return `<html><body><div>검색 결과</div>${push(data.slice(0, cut))}${push(data.slice(cut))}</body></html>`
}

function jobkoreaData(items: object[]): string {
  return `10:["$","$L29",null,{"state":{"queries":[{"state":{"data":{"pageSize":20,"totalElements":${items.length},"content":${JSON.stringify(items)}}}}]}}]\n`
}

const JOBKOREA_ITEM = {
  id: '40000001',
  title: '[가상뷰티] 글로벌 마케팅 인턴 "채용전환형"',
  postingCompanyName: '㈜가상뷰티',
  companyName: '㈜가상뷰티',
  applicationPeriod: { start: '2026-11-26T00:00:00+09:00', end: '2026-12-26T23:00:00+09:00' },
}

describe('readJobkorea', () => {
  it('페이지에 든 데이터에서 공고를 읽는다', () => {
    expect(readJobkorea(jobkoreaPage(jobkoreaData([JOBKOREA_ITEM])), TODAY)).toEqual([
      {
        url: 'https://www.jobkorea.co.kr/Recruit/GI_Read/40000001',
        company: '㈜가상뷰티',
        title: '[가상뷰티] 글로벌 마케팅 인턴 "채용전환형"',
        deadline: '2026-12-26',
        fields: [],
        tags: [],
      },
    ])
  })

  it('데이터가 여러 조각으로 나뉘어 있어도 이어서 읽는다', () => {
    const data = jobkoreaData([JOBKOREA_ITEM])

    expect(readJobkorea(jobkoreaPage(data, data.indexOf('글로벌')), TODAY)).toHaveLength(1)
  })

  it('접수 마감이 먼 훗날로 적힌 상시 채용 공고는 마감일이 없다', () => {
    const always = { ...JOBKOREA_ITEM, applicationPeriod: { start: '2026-10-23T00:00:00+09:00', end: '2070-01-01T00:00:00+09:00' } }

    expect(readJobkorea(jobkoreaPage(jobkoreaData([always])), TODAY)[0].deadline).toBeNull()
  })

  it('공고가 아닌 다른 목록과 값이 빠진 공고는 건너뛴다', () => {
    const data =
      jobkoreaData([{ id: '181', name: '가상 채용관', subPath: 'virtual' }]) +
      jobkoreaData([{ ...JOBKOREA_ITEM, title: '' }, { ...JOBKOREA_ITEM, id: '40000002', applicationPeriod: null }, JOBKOREA_ITEM])

    expect(readJobkorea(jobkoreaPage(data), TODAY).map((listing) => listing.url)).toEqual([
      'https://www.jobkorea.co.kr/Recruit/GI_Read/40000001',
    ])
  })

  it('같은 공고가 두 번 들어 있으면 한 번만 읽는다', () => {
    const data = jobkoreaData([JOBKOREA_ITEM]) + jobkoreaData([JOBKOREA_ITEM])

    expect(readJobkorea(jobkoreaPage(data), TODAY)).toHaveLength(1)
  })

  it('데이터가 없거나 깨진 페이지에서는 빈 목록을 돌려준다', () => {
    expect(readJobkorea('<html><body>점검 중입니다</body></html>', TODAY)).toEqual([])
    expect(readJobkorea(jobkoreaPage('10:{"content":[{"id":"40000001","title":"끝나지 않는'), TODAY)).toEqual([])
  })
})

/** 2026-12-20의 끝(한국 시간)을 링커리어가 적는 방식대로 */
const DEC_20_KST = Date.UTC(2026, 11, 20, 14, 59, 59, 999)

function linkareerPage(state: object): string {
  const data = { props: { pageProps: { __APOLLO_STATE__: state } }, page: '/list/intern' }
  return `<html><body><div id="__next"></div><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></body></html>`
}

const ACTIVITY = {
  __typename: 'Activity',
  id: '300001',
  title: '[가상미디어] 그로스 마케팅 지원 (체험형 인턴)',
  organizationName: '가상미디어',
  jobTypes: ['INTERN'],
  recruitType: 'NORMAL',
  recruitCloseAt: DEC_20_KST,
  categories: [{ __ref: 'Category:100002' }, { __ref: 'Category:102000' }],
}
const CATEGORIES = {
  'Category:100002': { __typename: 'Category', id: '100002', name: '마케팅/광고' },
  'Category:102000': { __typename: 'Category', id: '102000', name: '전체' },
}

describe('readLinkareer', () => {
  it('페이지에 든 데이터에서 공고와 직무 분류를 읽는다', () => {
    const page = linkareerPage({ 'Activity:300001': ACTIVITY, ...CATEGORIES, ROOT_QUERY: { __typename: 'Query' } })

    expect(readLinkareer(page, TODAY)).toEqual([
      {
        url: 'https://linkareer.com/activity/300001',
        company: '가상미디어',
        title: '[가상미디어] 그로스 마케팅 지원 (체험형 인턴)',
        deadline: '2026-12-20',
        fields: [],
        tags: ['마케팅/광고'],
      },
    ])
  })

  it('채용하면 마감하는 공고는 마감일이 없다', () => {
    const page = linkareerPage({ 'Activity:300001': { ...ACTIVITY, recruitType: 'ASAP' } })

    expect(readLinkareer(page, TODAY)[0].deadline).toBeNull()
  })

  it('접수가 끝난 공고와 인턴이 아닌 공고는 뺀다', () => {
    const page = linkareerPage({
      'Activity:300002': { ...ACTIVITY, id: '300002', recruitCloseAt: Date.UTC(2026, 11, 9, 14, 59, 59, 999) },
      'Activity:300003': { ...ACTIVITY, id: '300003', recruitType: 'ASAP', recruitCloseAt: Date.UTC(2026, 11, 1) },
      'Activity:300004': { ...ACTIVITY, id: '300004', jobTypes: ['NEW'] },
    })

    expect(readLinkareer(page, TODAY)).toEqual([])
  })

  it('오늘 마감인 공고는 남긴다', () => {
    const page = linkareerPage({ 'Activity:300005': { ...ACTIVITY, id: '300005', recruitCloseAt: Date.UTC(2026, 11, 10, 14, 59, 59, 999) } })

    expect(readLinkareer(page, TODAY)[0].deadline).toBe('2026-12-10')
  })

  it('데이터가 없거나 깨진 페이지에서는 빈 목록을 돌려준다', () => {
    expect(readLinkareer('<html><body>점검 중입니다</body></html>', TODAY)).toEqual([])
    expect(readLinkareer('<script id="__NEXT_DATA__" type="application/json">{"props":</script>', TODAY)).toEqual([])
    expect(readLinkareer('<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{}}}</script>', TODAY)).toEqual([])
  })
})

function listing(values: Partial<Listing> & { url: string }): Listing {
  return { company: `회사 ${values.url}`, title: '마케팅 인턴', deadline: null, fields: [], tags: [], ...values }
}

describe('pickListings', () => {
  it('제목에 인턴이 있고 분야에 맞는 공고만 고른다', () => {
    const picked = pickListings(
      '마케팅',
      [
        [
          listing({ url: 'https://a.example/1', title: '콘텐츠 마케팅 인턴' }),
          listing({ url: 'https://a.example/2', title: '마케팅 신입 사원' }),
          listing({ url: 'https://a.example/3', title: '회계 인턴' }),
          listing({ url: 'https://a.example/4', title: 'Brand Marketing Intern' }),
        ],
      ],
      TODAY,
    )

    expect(picked.map((posting) => posting.url)).toEqual(['https://a.example/1', 'https://a.example/4'])
  })

  it('고른 공고에는 직무 분류를 남기지 않는다', () => {
    const [posting] = pickListings('마케팅', [[listing({ url: 'https://a.example/1', tags: ['마케팅/광고'] })]], TODAY)

    expect(posting).toEqual({
      url: 'https://a.example/1',
      company: '회사 https://a.example/1',
      title: '마케팅 인턴',
      deadline: null,
      fields: [],
    })
  })

  it('제목에 분야가 없어도 직무 분류가 맞으면 고른다', () => {
    const picked = pickListings(
      '개발',
      [[listing({ url: 'https://a.example/1', title: '서버 플랫폼 인턴', tags: ['IT/개발'] })]],
      TODAY,
    )

    expect(picked).toHaveLength(1)
  })

  it('개발을 찾을 때 상품개발이나 연구원 공고는 뺀다', () => {
    const titles = ['상품개발 인턴', '소재 연구개발 인턴연구원', '백엔드 개발 인턴', 'Presales Engineer 인턴 (Sales)']
    const picked = pickListings(
      '개발',
      [titles.map((title, index) => listing({ url: `https://a.example/${index}`, title }))],
      TODAY,
    )

    expect(picked.map((posting) => posting.title)).toEqual(['백엔드 개발 인턴'])
  })

  it('자주 찾는 분야가 아니면 적은 낱말 가운데 하나라도 있는 공고를 고른다', () => {
    const titles = ['영상 편집 인턴', '유튜브 편집자 인턴', '영업 인턴']
    const picked = pickListings(
      '영상 편집',
      [titles.map((title, index) => listing({ url: `https://a.example/${index}`, title }))],
      TODAY,
    )

    expect(picked.map((posting) => posting.title)).toEqual(['영상 편집 인턴', '유튜브 편집자 인턴'])
  })

  it('분야에 인턴을 같이 적어도 인턴이라는 말만으로 고르지는 않는다', () => {
    const picked = pickListings(
      '마케팅 인턴',
      [[listing({ url: 'https://a.example/1', title: '영업 인턴' }), listing({ url: 'https://a.example/2' })]],
      TODAY,
    )

    expect(picked.map((posting) => posting.url)).toEqual(['https://a.example/2'])
  })

  it('띄어쓰기를 다르게 적어도 자주 찾는 분야로 알아본다', () => {
    const picked = pickListings('데이터분석', [[listing({ url: 'https://a.example/1', title: 'Data Analyst 인턴' })]], TODAY)

    expect(picked).toHaveLength(1)
  })

  it('마감이 지난 공고는 빼고 오늘 마감인 공고는 남긴다', () => {
    const picked = pickListings(
      '마케팅',
      [
        [
          listing({ url: 'https://a.example/1', deadline: '2026-12-09' }),
          listing({ url: 'https://a.example/2', deadline: '2026-12-10' }),
        ],
      ],
      TODAY,
    )

    expect(picked.map((posting) => posting.url)).toEqual(['https://a.example/2'])
  })

  it(`한 사이트에서 ${PER_SITE}개까지만 고르고 사이트 순서를 지킨다`, () => {
    const many = (site: string) =>
      Array.from({ length: PER_SITE + 3 }, (_, index) => listing({ url: `https://${site}.example/${index}` }))
    const picked = pickListings('마케팅', [many('a'), many('b')], TODAY)

    expect(picked).toHaveLength(PER_SITE * 2)
    expect(picked[0].url).toBe('https://a.example/0')
    expect(picked[PER_SITE].url).toBe('https://b.example/0')
  })

  it('같은 회사의 공고는 표기가 달라도 먼저 나온 것 하나만 고른다', () => {
    const picked = pickListings(
      '마케팅',
      [
        [listing({ url: 'https://a.example/1', company: '(주)가상뷰티' })],
        [
          listing({ url: 'https://b.example/1', company: '㈜가상뷰티' }),
          listing({ url: 'https://b.example/2', company: '가상 뷰티 주식회사' }),
          listing({ url: 'https://b.example/3', company: '다른회사' }),
        ],
      ],
      TODAY,
    )

    expect(picked.map((posting) => posting.url)).toEqual(['https://a.example/1', 'https://b.example/3'])
  })

  it('분야가 비어 있거나 인턴뿐이면 아무것도 고르지 않는다', () => {
    const sites = [[listing({ url: 'https://a.example/1' })]]

    expect(pickListings('  ', sites, TODAY)).toEqual([])
    expect(pickListings('인턴', sites, TODAY)).toEqual([])
  })
})
