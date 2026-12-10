// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildAutofillBookmarklet, buildAutofillEntries } from './autofillBookmarklet.ts'
import { fillFormOnPage } from './autofillPage.ts'
import type { ProfileItem } from './profile.ts'

const profile: ProfileItem[] = [
  { id: 'name', label: '성명', type: 'short', value: '김가상' },
  { id: 'phone', label: '연락처', type: 'short', value: '010-0000-0000' },
  { id: 'email', label: '이메일', type: 'short', value: 'gasang@example.com' },
  { id: 'school', label: '학교', type: 'short', value: '' },
  { id: 'a', label: '지원동기', type: 'long', value: '배우고 싶습니다.\n둘째 줄' },
]
const entries = buildAutofillEntries(profile)

/** 양식을 화면에 놓고 자동입력을 한 뒤, id로 칸의 값을 읽는 함수를 돌려준다. */
function fill(html: string) {
  document.body.innerHTML = html
  fillFormOnPage(entries)
  return (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement).value
}

const notice = () => document.querySelector('[role=status]')?.textContent

afterEach(() => {
  document.body.innerHTML = ''
})

describe('fillFormOnPage: 칸 이름을 찾는 방식', () => {
  it('label의 for로 이어진 칸', () => {
    const value = fill('<label for="f1">이름</label><input id="f1">')
    expect(value('f1')).toBe('김가상')
  })

  it('label로 감싼 칸', () => {
    const value = fill('<label>연락처 <input id="f1" type="tel"></label>')
    expect(value('f1')).toBe('010-0000-0000')
  })

  it('표로 짠 양식의 제목 칸', () => {
    const value = fill(`<table>
      <tr><th>성명</th><td><input id="f1" name="userNm"></td></tr>
      <tr><td>E-mail</td><td><input id="f2" type="email"></td></tr>
    </table>`)
    expect(value('f1')).toBe('김가상')
    expect(value('f2')).toBe('gasang@example.com')
  })

  it('dt와 dd로 짠 양식', () => {
    const value = fill('<dl><dt>휴대폰</dt><dd><input id="f1"></dd></dl>')
    expect(value('f1')).toBe('010-0000-0000')
  })

  it('placeholder, aria-label, name', () => {
    const value = fill(
      '<input id="f1" placeholder="이름"><input id="f2" aria-label="연락처"><input id="f3" name="email">',
    )
    expect(value('f1')).toBe('김가상')
    expect(value('f2')).toBe('010-0000-0000')
    expect(value('f3')).toBe('gasang@example.com')
  })

  it('aria-labelledby로 이어진 칸', () => {
    const value = fill('<span id="t1">지원동기</span><textarea id="f1" aria-labelledby="t1"></textarea>')
    expect(value('f1')).toBe('배우고 싶습니다.\n둘째 줄')
  })

  it('이름이 칸 바로 앞이나 앞 묶음에 놓인 양식', () => {
    const value = fill(`
      <div><span>성명</span><input id="f1"></div>
      <div><div class="title">지원동기</div><div class="input"><textarea id="f2"></textarea></div></div>
    `)
    expect(value('f1')).toBe('김가상')
    expect(value('f2')).toBe('배우고 싶습니다.\n둘째 줄')
  })

  it('필수 표시, 괄호, 뒤에 붙은 말을 떼고 맞춘다', () => {
    const value = fill(`
      <label for="f1">성명 <em>*</em></label><input id="f1">
      <label for="f2">휴대폰 번호 (필수)</label><input id="f2">
      <label for="f3">이메일 주소</label><input id="f3">
      <label for="f4">[필수] 지원 동기 :</label><textarea id="f4"></textarea>
    `)
    expect(value('f1')).toBe('김가상')
    expect(value('f2')).toBe('010-0000-0000')
    expect(value('f3')).toBe('gasang@example.com')
    expect(value('f4')).toBe('배우고 싶습니다.\n둘째 줄')
  })

  it('안내 글로 적힌 이름에서 "입력해 주세요"를 떼고 맞춘다', () => {
    const value = fill('<input id="f1" placeholder="이름을 입력해 주세요"><input id="f2" placeholder="E-mail 입력">')
    expect(value('f1')).toBe('김가상')
    expect(value('f2')).toBe('gasang@example.com')
  })
})

