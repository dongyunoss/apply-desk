/** 채용 사이트에서 채울 내용 하나. */
export interface AutofillEntry {
  /** 내 정보의 항목 이름. 결과를 알릴 때 보여 준다. */
  label: string
  /** 이 항목으로 보는 칸 이름들. 공백 없이 소문자로 적는다. */
  names: string[]
  value: string
}

/**
 * 지금 열려 있는 페이지의 빈 입력 칸 가운데 이름이 맞는 칸에 내용을 채운다.
 *
 * 이 함수는 글자 그대로 즐겨찾기 버튼(북마클릿)에 담겨 다른 사이트에서 실행된다.
 * 확장 프로그램도 같은 함수를 글자 그대로 받아 채용 사이트 페이지 안에서 실행한다.
 * 그래서 바깥의 변수나 다른 함수를 쓰지 않고, 필요한 것은 모두 이 안에 둔다.
 * 틀린 칸에 채우느니 비워 두는 쪽을 고른다. 이미 내용이 있는 칸은 건드리지 않고, 제출도 하지 않는다.
 *
 * 채운 항목의 이름을 돌려준다. quietWhenNone이 참이면 채운 칸이 없을 때 페이지에 알림을 띄우지 않는다.
 * 확장 프로그램은 한 화면 안의 여러 프레임에서 이 함수를 돌리므로, 칸이 없는 프레임마다 알림이 뜨지 않게 한다.
 */
