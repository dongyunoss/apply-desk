import { describe, expect, it } from 'vitest'
import { DIRECT_TITLE, postingFromLink } from './directLink.ts'
import { canEmbed } from './sources.ts'

const made = (input: string, name?: string) => {
  const result = postingFromLink(input, name)
  if (!result.ok) throw new Error(`열 수 없다고 함: ${result.problem}`)
  return result.posting
}
const refused = (input: string) => {
  const result = postingFromLink(input)
  if (result.ok) throw new Error(`열 수 있다고 함: ${result.posting.url}`)
  return result.problem
}

describe('postingFromLink: 넣은 링크를 공고로 만들기', () => {
  it('세 사이트의 링크는 사이트 이름을 회사 자리에 두고, 앱 안에 열 수 있는 공고가 된다', () => {
    const posting = made('https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=900001')
    expect(posting).toEqual({
      url: 'https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=900001',
      company: '사람인',
      title: `${DIRECT_TITLE} /zf_user/jobs/relay/view?rec_idx=900001`,
      deadline: null,
      fields: [],
    })
    expect(canEmbed(posting.url)).toBe(true)
  })

  it('적은 이름이 있으면 제목으로 쓴다', () => {
    expect(made('https://www.jobkorea.co.kr/Recruit/GI_Read/1', '  가상회사 마케팅 인턴 ').title).toBe('가상회사 마케팅 인턴')
  })

  it('앞뒤 공백을 떼고, http(s)://를 빼고 적은 주소에는 https://를 붙인다', () => {
    expect(made('  linkareer.com/activity/1\n').url).toBe('https://linkareer.com/activity/1')
    expect(made('www.saramin.co.kr:443/zf_user/auth').url).toBe('https://www.saramin.co.kr/zf_user/auth')
  })

  it('세 사이트의 http 주소는 앱 안에 열 수 있게 https로 바꾼다', () => {
    const posting = made('http://m.saramin.co.kr/job-search/view?rec_idx=2')
    expect(posting.url).toBe('https://m.saramin.co.kr/job-search/view?rec_idx=2')
    expect(canEmbed(posting.url)).toBe(true)
  })

  it('다른 사이트의 링크도 공고로 만들되, 사이트 주소를 회사 자리에 두고 앱 안에는 열지 않는다', () => {
    const posting = made('https://www.example.com/careers/apply/12')
    expect(posting.company).toBe('example.com')
    expect(canEmbed(posting.url)).toBe(false)
    expect(made('http://careers.example.org/').url).toBe('http://careers.example.org/')
  })

  it('링크의 뒷부분이 없으면 제목은 앞머리뿐이고, 길면 줄인다', () => {
    expect(made('https://linkareer.com').title).toBe(DIRECT_TITLE)
    const long = made(`https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=1&${'a=1&'.repeat(30)}`)
    expect(long.title.length).toBeLessThanOrEqual(DIRECT_TITLE.length + 1 + 48 + 1)
    expect(long.title.endsWith('…')).toBe(true)
  })

  it('비었거나 빈칸이 든 글은 열지 않는다', () => {
    expect(refused('   ')).toBe('링크를 넣어 주세요.')
    expect(refused('사람인 마케팅 인턴')).toContain('빈칸')
  })

  it('웹 주소가 아닌 것은 열지 않는다', () => {
    for (const input of ['javascript:alert(1)', 'data:text/html,<p>x</p>', 'file:///etc/passwd', 'mailto:someone@example.com', 'chrome://extensions']) {
      expect(refused(input)).toBe('http나 https로 시작하는 웹 주소만 열 수 있습니다.')
    }
    expect(refused('javascript:1')).toContain('알아볼 수 없습니다')
  })

  it('사이트 주소가 없거나 아이디·비밀번호가 든 링크는 열지 않는다', () => {
    expect(refused('https://saramin')).toContain('알아볼 수 없습니다')
    expect(refused('https://')).toContain('알아볼 수 없습니다')
    expect(refused('https://user:pw@www.saramin.co.kr/')).toBe('아이디나 비밀번호가 들어 있는 링크는 열지 않습니다.')
  })

  it('세 사이트 이름을 흉내 낸 다른 사이트는 세 사이트로 보지 않는다', () => {
    const posting = made('https://www.saramin.co.kr.example.com/login')
    expect(posting.company).toBe('saramin.co.kr.example.com')
    expect(canEmbed(posting.url)).toBe(false)
  })
})
