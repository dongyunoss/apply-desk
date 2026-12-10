// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { agentOnPage, type PageSnapshot, type PageStep, type StepResult, type ValuePart } from './pageAgent.ts'

/** 내 정보의 내용. 모두 가상의 값이다. */
const VALUES = {
  성명: '김가상',
  연락처: '010-1234-5678',
  이메일: 'gasang@example.com',
  생년월일: '1999-03-05',
  학교: '가상대학교',
  성별: '여',
  졸업: '2025.02',
}

async function look(secrets: string[] = Object.values(VALUES)): Promise<PageSnapshot> {
  const answer = await agentOnPage({ kind: 'look', secrets })
  if (answer.kind !== 'look') throw new Error('양식을 읽은 답이 아닙니다')
  return answer.page
}

/** 일을 시키고, 시킨 순서대로 결과를 돌려준다. 이 페이지가 하지 않은 일은 undefined다. */
async function act(steps: PageStep[], values: Record<string, string> = VALUES): Promise<Array<StepResult | undefined>> {
  const answer = await agentOnPage({ kind: 'act', steps, values, settleMs: 0 })
  if (answer.kind !== 'act') throw new Error('일을 한 답이 아닙니다')
  return steps.map((_, index) => answer.results.find((entry) => entry.index === index)?.result)
}

/** 양식을 화면에 놓고 읽는다. */
async function page(html: string): Promise<PageSnapshot> {
  document.body.innerHTML = html
  return look()
}

const input = (id: string) => document.getElementById(id) as HTMLInputElement
const fieldId = (snapshot: PageSnapshot, label: string, nth = 0) => {
  const found = snapshot.fields.filter((field) => field.label === label)[nth]
  if (found === undefined) throw new Error(`"${label}" 칸이 없습니다`)
  return found.id
}
const fill = (id: string, item: string, part: ValuePart = 'whole'): PageStep => ({
  do: 'fill',
  id,
  item,
  part,
})

beforeEach(() => {
  document.body.innerHTML = ''
  // 페이지가 새로 열린 것처럼, 확장 프로그램이 페이지에 남겨 둔 것을 지운다.
  delete (globalThis as { __applyDeskAgent?: unknown }).__applyDeskAgent
})