describe('fillFormOnPage: 건드리지 않는 칸', () => {
  it('이미 내용이 있는 칸', () => {
    const value = fill('<label for="f1">이름</label><input id="f1" value="이미 적은 이름">')
    expect(value('f1')).toBe('이미 적은 이름')
  })

  it('이름이 일부만 겹치는 칸', () => {
    const value = fill(`
      <label for="f1">보호자 성명</label><input id="f1">
      <label for="f2">지원동기 및 입사 후 포부</label><textarea id="f2"></textarea>
    `)
    expect(value('f1')).toBe('')
    expect(value('f2')).toBe('')
  })

  it('자기 이름이 따로 있는 칸은 옆 칸의 이름으로 채우지 않는다', () => {
    const value = fill(`
      <div><label for="f1">이름</label><input id="f1" value="이미 적은 이름"></div>
      <div><label for="f2">보호자 성명</label><input id="f2"></div>
      <div><label>지원동기 <textarea id="f3"></textarea></label></div>
      <div><label for="f4">희망 연봉</label><input id="f4" placeholder="이메일"></div>
    `)
    expect(value('f2')).toBe('')
    expect(value('f3')).toBe('배우고 싶습니다.\n둘째 줄')
    expect(value('f4')).toBe('')
  })

  it('한 줄에 제목과 칸이 여러 쌍 있는 표에서는 바로 앞 제목만 본다', () => {
    const value = fill(`<table><tr>
      <th>성명</th><td><input id="f1"></td>
      <th>영문 성명</th><td><input id="f2"></td>
      <th>이메일</th><td><span>*</span><input id="f3"></td>
    </tr></table>`)
    expect(value('f1')).toBe('김가상')
    expect(value('f2')).toBe('')
    expect(value('f3')).toBe('gasang@example.com')
  })

  it('한 이름 아래 칸이 여러 개로 나뉜 묶음', () => {
    const value = fill(`
      <table><tr><th>연락처</th><td><input id="f1"> - <input id="f2"> - <input id="f3"></td></tr></table>
      <div><div>휴대폰</div><div><input id="f4"><input id="f5"></div></div>
    `)
    for (const id of ['f1', 'f2', 'f3', 'f4', 'f5']) expect(value(id)).toBe('')
  })

  it('내용이 칸의 글자 수 제한보다 길면 넣지 않는다', () => {
    const value = fill(`
      <label for="f1">휴대폰</label><input id="f1" maxlength="3">
      <label for="f2">지원동기</label><textarea id="f2" maxlength="10"></textarea>
      <label for="f3">이름</label><input id="f3" maxlength="3">
    `)
    expect(value('f1')).toBe('')
    expect(value('f2')).toBe('')
    expect(value('f3')).toBe('김가상')
  })

  it('같은 이름의 칸이 여러 번 나오면 처음 칸에만 채운다', () => {
    const value = fill(`
      <section><label for="f1">성명</label><input id="f1"></section>
      <section><h2>추천인</h2><label for="f2">성명</label><input id="f2"></section>
    `)
    expect(value('f1')).toBe('김가상')
    expect(value('f2')).toBe('')
  })

  it('내 정보에 내용이 없는 항목의 칸', () => {
    const value = fill('<label for="f1">학교</label><input id="f1">')
    expect(value('f1')).toBe('')
  })

  it('보이지 않는 칸, 쓸 수 없는 칸', () => {
    const value = fill(`
      <input id="f1" type="hidden" name="email">
      <div style="display: none"><input id="f2" aria-label="이름"></div>
      <input id="f3" aria-label="이름" hidden>
      <input id="f4" aria-label="이름" disabled>
      <input id="f5" aria-label="이름" readonly>
    `)
    for (const id of ['f1', 'f2', 'f3', 'f4', 'f5']) expect(value(id)).toBe('')
  })

  it('글을 적는 칸이 아닌 것', () => {
    const value = fill(`
      <input id="f1" type="password" aria-label="이름">
      <input id="f2" type="checkbox" aria-label="이름">
      <input id="f3" type="file" aria-label="이름">
    `)
    expect(value('f1')).toBe('')
    expect((document.getElementById('f2') as HTMLInputElement).checked).toBe(false)
    expect(value('f3')).toBe('')
  })
})

