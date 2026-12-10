/**
 * AI 자동입력이 채용 사이트 페이지를 보고 만지는 방법.
 *
 * Claude는 양식의 생김새(칸 이름, 선택지)만 보고 "어느 칸에 내 정보의 어느 항목을 넣을지"를 정한다.
 * 내 정보의 내용은 Claude에게 가지 않는다. 내용을 칸에 넣는 일은 이 파일의 함수가 채용 사이트 페이지 안에서 한다.
 */

/** 항목의 내용 가운데 어느 부분을 어떤 모양으로 넣을지 */
export const VALUE_PARTS = [
  'whole',
  'year',
  'month',
  'day',
  'date_iso',
  'date_dots',
  'date_compact',
  'date_short',
  'phone_1',
  'phone_2',
  'phone_3',
  'phone_digits',
  'phone_dashed',
  'email_id',
  'email_domain',
] as const

export type ValuePart = (typeof VALUE_PARTS)[number]

/** 양식의 칸 하나. 칸에 들어 있는 내용은 담지 않고, 내용이 있는지만 알린다. */
export interface PageField {
  id: string
  /** radio는 같은 이름으로 묶인 선택지 전체가 한 칸이다. */
  kind: 'text' | 'textarea' | 'select' | 'radio' | 'date' | 'month'
  /** 칸에 붙은 이름. 알 수 없으면 빈 글 */
  label: string
  /** 칸 둘레에 적힌 묶음 이름. label과 다를 때만 있다. */
  group?: string
  placeholder?: string
  /** 칸의 name 속성 */
  name?: string
  /** input의 type 속성. text가 아닐 때만 있다. */
  inputType?: string
  maxLength?: number
  filled: boolean
  /** 직접 적을 수 없고 눌러서 고르는 칸 */
  readOnly?: boolean
  /** select와 radio의 선택지. 많으면 앞의 몇 개만 담는다. */
  options?: string[]
  /** 선택지의 전체 개수. options에 다 담지 못했을 때만 있다. */
  optionCount?: number
}

/** 누르면 선택지가 펼쳐지는 버튼 */
export interface PageOpener {
  id: string
  text: string
}

/** 버튼을 누른 뒤 새로 나타난 선택지 */
export interface PageChoice {
  id: string
  text: string
}

/** 채용 사이트 페이지(프레임) 하나의 양식 */
export interface PageSnapshot {
  title: string
  host: string
  fields: PageField[]
  openers: PageOpener[]
}

/** 페이지에서 하는 일 하나 */
export type PageStep =
  /** 칸에 항목의 내용을 넣는다. select와 radio는 내용과 맞는 선택지를 고른다. */
  | { do: 'fill'; id: string; item: string; part: ValuePart }
  /** 선택지를 펼치는 버튼, 펼쳐진 선택지, 눌러서 고르는 칸을 누른다. */
  | { do: 'click'; id: string }
  /** id의 버튼을 눌러 펼쳐진 선택지 가운데 항목의 내용과 맞는 것을 누른다. */
  | { do: 'pick'; id: string; item: string; part: ValuePart }

/** 한 일의 결과. 넣은 내용이나 고른 선택지는 담지 않는다. */
export type StepResult =
  | { ok: true; choices?: PageChoice[]; fieldsChanged?: boolean }
  | { ok: false; reason: string }

export type PageCommand =
  /** 양식을 읽는다. secrets(내 정보의 내용)가 들어 있는 글은 읽은 결과에서 뺀다. */
  | { kind: 'look'; secrets: string[] }
  /** 차례로 일을 한다. values는 항목 이름별 내용이다. */
  | { kind: 'act'; steps: PageStep[]; values: Record<string, string>; settleMs?: number }
  /**
   * 이 페이지에 방금 채운 칸이 있으면 페이지 위에 text를 잠깐 띄운다. 다른 탭에 열린 지원서를 채웠을 때,
   * 그 탭을 보고 있는 사람이 무엇이 채워졌는지 알 수 있게 한다. text에는 내 정보의 내용을 담지 않는다.
   */
  | { kind: 'tell'; text: string }

export type PageAnswer =
  | { kind: 'look'; page: PageSnapshot }
  /** 이 페이지의 칸에 한 일만 담는다. index는 steps에서의 순서다. */
  | { kind: 'act'; results: Array<{ index: number; result: StepResult }> }
  | { kind: 'tell'; shown: boolean }

