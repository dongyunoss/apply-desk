// apply-desk 자동입력 확장 프로그램이 사람인, 잡코리아, 링커리어와 사용자가 허용해 준 사이트의 페이지에 넣는 스크립트.
//
// 페이지에 적는 칸이 새로 보이면 확장 프로그램에 "양식이 바뀌었다"는 것만 알린다. 페이지의 내용은 읽어 보내지 않는다.
// 그러면 열려 있는 apply-desk의 지원하기 화면이 그 페이지를 채운다. 그 화면이 열려 있지 않으면 아무 일도 일어나지 않는다.
;(() => {
  // 한 페이지에 두 번 붙지 않는다. 허용받은 직후에는 이미 열려 있는 페이지에도 붙이기 때문이다.
  if (self.applyDeskWatching) return
  self.applyDeskWatching = true

  const FIELDS =
    'input:not([type=hidden]):not([type=password]):not([type=file]):not([type=checkbox]):not([type=submit]):not([type=button]):not([type=image]):not([type=reset]), textarea, select'
  const MAX_FIELDS = 300
  const WAIT_MS = 700

  let last = ''
  let timer = 0
  let observer = null

  /** 지금 보이는 칸들의 생김새. 칸에 적힌 내용은 담지 않으므로, 내용이 바뀌는 것만으로는 달라지지 않는다. */
  const shape = () => {
    const parts = []
    for (const field of document.querySelectorAll(FIELDS)) {
      if (parts.length >= MAX_FIELDS) break
      if (field.disabled || field.getClientRects().length === 0) continue
      parts.push(`${field.tagName}:${field.type}:${field.name}:${field.id}`)
    }
    return parts.join('|')
  }

  const report = () => {
    const now = shape()
    if (now === last) return
    last = now
    if (now === '') return
    try {
      chrome.runtime.sendMessage({ kind: 'page-changed' }, () => void chrome.runtime.lastError)
    } catch {
      // 확장 프로그램을 다시 불러오거나 지운 뒤에는 닿지 못한다. 더 지켜보지 않는다.
      if (observer) observer.disconnect()
    }
  }

  /** 페이지가 계속 바뀌어도 WAIT_MS에 한 번만 살핀다. */
  const soon = () => {
    if (timer) return
    timer = setTimeout(() => {
      timer = 0
      report()
    }, WAIT_MS)
  }

  observer = new MutationObserver(soon)
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'hidden', 'disabled'],
  })
  window.addEventListener('pageshow', soon)
  soon()
})()