describe('fillFormOnPage: 채운 뒤', () => {
  it('화면 라이브러리가 알아차리도록 input과 change 이벤트를 보낸다', () => {
    document.body.innerHTML = '<label for="f1">이름</label><input id="f1">'
    const seen: string[] = []
    const field = document.getElementById('f1')!
    field.addEventListener('input', () => seen.push('input'))
    field.addEventListener('change', () => seen.push('change'))

    fillFormOnPage(entries)

    expect(seen).toEqual(['input', 'change'])
  })

  it('제출하지 않는다', () => {
    document.body.innerHTML = '<form id="form"><label for="f1">이름</label><input id="f1"><button>제출</button></form>'
    const submitted = vi.fn()
    document.getElementById('form')!.addEventListener('submit', submitted)

    fillFormOnPage(entries)

    expect(submitted).not.toHaveBeenCalled()
  })

  it('채운 항목을 화면에 알린다', () => {
    fill('<label for="f1">이름</label><input id="f1"><label for="f2">메일</label><input id="f2">')
    expect(notice()).toBe(
      'apply-desk 자동입력: 성명, 이메일 항목을 채웠습니다. 내용을 확인한 뒤 직접 제출하세요.',
    )
  })

  it('맞는 칸이 없으면 없다고 알린다', () => {
    fill('<label for="f1">희망 연봉</label><input id="f1">')
    expect(notice()).toBe('apply-desk 자동입력: 이름이 맞는 빈 칸을 찾지 못했습니다.')
  })
})

describe('buildAutofillBookmarklet', () => {
  it('주소에 담긴 코드만으로 양식을 채운다', () => {
    const href = buildAutofillBookmarklet(profile)
    expect(href.startsWith('javascript:')).toBe(true)

    document.body.innerHTML = '<label for="f1">이름</label><input id="f1"><label for="f2">지원동기</label><textarea id="f2"></textarea>'
    // 브라우저가 즐겨찾기를 누를 때처럼, 주소를 풀어 이 모듈의 변수가 보이지 않는 곳에서 실행한다.
    new Function(decodeURIComponent(href.slice('javascript:'.length)))()

    expect((document.getElementById('f1') as HTMLInputElement).value).toBe('김가상')
    expect((document.getElementById('f2') as HTMLTextAreaElement).value).toBe('배우고 싶습니다.\n둘째 줄')
  })
})

describe('fillFormOnPage: 돌려주는 값', () => {
  it('채운 항목의 이름을 돌려준다', () => {
    document.body.innerHTML = '<label for="n">이름</label><input id="n"><label for="e">이메일</label><input id="e">'
    expect(fillFormOnPage(entries)).toEqual(['성명', '이메일'])
  })

  it('채운 칸이 없으면 빈 목록을 돌려주고, 조용히 하라고 하면 알림도 띄우지 않는다', () => {
    document.body.innerHTML = '<label for="x">추천인</label><input id="x">'
    expect(fillFormOnPage(entries, true)).toEqual([])
    expect(notice()).toBeUndefined()
    expect(fillFormOnPage(entries)).toEqual([])
    expect(notice()).toContain('이름이 맞는 빈 칸을 찾지 못했습니다')
  })

  it('조용히 하라고 해도 채운 칸이 있으면 알림을 띄운다', () => {
    document.body.innerHTML = '<label for="n">이름</label><input id="n">'
    fillFormOnPage(entries, true)
    expect(notice()).toContain('성명 항목을 채웠습니다')
  })
})