/**
 * 지금 열려 있는 페이지의 양식을 읽거나(look), 칸을 채우고 버튼을 누른다(act).
 *
 * 이 함수는 글자 그대로 확장 프로그램에 담겨 채용 사이트 페이지 안에서 실행된다.
 * 그래서 바깥의 변수나 다른 함수를 쓰지 않고, 필요한 것은 모두 이 안에 둔다.
 *
 * 지키는 것
 * - 이미 내용이 있는 칸은 건드리지 않는다.
 * - 비밀번호, 파일, 체크박스 칸은 보지도 만지지도 않는다.
 * - 제출 버튼, 다른 주소로 가는 링크, 제출·저장·동의 같은 말이 적힌 것은 누르지 않는다.
 * - 읽은 결과와 한 일의 결과에 내 정보의 내용을 담지 않는다.
 */
export async function agentOnPage(command: PageCommand): Promise<PageAnswer> {
  const FIELDS = 'input:not([type=hidden]), textarea, select'
  const TEXT_TYPES = ['', 'text', 'email', 'tel', 'url', 'search', 'number']
  /** 누르면 선택지가 펼쳐질 만한 것 */
  const OPENERS = 'button, [role=button], [role=combobox], [aria-haspopup], a'
  /** 펼쳐진 선택지일 만한 것 */
  const ITEMS = '[role=option], [role=menuitem], [role=gridcell], li, td, a, button'
  /** 이보다 긴 글은 이름이 아니라 설명으로 본다. */
  const MAX_TEXT = 60
  const MAX_FIELDS = 150
  const MAX_OPENERS = 60
  const MAX_CHOICES = 150
  const MAX_OPTIONS = 12
  /** 이런 말이 적힌 것은 누르지 않는다. 지원서를 내거나, 저장하거나, 무언가에 동의하게 될 수 있다. */
  const BLOCKED =
    /제출|지원|저장|등록|삭제|로그인|로그아웃|가입|인증|확인|전송|보내|결제|구매|동의|탈퇴|완료|업로드|첨부|파일|불러오|임시|초기화|submit|apply|save|send|delete|remove|login|logout|signup|register|pay|upload/

  interface State {
    /** 이 페이지의 칸 id 앞에 붙는 글자. 한 화면에 열린 여러 페이지의 id가 겹치지 않게 한다. */
    key: string
    next: number
    ids: Map<Element, string>
    elements: Map<string, Element>
    /** 버튼에 처음 적혀 있던 글. 고른 내용이 버튼에 나타나도 그 글은 읽은 결과에 담지 않는다. */
    texts: Map<string, string>
    /** 버튼을 눌러 펼쳐진 선택지들 */
    choices: Map<string, string[]>
    /** 마지막으로 알림을 띄운 뒤에 이 페이지의 칸을 채웠는지 */
    touched?: boolean
  }
  // 확장 프로그램이 이 페이지에서 쓰는 공간은 페이지가 열려 있는 동안 남아 있다. 페이지의 스크립트는 보지 못한다.
  const holder = globalThis as unknown as { __applyDeskAgent?: State }
  const state: State = (holder.__applyDeskAgent ??= {
    key: Math.random().toString(36).slice(2, 6),
    next: 1,
    ids: new Map(),
    elements: new Map(),
    texts: new Map(),
    choices: new Map(),
  })

  const idOf = (element: Element) => {
    let id = state.ids.get(element)
    if (id === undefined) {
      id = `${state.key}-${state.next++}`
      state.ids.set(element, id)
      state.elements.set(id, element)
    }
    return id
  }

  const squash = (text: string) => text.replace(/\s+/g, ' ').trim()
  const norm = (text: string) => text.normalize('NFKC').replace(/\s+/g, '').toLowerCase()

  // 읽은 결과에서 뺄 글. 양식을 읽을 때만 쓴다.
  const secrets = (command.kind === 'look' ? command.secrets : []).map(norm).filter((secret) => secret.length >= 2)
  const hasSecret = (text: string) => {
    const plain = norm(text)
    return secrets.some((secret) => plain.includes(secret))
  }

  /** 한 번 훑는 동안 같은 요소를 다시 계산하지 않는 보임 검사를 만든다. */
  const visibility = () => {
    const known = new Map<Element, boolean>()
    const check = (element: Element): boolean => {
      const cached = known.get(element)
      if (cached !== undefined) return cached
      const style = getComputedStyle(element)
      const shown =
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        !element.hasAttribute('hidden') &&
        (element.parentElement === null || check(element.parentElement))
      known.set(element, shown)
      return shown
    }
    return check
  }

  /** 요소에 적힌 글. 안에 든 선택 칸의 선택지나 스크립트는 뺀다. */
  const textOf = (element: Element | null | undefined) => {
    if (!element) return ''
    let text = ''
    const walk = (node: Node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) text += child.nodeValue ?? ''
        else if (child.nodeType === 1 && !(child as Element).matches('select, textarea, script, style')) {
          text += ' '
          walk(child)
        }
      }
    }
    walk(element)
    return squash(text)
  }

  /** 이름으로 쓸 수 있는 글이면 그대로, 아니면 빈 글을 돌려준다. 내 정보의 내용이 들어 있는 글은 쓰지 않는다. */
  const asLabel = (text: string | null | undefined) => {
    const label = asOption(text)
    return hasSecret(label) ? '' : label
  }

  /**
   * 선택지로 쓸 수 있는 글이면 그대로, 아니면 빈 글을 돌려준다.
   * 선택지는 사이트가 정해 둔 목록이라 내 정보의 내용과 같은 것이 있어도 빼지 않는다. 빼면 빠진 자리로 내용이 드러난다.
   */
  const asOption = (text: string | null | undefined) => {
    const label = squash(text ?? '')
    return label.length > MAX_TEXT || !/[\p{L}\p{N}]/u.test(label) ? '' : label
  }

  /** 칸에 직접 이어 붙인 이름: aria-label, aria-labelledby, label, title */
  const tiedLabel = (field: Element, clean = asLabel) => {
    const root = field.ownerDocument
    const candidates = [field.getAttribute('aria-label')]
    for (const id of (field.getAttribute('aria-labelledby') ?? '').split(/\s+/)) {
      if (id) candidates.push(textOf(root.getElementById(id)))
    }
    if (field.id) {
      for (const label of root.querySelectorAll('label')) {
        if (label.htmlFor === field.id) candidates.push(textOf(label))
      }
    }
    // 연·월·일 선택 상자처럼 label 없이 title로만 이름을 붙인 칸이 많다.
    candidates.push(textOf(field.closest('label')), field.getAttribute('title'))
    for (const candidate of candidates) {
      const label = clean(candidate)
      if (label) return label
    }
    return ''
  }

  /** 칸 가까이에 적힌 이름. 칸 앞쪽과, 칸을 감싼 요소의 앞쪽을 가까운 곳부터 본다. */
  const nearLabel = (field: Element) => {
    let node: Element | null = field
    for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
      let sibling = node.previousElementSibling
      for (let back = 0; sibling && back < 3; back++, sibling = sibling.previousElementSibling) {
        if (sibling.matches(FIELDS) || sibling.querySelector(FIELDS)) continue
        const label = asLabel(textOf(sibling))
        if (label) return label
      }
    }
    return ''
  }

  /** 같은 이름으로 묶인 radio들 */
  const radiosOf = (radio: HTMLInputElement) => {
    if (!radio.name) return [radio]
    const scope: ParentNode = radio.form ?? radio.ownerDocument
    return [...scope.querySelectorAll<HTMLInputElement>('input[type=radio]')].filter(
      (other) => other.name === radio.name && !other.disabled,
    )
  }

  /** radio 하나에 붙은 선택지 이름 */
  const radioText = (radio: HTMLInputElement) => {
    const tied = tiedLabel(radio, asOption)
    if (tied) return tied
    const after = radio.nextSibling
    return asOption(after?.nodeType === 3 ? after.nodeValue : textOf(radio.nextElementSibling))
  }

  /** 누르지 않는 이유. 눌러도 되면 null */
  const refusal = (element: Element, isVisible: (element: Element) => boolean): string | null => {
    if (!element.isConnected || !isVisible(element)) return 'not-visible'
    const button = element.closest<HTMLButtonElement | HTMLInputElement>('button, input')
    if (button) {
      const type = (button.getAttribute('type') ?? '').toLowerCase()
      if (button.disabled) return 'disabled'
      if (button.tagName === 'BUTTON' ? type !== 'button' && button.form !== null : !TEXT_TYPES.includes(type)) {
        return 'not-allowed'
      }
    }
    const link = element.closest('a')
    const href = (link?.getAttribute('href') ?? '').trim()
    if (href !== '' && !href.startsWith('#') && !/^javascript:/i.test(href)) return 'link'
    const words = norm(
      [
        textOf(element),
        element.getAttribute('aria-label'),
        element.getAttribute('title'),
        element.getAttribute('value'),
        element.getAttribute('onclick'),
        href,
      ].join(' '),
    )
    return BLOCKED.test(words) ? 'blocked-word' : null
  }

  const look = (): PageSnapshot => {
    const isVisible = visibility()
    const fields: PageField[] = []
    for (const element of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      FIELDS,
    )) {
      if (fields.length >= MAX_FIELDS) break
      if (element.disabled) continue
      const type = element.tagName === 'INPUT' ? (element.getAttribute('type') ?? '').toLowerCase() : ''
      let kind: PageField['kind']
      if (element.tagName === 'SELECT') kind = 'select'
      else if (element.tagName === 'TEXTAREA') kind = 'textarea'
      else if (type === 'radio' || type === 'date' || type === 'month') kind = type
      else if (TEXT_TYPES.includes(type)) kind = 'text'
      // 비밀번호, 파일, 체크박스, 버튼은 보지 않는다.
      else continue

      const field: PageField = { id: '', kind, label: '', filled: false }
      if (kind === 'radio') {
        const radios = radiosOf(element as HTMLInputElement)
        // 묶음의 첫 radio에서 한 번만 담는다.
        if (radios[0] !== element) continue
        // 모양을 꾸미느라 radio를 감추고 label만 보여 주는 양식이 많다.
        if (!radios.some((radio) => isVisible(radio) || [...(radio.labels ?? [])].some(isVisible))) continue
        field.label = nearLabel(element)
        field.filled = radios.some((radio) => radio.checked)
        field.options = radios.map(radioText).filter((text) => text !== '').slice(0, MAX_OPTIONS)
      } else {
        if (!isVisible(element)) continue
        const tied = tiedLabel(element)
        const near = nearLabel(element)
        field.label = tied || near
        if (tied && near && near !== tied) field.group = near
        if (element.tagName === 'SELECT') {
          const select = element as HTMLSelectElement
          const options = [...select.options].map((option) => squash(option.text)).filter((text) => text !== '')
          field.filled = select.selectedIndex > 0
          field.options = options.slice(0, MAX_OPTIONS)
          if (options.length > MAX_OPTIONS) field.optionCount = options.length
        } else {
          const input = element as HTMLInputElement | HTMLTextAreaElement
          field.filled = input.value !== ''
          if (input.readOnly) field.readOnly = true
          if (input.maxLength >= 0) field.maxLength = input.maxLength
          const placeholder = asLabel(input.getAttribute('placeholder'))
          if (placeholder) field.placeholder = placeholder
          if (type !== '' && type !== 'text' && kind === 'text') field.inputType = type
        }
      }
      const name = asLabel(element.getAttribute('name'))
      if (name) field.name = name
      field.id = idOf(element)
      fields.push(field)
    }

    const openers: PageOpener[] = []
    for (const element of document.querySelectorAll(OPENERS)) {
      if (openers.length >= MAX_OPENERS) break
      if (element.matches(FIELDS) || element.querySelector(FIELDS)) continue
      if (refusal(element, isVisible) !== null) continue
      // 양식 가까이에 있는 것만 담는다. 사이트의 메뉴나 광고에 딸린 버튼은 뺀다.
      if (element.closest('nav, header, footer, [role=navigation], [role=banner]')) continue
      // "본문 바로가기"처럼 같은 페이지의 다른 곳으로 건너뛰는 링크는 선택지를 펼치는 것이 아니다.
      const jump = (element.closest('a')?.getAttribute('href') ?? '').trim()
      if (jump.length > 1 && jump.startsWith('#') && document.getElementById(jump.slice(1))) continue
      let around = element.parentElement
      for (let depth = 0; around && depth < 3 && !around.querySelector(FIELDS); depth++) around = around.parentElement
      if (!around?.querySelector(FIELDS)) continue

      const known = state.ids.get(element)
      const text =
        (known === undefined ? undefined : state.texts.get(known)) ??
        asLabel(textOf(element) || element.getAttribute('aria-label') || element.getAttribute('title'))
      if (!text) continue
      const id = idOf(element)
      state.texts.set(id, text)
      openers.push({ id, text })
    }

    return { title: asLabel(document.title), host: location.hostname, fields, openers }
  }

  /** 항목의 내용에서 part가 가리키는 부분을 꺼낸다. 내용이 그런 모양이 아니면 null */
  const partOf = (value: string, part: string): string | null => {
    const text = value.trim()
    if (part === 'whole') return text === '' ? null : text
    const pad = (number: string) => number.padStart(2, '0')

    if (part === 'year' || part === 'month' || part === 'day' || part.startsWith('date_')) {
      // "1999-03-05", "1999년 3월 5일"처럼 사이를 띄운 날짜와 "19990305"처럼 붙여 쓴 날짜
      const full =
        /(\d{4})[\s.\-/년]{1,3}(\d{1,2})[\s.\-/월]{1,3}(\d{1,2})(?!\d)/.exec(text) ??
        /(?<!\d)(\d{4})(\d{2})(\d{2})(?!\d)/.exec(text)
      // 졸업 연월처럼 날이 없는 내용은 연과 월만 꺼낼 수 있다.
      const found = full ?? /(\d{4})[\s.\-/년]{1,3}(\d{1,2})(?!\d)/.exec(text)
      if (!found) return null
      const [year, month, day] = [found[1], pad(found[2]), full ? pad(full[3]) : null]
      if (Number(month) < 1 || Number(month) > 12) return null
      if (part === 'year') return year
      if (part === 'month') return month
      if (part === 'date_month') return `${year}-${month}`
      if (day === null || Number(day) < 1 || Number(day) > 31) return null
      if (part === 'day') return day
      if (part === 'date_iso') return `${year}-${month}-${day}`
      if (part === 'date_dots') return `${year}.${month}.${day}`
      if (part === 'date_compact') return `${year}${month}${day}`
      if (part === 'date_short') return `${year.slice(2)}${month}${day}`
      return null
    }

    if (part.startsWith('phone_')) {
      let digits = text.replace(/\D/g, '')
      if (text.startsWith('+82')) digits = `0${digits.slice(2)}`
      const seoul = digits.startsWith('02')
      const cut =
        digits.length === 11 ? [3, 7] : digits.length === 10 ? (seoul ? [2, 6] : [3, 6]) : digits.length === 9 && seoul ? [2, 5] : null
      if (cut === null) return null
      const pieces = [digits.slice(0, cut[0]), digits.slice(cut[0], cut[1]), digits.slice(cut[1])]
      if (part === 'phone_1') return pieces[0]
      if (part === 'phone_2') return pieces[1]
      if (part === 'phone_3') return pieces[2]
      if (part === 'phone_digits') return digits
      if (part === 'phone_dashed') return pieces.join('-')
      return null
    }

    if (part === 'email_id' || part === 'email_domain') {
      const found = /^([^@\s]+)@([^@\s]+)$/.exec(text)
      if (!found) return null
      return part === 'email_id' ? found[1] : found[2]
    }
    return null
  }

  /** 선택지 가운데 내용과 맞는 것의 순서. 없으면 -1, 여럿이 맞아 고를 수 없으면 -2 */
  const matchOf = (texts: string[], value: string) => {
    const want = norm(value)
    const have = texts.map(norm)
    const exact = have.indexOf(want)
    if (exact >= 0) return exact
    if (/^\d+$/.test(want)) {
      // "1999년", "03월"처럼 숫자 하나에 다른 글이 붙은 선택지는 숫자로 견준다.
      return have.findIndex((text) => {
        const found = /^\D*(\d+)\D*$/.exec(text)
        return found !== null && Number(found[1]) === Number(want)
      })
    }
    const close = have.flatMap((text, index) =>
      text !== '' && (text.includes(want) || (text.length >= 2 && want.includes(text))) ? [index] : [],
    )
    return close.length === 1 ? close[0] : close.length === 0 ? -1 : -2
  }

  const announce = (element: Element) => {
    const view = element.ownerDocument.defaultView ?? window
    element.dispatchEvent(new view.Event('input', { bubbles: true }))
    element.dispatchEvent(new view.Event('change', { bubbles: true }))
  }

  const write = (field: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    // React 같은 화면 라이브러리가 바뀐 값을 알아차리도록, 원래의 value 설정 함수로 넣고 입력 이벤트를 보낸다.
    const view = field.ownerDocument.defaultView ?? window
    const prototype =
      field.tagName === 'TEXTAREA' ? view.HTMLTextAreaElement.prototype : view.HTMLInputElement.prototype
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
    if (setter) setter.call(field, value)
    else field.value = value
    announce(field)
  }

  /** 사람이 누른 것처럼 누른다. 누르는 동안 양식이 제출되려 하면 막고 true를 돌려준다. */
  const press = async (element: Element, settleMs: number) => {
    const view = element.ownerDocument.defaultView ?? window
    let submitted = false
    const stop = (event: Event) => {
      submitted = true
      event.preventDefault()
      event.stopPropagation()
    }
    document.addEventListener('submit', stop, true)
    try {
      const target = element as HTMLElement
      // 다른 사이트 안에 들어 있는 페이지는, 사용자가 그 페이지를 한 번도 누르지 않았으면 브라우저가 초점 옮기기를 막고
      // 콘솔에 오류를 남긴다. 누르지 않아도 채울 때가 그런 때이므로, 그때는 초점을 옮기지 않고 누르기만 한다.
      const mayFocus = window === window.top || document.hasFocus() || (navigator.userActivation?.hasBeenActive ?? true)
      if (mayFocus && typeof target.focus === 'function') target.focus()
      for (const type of ['mousedown', 'mouseup']) {
        element.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true }))
      }
      target.click()
      // 선택지가 펼쳐지기를 잠깐 기다린다.
      await new Promise((resolve) => setTimeout(resolve, settleMs))
    } finally {
      document.removeEventListener('submit', stop, true)
    }
    return submitted
  }

  const visibleItems = () => {
    const isVisible = visibility()
    return new Set([...document.querySelectorAll(ITEMS)].filter(isVisible))
  }
  const countFields = () => {
    const isVisible = visibility()
    return [...document.querySelectorAll(FIELDS)].filter(isVisible).length
  }

  const fill = (element: Element, value: string, part: string): StepResult => {
    const isVisible = visibility()
    const tag = element.tagName
    const type = tag === 'INPUT' ? (element.getAttribute('type') ?? '').toLowerCase() : ''

    if (tag === 'INPUT' && type === 'radio') {
      const radios = radiosOf(element as HTMLInputElement)
      if (radios.some((radio) => radio.checked)) return { ok: false, reason: 'already-filled' }
      const text = partOf(value, part)
      if (text === null) return { ok: false, reason: 'value-has-no-such-part' }
      const index = matchOf(radios.map(radioText), text)
      if (index < 0) return { ok: false, reason: index === -1 ? 'no-matching-option' : 'ambiguous-option' }
      radios[index].click()
      return { ok: true }
    }

    if (!isVisible(element)) return { ok: false, reason: 'not-visible' }

    if (tag === 'SELECT') {
      const select = element as HTMLSelectElement
      if (select.disabled) return { ok: false, reason: 'read-only' }
      if (select.selectedIndex > 0) return { ok: false, reason: 'already-filled' }
      const text = partOf(value, part)
      if (text === null) return { ok: false, reason: 'value-has-no-such-part' }
      const options = [...select.options]
      const index = matchOf(
        options.map((option) => (option.disabled ? '' : option.text)),
        text,
      )
      if (index < 0) return { ok: false, reason: index === -1 ? 'no-matching-option' : 'ambiguous-option' }
      select.selectedIndex = index
      announce(select)
      return { ok: true }
    }

    const writable = tag === 'TEXTAREA' || (tag === 'INPUT' && (TEXT_TYPES.includes(type) || type === 'date' || type === 'month'))
    if (!writable) return { ok: false, reason: 'not-fillable' }
    const field = element as HTMLInputElement | HTMLTextAreaElement
    if (field.disabled || field.readOnly) return { ok: false, reason: 'read-only' }
    if (field.value !== '') return { ok: false, reason: 'already-filled' }
    // 날짜 칸은 브라우저가 정한 모양으로만 받는다.
    const text = partOf(value, type === 'date' ? 'date_iso' : type === 'month' ? 'date_month' : part)
    if (text === null) return { ok: false, reason: 'value-has-no-such-part' }
    if (type === 'number' && !/^\d+$/.test(text)) return { ok: false, reason: 'not-a-number' }
    // 칸에 들어갈 수 있는 글자 수보다 긴 내용은 넣지 않는다. 잘린 채 제출되는 것보다 비워 두는 편이 낫다.
    if (field.maxLength >= 0 && text.length > field.maxLength) return { ok: false, reason: 'too-long' }
    write(field, text)
    return { ok: true }
  }

  const run = async (step: PageStep, values: Record<string, string>, settleMs: number): Promise<StepResult> => {
    const element = state.elements.get(step.id)
    if (!element || !element.isConnected) return { ok: false, reason: 'unknown-id' }

    if (step.do === 'fill') {
      if (!Object.hasOwn(values, step.item)) return { ok: false, reason: 'no-such-item' }
      return fill(element, values[step.item], step.part)
    }

    if (step.do === 'click') {
      const reason = refusal(element, visibility())
      if (reason !== null) return { ok: false, reason }
      const before = visibleItems()
      const fieldsBefore = countFields()
      if (await press(element, settleMs)) return { ok: false, reason: 'tried-to-submit' }

      const isVisible = visibility()
      const fresh = [...visibleItems()].filter((item) => !before.has(item)).slice(0, 400)
      const choices: PageChoice[] = []
      for (const item of fresh) {
        if (choices.length >= MAX_CHOICES) break
        // 선택지를 감싼 요소가 아니라 선택지 하나하나를 담는다.
        if (fresh.some((other) => other !== item && item.contains(other))) continue
        const text = textOf(item)
        if (text === '' || text.length > MAX_TEXT / 2 || refusal(item, isVisible) !== null) continue
        choices.push({ id: idOf(item), text })
      }
      state.choices.set(
        step.id,
        choices.map((choice) => choice.id),
      )
      return { ok: true, choices, fieldsChanged: countFields() !== fieldsBefore }
    }

    if (!Object.hasOwn(values, step.item)) return { ok: false, reason: 'no-such-item' }
    const text = partOf(values[step.item], step.part)
    if (text === null) return { ok: false, reason: 'value-has-no-such-part' }
    const isVisible = visibility()
    const listed: string[] = state.choices.get(step.id) ?? []
    const open = listed
      .map((id) => state.elements.get(id))
      .filter((item): item is Element => item !== undefined && item.isConnected && isVisible(item))
    if (open.length === 0) return { ok: false, reason: 'no-open-list' }
    const index = matchOf(open.map(textOf), text)
    if (index < 0) return { ok: false, reason: index === -1 ? 'no-matching-option' : 'ambiguous-option' }
    const reason = refusal(open[index], isVisible)
    if (reason !== null) return { ok: false, reason }
    if (await press(open[index], settleMs)) return { ok: false, reason: 'tried-to-submit' }
    return { ok: true }
  }

  if (command.kind === 'look') return { kind: 'look', page: look() }

  if (command.kind === 'tell') {
    if (!state.touched) return { kind: 'tell', shown: false }
    state.touched = false
    document.getElementById('apply-desk-note')?.remove()
    const note = document.createElement('div')
    note.id = 'apply-desk-note'
    note.setAttribute('role', 'status')
    note.textContent = command.text.slice(0, 300)
    note.style.cssText =
      'position:fixed;top:16px;right:16px;z-index:2147483647;max-width:320px;padding:12px 16px;border-radius:8px;' +
      'background:#1c1917;color:#fff;font:14px/1.5 sans-serif;box-shadow:0 4px 12px rgba(0,0,0,.3);cursor:pointer'
    note.addEventListener('click', () => note.remove())
    ;(document.body ?? document.documentElement).append(note)
    setTimeout(() => note.remove(), 8000)
    return { kind: 'tell', shown: true }
  }

  const results: Array<{ index: number; result: StepResult }> = []
  for (const [index, step] of command.steps.entries()) {
    // 이 페이지에서 읽은 칸에 하는 일만 한다. 같은 화면의 다른 페이지 것은 그 페이지가 한다.
    if (!step.id.startsWith(`${state.key}-`)) continue
    const result = await run(step, command.values, command.settleMs ?? 350)
    if (result.ok && step.do !== 'click') state.touched = true
    results.push({ index, result })
  }
  return { kind: 'act', results }
}