describe('agentOnPage look: 양식 읽기', () => {
  it('칸의 이름을 label, aria-label, 가까이 적힌 글에서 찾는다', async () => {
    const snapshot = await page(`
      <label for="a">이름</label><input id="a">
      <label>휴대폰 번호 <input id="b" type="tel"></label>
      <input id="c" aria-label="이메일 주소" type="email">
      <table><tr><th>최종 학교</th><td><input id="d"></td></tr></table>
      <dl><dt>전공</dt><dd><input id="e" placeholder="전공을 입력하세요" name="major" maxlength="30"></dd></dl>
    `)
    expect(snapshot.fields.map((field) => field.label)).toEqual(['이름', '휴대폰 번호', '이메일 주소', '최종 학교', '전공'])
    expect(snapshot.fields[1].inputType).toBe('tel')
    expect(snapshot.fields[4]).toMatchObject({
      kind: 'text',
      placeholder: '전공을 입력하세요',
      name: 'major',
      maxLength: 30,
      filled: false,
    })
  })

  it('나눠 적는 칸은 같은 이름으로 읽히고, 칸마다 붙은 이름이 있으면 묶음 이름을 따로 준다', async () => {
    const snapshot = await page(`
      <table>
        <tr><th>휴대폰</th><td><input id="p1" maxlength="3"> - <input id="p2" maxlength="4"> - <input id="p3" maxlength="4"></td></tr>
        <tr><th>생년월일</th><td>
          <select id="y" title="년"><option>선택</option><option>1999년</option></select>
          <input id="m" aria-label="월">
        </td></tr>
      </table>
    `)
    expect(snapshot.fields.slice(0, 3).map((field) => [field.label, field.maxLength])).toEqual([
      ['휴대폰', 3],
      ['휴대폰', 4],
      ['휴대폰', 4],
    ])
    expect(snapshot.fields[3]).toMatchObject({ kind: 'select', label: '년', group: '생년월일', options: ['선택', '1999년'] })
    expect(snapshot.fields[4]).toMatchObject({ label: '월', group: '생년월일' })
  })

  it('비밀번호, 파일, 체크박스, 숨긴 칸, 보이지 않는 칸, 쓸 수 없는 칸은 읽지 않는다', async () => {
    const snapshot = await page(`
      <label>이름 <input id="ok"></label>
      <label>비밀번호 <input type="password"></label>
      <label>이력서 파일 <input type="file"></label>
      <label><input type="checkbox"> 개인정보 수집에 동의</label>
      <input type="hidden" name="token" value="t">
      <div style="display:none"><label>숨은 칸 <input></label></div>
      <label>잠긴 칸 <input disabled></label>
      <input type="submit" value="제출">
    `)
    expect(snapshot.fields.map((field) => field.label)).toEqual(['이름'])
  })

  it('칸에 들어 있는 내용은 담지 않고, 내용이 있는지만 알린다', async () => {
    const snapshot = await page(`
      <label>이름 <input id="a" value="이미적은이름"></label>
      <label>소개 <textarea id="b">이미 적은 소개</textarea></label>
      <label>학력 <select id="c"><option>선택</option><option selected>대학교 졸업</option></select></label>
      <label>메모 <input id="d"></label>
    `)
    expect(snapshot.fields.map((field) => field.filled)).toEqual([true, true, true, false])
    expect(JSON.stringify(snapshot)).not.toContain('이미적은이름')
    expect(JSON.stringify(snapshot)).not.toContain('이미 적은 소개')
  })

  it('선택지가 많은 select는 앞의 몇 개와 전체 개수만 담는다', async () => {
    const options = Array.from({ length: 60 }, (_, index) => `<option>${1960 + index}년</option>`).join('')
    const snapshot = await page(`<label>출생 연도 <select><option>선택</option>${options}</select></label>`)
    expect(snapshot.fields[0].options).toHaveLength(12)
    expect(snapshot.fields[0].optionCount).toBe(61)
    expect(snapshot.fields[0].label).toBe('출생 연도')
  })

  it('같은 이름으로 묶인 radio는 선택지를 가진 칸 하나로 읽는다', async () => {
    const snapshot = await page(`
      <div><span>성별</span>
        <label><input type="radio" name="gender" value="M"> 남자</label>
        <label><input type="radio" name="gender" value="F"> 여자</label>
      </div>
      <div><span>병역</span>
        <input type="radio" name="army" id="r1" style="display:none"><label for="r1">군필</label>
        <input type="radio" name="army" id="r2" style="display:none" checked><label for="r2">해당 없음</label>
      </div>
    `)
    expect(snapshot.fields).toHaveLength(2)
    expect(snapshot.fields[0]).toMatchObject({ kind: 'radio', label: '성별', options: ['남자', '여자'], filled: false })
    expect(snapshot.fields[1]).toMatchObject({ kind: 'radio', label: '병역', options: ['군필', '해당 없음'], filled: true })
  })

  it('양식 가까이에 있는, 눌러도 되는 버튼만 선택지를 펼치는 버튼으로 읽는다', async () => {
    const snapshot = await page(`
      <nav><ul><li><a href="#menu">메뉴 펼치기</a></li></ul></nav>
      <form>
        <div><label>이름 <input></label></div>
        <div><button type="button">연도 선택</button></div>
        <div><a href="#">은행 고르기</a></div>
        <div><a href="#bottom">아래로 건너뛰기</a></div>
        <div><a href="/jobs/list">공고 목록</a></div>
        <div><button>암묵적 제출 버튼</button></div>
        <div><button type="button">임시 저장</button></div>
        <div><button type="button">인증번호 확인</button></div>
        <div><button type="button" onclick="document.forms[0].submit()">확인</button></div>
        <div><input type="submit" value="지원하기"></div>
      </form>
      <p id="bottom">끝</p>
    `)
    expect(snapshot.openers.map((opener) => opener.text)).toEqual(['연도 선택', '은행 고르기'])
  })

  it('내 정보의 내용이 적힌 글은 읽은 결과에 담지 않는다', async () => {
    document.body.innerHTML = `
      <form>
        <p>김가상 님의 지원서</p><input id="a">
        <div><label>이메일 <input id="b"></label></div>
        <div><button type="button">gasang@example.com 으로 받기</button></div>
        <div><button type="button">날짜 고르기</button></div>
      </form>
    `
    document.title = '김가상 님의 지원서'
    const snapshot = await look()
    expect(JSON.stringify(snapshot)).not.toContain('김가상')
    expect(JSON.stringify(snapshot)).not.toContain('gasang')
    expect(snapshot.title).toBe('')
    expect(snapshot.fields.map((field) => field.label)).toEqual(['', '이메일'])
    expect(snapshot.openers.map((opener) => opener.text)).toEqual(['날짜 고르기'])
  })

  it('다시 읽어도 같은 칸은 같은 id이고, 버튼의 글은 처음 읽은 것을 쓴다', async () => {
    const first = await page(`
      <form><label>이름 <input id="a"></label><div><button type="button" id="o">연도 선택</button></div></form>
    `)
    // 사용자가 고른 내용이 버튼에 나타나도 그 글은 읽지 않는다.
    document.getElementById('o')!.textContent = '1999년'
    const second = await look()
    expect(second.fields[0].id).toBe(first.fields[0].id)
    expect(second.openers).toEqual(first.openers)
    expect(second.openers[0].text).toBe('연도 선택')
  })
})