export function fillFormOnPage(entries: AutofillEntry[], quietWhenNone = false): string[] {
  const TEXT_TYPES = ['', 'text', 'email', 'tel', 'url', 'search']
  const FIELDS = 'input:not([type=hidden]), textarea, select'
  /** 이보다 긴 글은 칸 이름이 아니라 설명으로 본다. */
  const MAX_NAME_LENGTH = 40

  /** 칸 이름에서 "(필수)", "*", "을 입력해 주세요" 같은 군더더기를 떼고 비교용 글자로 바꾼다. */
  const clean = (text: string) =>
    text
      .normalize('NFKC')
      .replace(/\([^)]*\)|\[[^\]]*\]/g, '')
      .replace(/\s+/g, '')
      .replace(/[*:·•.]/g, '')
      .replace(/필수|선택/g, '')
      .replace(/[을를]?입력(해주세요|하세요)?$/, '')
      .toLowerCase()

  /**
   * 글들을 비교용 이름으로 바꾼다. "휴대폰 번호", "이메일 주소"처럼 뒤에 말이 붙은 이름은
   * 그 말을 뗀 이름으로도 본다.
   */
  const namesIn = (texts: Array<string | null | undefined>) =>
    texts.flatMap((text) => {
      if (typeof text !== 'string' || text.length > MAX_NAME_LENGTH) return []
      const name = clean(text)
      return [name, name.replace(/(번호|주소)$/, '')].filter((variant) => variant !== '')
    })

  const isVisible = (element: Element) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      const style = getComputedStyle(node)
      if (style.display === 'none' || style.visibility === 'hidden' || node.hasAttribute('hidden')) {
        return false
      }
    }
    return true
  }

  /** 입력 칸이 들어 있지 않은 요소의 글. 다른 칸을 품은 요소는 그 칸의 이름일 수 있어 쓰지 않는다. */
  const textOf = (element: Element | null | undefined) =>
    element && !element.matches(FIELDS) && !element.querySelector(FIELDS) ? element.textContent : null

  /** 이 요소 안의 입력 칸이 이것 하나뿐인지. 전화번호를 세 칸으로 나눈 묶음 같은 곳은 채우지 않으려고 본다. */
  const isOnlyFieldIn = (container: Element | null | undefined) =>
    container != null && container.querySelectorAll(FIELDS).length === 1

  /**
   * 입력 칸의 이름을 비교용 이름으로 돌려준다. 사이트마다 이름을 붙이는 방식이 달라 여러 곳을 보되,
   * 칸에 가장 확실하게 이어진 이름 하나만 쓴다. 그 이름이 내 정보와 맞지 않는데 옆 칸의 이름이
   * 맞는다고 채우면, 엉뚱한 칸에 내용이 들어가기 때문이다.
   */
  const namesOf = (field: HTMLInputElement | HTMLTextAreaElement) => {
    const root = field.ownerDocument

    // 1. 칸에 직접 이어 붙인 이름: label, aria-label, aria-labelledby
    const tied: Array<string | null | undefined> = [field.getAttribute('aria-label'), field.closest('label')?.textContent]
    for (const id of (field.getAttribute('aria-labelledby') ?? '').split(/\s+/)) {
      if (id) tied.push(root.getElementById(id)?.textContent)
    }
    if (field.id) {
      for (const label of root.querySelectorAll('label')) {
        if (label.htmlFor === field.id) tied.push(label.textContent)
      }
    }
    // 이어 붙인 이름이 있으면 그것만 믿는다. 길어서 이름으로 볼 수 없어도 다른 곳을 뒤지지 않는다.
    if (tied.some((text) => typeof text === 'string' && text.trim() !== '')) return namesIn(tied)

    // 2. 칸 가까이에 놓인 이름. 가까운 것부터 보고 처음 나온 것을 쓴다.
    const cell = field.closest('td, th')
    let header = isOnlyFieldIn(cell) ? cell?.previousElementSibling : null
    // 표로 짠 양식: 같은 줄에서 이 칸 바로 앞에 있는 제목 칸. 글이 없는 칸은 건너뛴다.
    while (header && textOf(header) !== null && namesIn([header.textContent]).length === 0) {
      header = header.previousElementSibling
    }
    const parent = field.parentElement
    const nearby = [
      // 이름이 입력 칸 바로 앞에 놓인 양식
      textOf(field.previousElementSibling),
      textOf(header),
      // 목록으로 짠 양식: 바로 앞의 dt
      textOf(field.closest('dd')?.previousElementSibling),
      // 이름과 입력 칸을 각각 묶어 나란히 둔 양식
      isOnlyFieldIn(parent) ? textOf(parent?.previousElementSibling) : null,
    ]
    for (const text of nearby) {
      const names = namesIn([text])
      if (names.length > 0) return names
    }

    // 3. 이름이 따로 없을 때만 입력 칸에 적힌 안내 글과 속성 이름을 본다.
    return namesIn([field.getAttribute('placeholder'), field.getAttribute('title'), field.getAttribute('name'), field.id])
  }

  const write = (field: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    // React 같은 화면 라이브러리가 바뀐 값을 알아차리도록, 원래의 value 설정 함수로 넣고 입력 이벤트를 보낸다.
    const view = field.ownerDocument.defaultView ?? window
    const prototype =
      field.tagName === 'TEXTAREA' ? view.HTMLTextAreaElement.prototype : view.HTMLInputElement.prototype
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
    if (setter) setter.call(field, value)
    else field.value = value
    field.dispatchEvent(new view.Event('input', { bubbles: true }))
    field.dispatchEvent(new view.Event('change', { bubbles: true }))
  }

  const documents: Document[] = [document]
  for (const frame of document.querySelectorAll('iframe')) {
    try {
      if (frame.contentDocument) documents.push(frame.contentDocument)
    } catch {
      // 다른 사이트에서 온 프레임은 읽을 수 없으므로 건너뛴다
    }
  }

  const filled: string[] = []
  for (const page of documents) {
    // 한 페이지에서 같은 항목은 처음 나온 칸 하나에만 채운다. 보호자나 추천인 칸까지 내 정보로 채우지 않기 위해서다.
    const used: AutofillEntry[] = []
    for (const field of page.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) {
      const type = (field.getAttribute('type') ?? '').toLowerCase()
      if (field.tagName === 'INPUT' && !TEXT_TYPES.includes(type)) continue
      if (field.disabled || field.readOnly || field.value !== '' || !isVisible(field)) continue

      const names = namesOf(field)
      const entry = entries.find((candidate) => candidate.names.some((name) => names.includes(name)))
      if (!entry || used.includes(entry)) continue
      // 칸에 들어갈 수 있는 글자 수보다 긴 내용은 넣지 않는다. 잘린 채 제출되는 것보다 비워 두는 편이 낫다.
      if (field.maxLength >= 0 && entry.value.length > field.maxLength) continue
      write(field, entry.value)
      used.push(entry)
      if (!filled.includes(entry.label)) filled.push(entry.label)
    }
  }

  if (filled.length === 0 && quietWhenNone) return filled

  const notice = document.createElement('div')
  notice.setAttribute('role', 'status')
  notice.textContent =
    filled.length > 0
      ? `apply-desk 자동입력: ${filled.join(', ')} 항목을 채웠습니다. 내용을 확인한 뒤 직접 제출하세요.`
      : 'apply-desk 자동입력: 이름이 맞는 빈 칸을 찾지 못했습니다.'
  notice.style.cssText =
    'position:fixed;top:16px;right:16px;z-index:2147483647;max-width:320px;padding:12px 16px;border-radius:8px;' +
    'background:#1c1917;color:#fff;font:14px/1.5 sans-serif;box-shadow:0 4px 12px rgba(0,0,0,.3);cursor:pointer'
  notice.addEventListener('click', () => notice.remove())
  document.body.append(notice)
  setTimeout(() => notice.remove(), 8000)
  return filled
}