describe('agentOnPage act: 칸 채우기', () => {
  it('글 칸에 내용을 넣고, 화면 라이브러리가 알아차리도록 입력 이벤트를 보낸다', async () => {
    const snapshot = await page('<label>이름 <input id="a"></label><label>소개 <textarea id="b"></textarea></label>')
    const heard: string[] = []
    input('a').addEventListener('input', () => heard.push('input'))
    input('a').addEventListener('change', () => heard.push('change'))

    const results = await act([fill(fieldId(snapshot, '이름'), '성명'), fill(fieldId(snapshot, '소개'), '학교')])

    expect(results).toEqual([{ ok: true }, { ok: true }])
    expect(input('a').value).toBe('김가상')
    expect(input('b').value).toBe('가상대학교')
    expect(heard).toEqual(['input', 'change'])
  })

  it('이미 내용이 있는 칸, 쓸 수 없는 칸, 내용이 더 긴 칸에는 넣지 않고 이유를 알린다', async () => {
    const snapshot = await page(`
      <label>이름 <input id="a" value="먼저 적은 이름"></label>
      <label>연락처 <input id="b" readonly></label>
      <label>이메일 <input id="c" maxlength="5"></label>
    `)
    const results = await act([
      fill(fieldId(snapshot, '이름'), '성명'),
      fill(fieldId(snapshot, '연락처'), '연락처'),
      fill(fieldId(snapshot, '이메일'), '이메일'),
    ])
    expect(results).toEqual([
      { ok: false, reason: 'already-filled' },
      { ok: false, reason: 'read-only' },
      { ok: false, reason: 'too-long' },
    ])
    expect([input('a').value, input('b').value, input('c').value]).toEqual(['먼저 적은 이름', '', ''])
  })

  it('날짜, 전화번호, 이메일을 나눠 적는 칸에 부분만 넣는다', async () => {
    const snapshot = await page(`
      <input id="y" aria-label="연"><input id="m" aria-label="월"><input id="d" aria-label="일">
      <input id="p1" aria-label="앞"><input id="p2" aria-label="가운데"><input id="p3" aria-label="끝">
      <input id="e1" aria-label="아이디"><input id="e2" aria-label="도메인">
    `)
    const id = (label: string) => fieldId(snapshot, label)
    const results = await act([
      fill(id('연'), '생년월일', 'year'),
      fill(id('월'), '생년월일', 'month'),
      fill(id('일'), '생년월일', 'day'),
      fill(id('앞'), '연락처', 'phone_1'),
      fill(id('가운데'), '연락처', 'phone_2'),
      fill(id('끝'), '연락처', 'phone_3'),
      fill(id('아이디'), '이메일', 'email_id'),
      fill(id('도메인'), '이메일', 'email_domain'),
    ])
    expect(results.every((result) => result?.ok)).toBe(true)
    expect(['y', 'm', 'd', 'p1', 'p2', 'p3', 'e1', 'e2'].map((key) => input(key).value)).toEqual([
      '1999',
      '03',
      '05',
      '010',
      '1234',
      '5678',
      'gasang',
      'example.com',
    ])
  })

  it('한 칸에 적는 날짜와 전화번호를 칸이 받는 모양으로 넣는다', async () => {
    const snapshot = await page(`
      <input id="a" aria-label="하나"><input id="b" aria-label="둘"><input id="c" aria-label="셋"><input id="d" aria-label="넷">
      <input id="e" aria-label="다섯"><input id="f" aria-label="여섯">
      <input id="g" aria-label="달력" type="date"><input id="h" aria-label="졸업 연월" type="month">
    `)
    const id = (label: string) => fieldId(snapshot, label)
    await act([
      fill(id('하나'), '생년월일', 'date_iso'),
      fill(id('둘'), '생년월일', 'date_dots'),
      fill(id('셋'), '생년월일', 'date_compact'),
      fill(id('넷'), '생년월일', 'date_short'),
      fill(id('다섯'), '연락처', 'phone_digits'),
      fill(id('여섯'), '연락처', 'phone_dashed'),
      // 날짜 칸은 어떤 부분을 시켜도 브라우저가 받는 모양으로 넣는다.
      fill(id('달력'), '생년월일', 'whole'),
      fill(id('졸업 연월'), '졸업', 'whole'),
    ])
    expect(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((key) => input(key).value)).toEqual([
      '1999-03-05',
      '1999.03.05',
      '19990305',
      '990305',
      '01012345678',
      '010-1234-5678',
      '1999-03-05',
      '2025-02',
    ])
  })

  it('내용이 그런 모양이 아니면 넣지 않는다', async () => {
    const snapshot = await page('<input id="a" aria-label="연"><input id="b" aria-label="일"><input id="c" aria-label="앞">')
    const results = await act([
      fill(fieldId(snapshot, '연'), '성명', 'year'),
      // 연월만 있는 내용에는 일이 없다.
      fill(fieldId(snapshot, '일'), '졸업', 'day'),
      fill(fieldId(snapshot, '앞'), '이메일', 'phone_1'),
    ])
    expect(results).toEqual(Array(3).fill({ ok: false, reason: 'value-has-no-such-part' }))
    expect([input('a').value, input('b').value, input('c').value]).toEqual(['', '', ''])
  })

  it('select는 내용과 맞는 선택지를 고른다', async () => {
    const snapshot = await page(`
      <label>연 <select id="y"><option value="">선택</option><option value="a">1998년</option><option value="b">1999년</option></select></label>
      <label>월 <select id="m"><option value="">선택</option><option>1월</option><option>3월</option><option>13월</option></select></label>
      <label>통신사 앞자리 <select id="p"><option>선택</option><option>010</option><option>011</option></select></label>
      <label>학교 <select id="s"><option>선택</option><option>가상대학교(서울)</option><option>다른대학교</option></select></label>
    `)
    const changed: string[] = []
    document.getElementById('y')!.addEventListener('change', () => changed.push('y'))

    const results = await act([
      fill(fieldId(snapshot, '연'), '생년월일', 'year'),
      fill(fieldId(snapshot, '월'), '생년월일', 'month'),
      fill(fieldId(snapshot, '통신사 앞자리'), '연락처', 'phone_1'),
      fill(fieldId(snapshot, '학교'), '학교'),
    ])

    expect(results).toEqual(Array(4).fill({ ok: true }))
    const chosen = (key: string) => {
      const select = document.getElementById(key) as HTMLSelectElement
      return select.options[select.selectedIndex].text
    }
    expect(['y', 'm', 'p', 's'].map(chosen)).toEqual(['1999년', '3월', '010', '가상대학교(서울)'])
    expect(changed).toEqual(['y'])
  })

  it('맞는 선택지가 없거나 여럿이면 고르지 않고, 이미 고른 select는 건드리지 않는다', async () => {
    const snapshot = await page(`
      <label>연 <select id="y"><option>선택</option><option>2001년</option></select></label>
      <label>학교 <select id="s"><option>선택</option><option>가상대학교 본교</option><option>가상대학교 분교</option></select></label>
      <label>월 <select id="m"><option>선택</option><option selected>7월</option><option>3월</option></select></label>
    `)
    const results = await act([
      fill(fieldId(snapshot, '연'), '생년월일', 'year'),
      fill(fieldId(snapshot, '학교'), '학교'),
      fill(fieldId(snapshot, '월'), '생년월일', 'month'),
    ])
    expect(results).toEqual([
      { ok: false, reason: 'no-matching-option' },
      { ok: false, reason: 'ambiguous-option' },
      { ok: false, reason: 'already-filled' },
    ])
    expect((document.getElementById('m') as HTMLSelectElement).selectedIndex).toBe(1)
  })

  it('radio는 내용과 맞는 선택지를 누르고, 이미 고른 묶음은 건드리지 않는다', async () => {
    const snapshot = await page(`
      <div><span>성별</span>
        <label><input type="radio" name="gender" id="g1"> 남자</label>
        <label><input type="radio" name="gender" id="g2"> 여자</label>
      </div>
      <div><span>병역</span>
        <label><input type="radio" name="army" id="a1" checked> 군필</label>
        <label><input type="radio" name="army" id="a2"> 여</label>
      </div>
    `)
    const results = await act([fill(fieldId(snapshot, '성별'), '성별'), fill(fieldId(snapshot, '병역'), '성별')])
    expect(results).toEqual([{ ok: true }, { ok: false, reason: 'already-filled' }])
    expect([input('g1').checked, input('g2').checked, input('a1').checked, input('a2').checked]).toEqual([
      false,
      true,
      true,
      false,
    ])
  })

  it('선택지가 내 정보의 내용과 똑같아도 선택지 목록에서 빼지 않고, 그 선택지를 고른다', async () => {
    const values = { 성별: '여자', 학교: '가상대학교' }
    document.body.innerHTML = `
      <div><span>성별</span>
        <label><input type="radio" name="gender" id="g1"> 남자</label>
        <label><input type="radio" name="gender" id="g2"> 여자</label>
      </div>
      <label>학교 <select id="s"><option>선택</option><option>가상대학교</option><option>다른대학교</option></select></label>
    `
    const snapshot = await look(Object.values(values))
    expect(snapshot.fields.map((field) => field.options)).toEqual([
      ['남자', '여자'],
      ['선택', '가상대학교', '다른대학교'],
    ])

    const results = await act([fill(fieldId(snapshot, '성별'), '성별'), fill(fieldId(snapshot, '학교'), '학교')], values)

    expect(results).toEqual([{ ok: true }, { ok: true }])
    expect(input('g2').checked).toBe(true)
    expect((document.getElementById('s') as HTMLSelectElement).selectedIndex).toBe(1)
  })

  it('내 정보에 없는 항목과 이 페이지에서 읽지 않은 칸은 채우지 않는다', async () => {
    const snapshot = await page('<label>이름 <input id="a"></label>')
    const results = await act([
      fill(fieldId(snapshot, '이름'), '주소'),
      // 같은 화면에 열린 다른 페이지의 칸. 그 페이지가 할 일이라 결과도 내지 않는다.
      fill('zzzz-1', '성명'),
      fill(fieldId(snapshot, '이름').replace(/\d+$/, '999'), '성명'),
    ])
    expect(results).toEqual([{ ok: false, reason: 'no-such-item' }, undefined, { ok: false, reason: 'unknown-id' }])
    expect(input('a').value).toBe('')
  })

  it('한 일의 결과에 넣은 내용을 담지 않는다', async () => {
    const snapshot = await page(`
      <label>이름 <input></label>
      <label>연 <select><option>선택</option><option>1999년</option></select></label>
    `)
    const answer = await agentOnPage({
      kind: 'act',
      steps: [fill(fieldId(snapshot, '이름'), '성명'), fill(fieldId(snapshot, '연'), '생년월일', 'year')],
      values: VALUES,
      settleMs: 0,
    })
    expect(JSON.stringify(answer)).not.toContain('김가상')
    expect(JSON.stringify(answer)).not.toContain('1999')
  })
})

describe('agentOnPage act: 눌러서 고르기', () => {
  /** 버튼을 누르면 연도 목록이 펼쳐지고, 연도를 누르면 숨은 칸에 값이 들어가는 양식 */
  const dropdown = `
    <form>
      <div><label>이름 <input id="a"></label></div>
      <div>
        <button type="button" id="open">출생 연도 선택</button>
        <input type="hidden" id="year">
        <ul id="list" hidden>
          <li><a href="#">1998년</a></li>
          <li><a href="#">1999년</a></li>
          <li><a href="#">2000년</a></li>
        </ul>
      </div>
    </form>
  `
  const wire = () => {
    const list = document.getElementById('list')!
    document.getElementById('open')!.addEventListener('click', () => list.removeAttribute('hidden'))
    for (const link of list.querySelectorAll('a')) {
      link.addEventListener('click', () => {
        input('year').value = link.textContent ?? ''
        list.setAttribute('hidden', '')
      })
    }
  }

  it('버튼을 눌러 새로 나타난 선택지를 돌려주고, 내용과 맞는 선택지를 고른다', async () => {
    const snapshot = await page(dropdown)
    wire()
    const opener = snapshot.openers[0]
    expect(opener.text).toBe('출생 연도 선택')

    const [opened] = await act([{ do: 'click', id: opener.id }])
    expect(opened).toMatchObject({ ok: true })
    expect((opened as { choices: Array<{ text: string }> }).choices.map((choice) => choice.text)).toEqual([
      '1998년',
      '1999년',
      '2000년',
    ])

    const [picked] = await act([{ do: 'pick', id: opener.id, item: '생년월일', part: 'year' }])
    // 무엇을 골랐는지는 결과에 담지 않는다.
    expect(picked).toEqual({ ok: true })
    expect(input('year').value).toBe('1999년')
  })

  it('펼쳐진 선택지를 id로 직접 누를 수도 있다', async () => {
    const snapshot = await page(dropdown)
    wire()
    const [opened] = await act([{ do: 'click', id: snapshot.openers[0].id }])
    const choices = (opened as { choices: Array<{ id: string; text: string }> }).choices

    const [clicked] = await act([{ do: 'click', id: choices[2].id }])

    expect(clicked).toMatchObject({ ok: true })
    expect(input('year').value).toBe('2000년')
  })

  it('선택지가 펼쳐져 있지 않거나 맞는 선택지가 없으면 고르지 않는다', async () => {
    const snapshot = await page(dropdown)
    wire()
    const opener = snapshot.openers[0].id
    expect(await act([{ do: 'pick', id: opener, item: '생년월일', part: 'year' }])).toEqual([
      { ok: false, reason: 'no-open-list' },
    ])

    await act([{ do: 'click', id: opener }])
    expect(await act([{ do: 'pick', id: opener, item: '졸업', part: 'year' }])).toEqual([
      { ok: false, reason: 'no-matching-option' },
    ])
    expect(input('year').value).toBe('')
  })

  it('읽을 때는 눌러도 되던 것이 제출 버튼이나 링크, 제출·저장 같은 말이 적힌 것으로 바뀌면 누르지 않는다', async () => {
    const snapshot = await page(`
      <form>
        <label>이름 <input id="a"></label>
        <div><button type="button" id="b1">하나 고르기</button></div>
        <div><button type="button" id="b2">둘 고르기</button></div>
        <div><a href="#" id="b3">셋 고르기</a></div>
        <div><button type="button" id="b4">넷 고르기</button></div>
      </form>
    `)
    let clicks = 0
    for (const element of document.querySelectorAll('button, a')) element.addEventListener('click', () => clicks++)
    expect(snapshot.openers).toHaveLength(4)

    document.getElementById('b1')!.textContent = '지원서 제출'
    document.getElementById('b2')!.setAttribute('type', 'submit')
    document.getElementById('b3')!.setAttribute('href', '/apply/next')
    const results = await act(snapshot.openers.map((opener): PageStep => ({ do: 'click', id: opener.id })))

    expect(results.slice(0, 3)).toEqual([
      { ok: false, reason: 'blocked-word' },
      { ok: false, reason: 'not-allowed' },
      { ok: false, reason: 'link' },
    ])
    expect(results[3]).toMatchObject({ ok: true })
    expect(clicks).toBe(1)
  })

  it('누른 것이 양식을 제출하려 하면 막고 실패로 알린다', async () => {
    const snapshot = await page(`
      <form id="f"><label>이름 <input id="a"></label><div><button type="button" id="b">연도 선택</button></div></form>
    `)
    const form = document.getElementById('f') as HTMLFormElement
    let submitted = false
    // 양식이 실제로 제출되는지는 submit 이벤트가 막히지 않고 끝까지 가는지로 본다.
    form.addEventListener('submit', (event) => {
      submitted = !event.defaultPrevented
    })
    document.getElementById('b')!.addEventListener('click', () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    const results = await act([{ do: 'click', id: snapshot.openers[0].id }])

    expect(results).toEqual([{ ok: false, reason: 'tried-to-submit' }])
    expect(submitted).toBe(false)
  })

  it('직접 적을 수 없는 칸은 눌러서 선택지를 펼칠 수 있다', async () => {
    const snapshot = await page(`
      <form><label>입학일 <input id="a" readonly></label><table id="cal" hidden><tr><td>4</td><td>5</td></tr></table></form>
    `)
    input('a').addEventListener('click', () => document.getElementById('cal')!.removeAttribute('hidden'))
    for (const cell of document.querySelectorAll('td')) {
      cell.addEventListener('click', () => (input('a').value = `골랐음:${cell.textContent}`))
    }
    expect(snapshot.fields[0]).toMatchObject({ label: '입학일', readOnly: true })

    const field = snapshot.fields[0].id
    const [opened] = await act([{ do: 'click', id: field }])
    expect((opened as { choices: Array<{ text: string }> }).choices.map((choice) => choice.text)).toEqual(['4', '5'])
    const [picked] = await act([{ do: 'pick', id: field, item: '생년월일', part: 'day' }])

    expect(picked).toEqual({ ok: true })
    expect(input('a').value).toBe('골랐음:5')
  })
})

describe('agentOnPage: 페이지에 알리기', () => {
  it('방금 채운 칸이 있는 페이지에만 한 번 알림을 띄운다', async () => {
    const snapshot = await page('<label>이름 <input id="name"></label>')
    const tell = () => agentOnPage({ kind: 'tell', text: 'apply-desk 자동입력: 성명 항목을 채웠습니다.' })

    expect(await tell()).toEqual({ kind: 'tell', shown: false })
    expect(document.getElementById('apply-desk-note')).toBeNull()

    await act([fill(fieldId(snapshot, '이름'), '성명')])
    expect(await tell()).toEqual({ kind: 'tell', shown: true })
    const note = document.getElementById('apply-desk-note')
    expect(note?.textContent).toBe('apply-desk 자동입력: 성명 항목을 채웠습니다.')
    expect(note?.getAttribute('role')).toBe('status')

    // 같은 일로 두 번 알리지 않는다.
    expect(await tell()).toEqual({ kind: 'tell', shown: false })
  })

  it('알림은 양식의 칸이나 버튼으로 읽히지 않는다', async () => {
    const snapshot = await page('<form><label>이름 <input id="name"></label></form>')
    await act([fill(fieldId(snapshot, '이름'), '성명')])
    await agentOnPage({ kind: 'tell', text: '채웠습니다' })
    const again = await look()
    expect(again.fields).toHaveLength(1)
    expect(again.openers).toHaveLength(0)
  })
})
