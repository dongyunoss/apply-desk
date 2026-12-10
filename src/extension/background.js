// apply-desk 자동입력 확장 프로그램의 배경 스크립트.
//
// apply-desk의 지원하기 화면이 요청하면, 채용 사이트(사람인, 잡코리아, 링커리어) 페이지에서
// 빈 칸을 채우는 함수나 양식을 읽고 만지는 함수를 실행하고, 페이지(프레임)마다 한 일을 돌려준다.
// 채용 사이트 페이지는 지원하기 화면 안에 열린 것과, 이 브라우저의 다른 탭이나 창에 열려 있는 것을 모두 본다.
// 채용 사이트가 지원서를 새 창으로 여는 일이 많기 때문이다. 다른 사이트의 탭에는 닿지 않는다.
// 받은 내 정보는 저장하지 않고 어디로도 보내지 않는다.
//
// 채용 사이트 페이지에 적는 칸이 새로 보이면(watch.js가 알린다) 열려 있는 지원하기 화면에 그 사실만 전한다.

// fill.js는 이름이 같은 빈 칸을 채우는 함수(self.applyDeskFill)를,
// agent.js는 양식을 읽고 만지는 함수(self.applyDeskAgent)를 정의한다. 둘 다 apply-desk 앱의 코드에서 만든 파일이다.
importScripts('fill.js', 'agent.js')

const manifest = chrome.runtime.getManifest()
/** apply-desk 화면의 주소 규칙. bridge.js가 붙는 곳이다. */
const APP = manifest.content_scripts[0].matches
/** 채용 사이트의 주소 규칙 */
const SITES = manifest.host_permissions.filter((pattern) => !APP.includes(pattern))
const APP_PREFIXES = APP.map((pattern) => pattern.replace(/\*$/, ''))

const MAX_ENTRIES = 100
const MAX_NOTE = 300
const MAX_STEPS = 100
const STEP_KINDS = ['fill', 'click', 'pick']

const isEntry = (entry) =>
  entry !== null &&
  typeof entry === 'object' &&
  typeof entry.label === 'string' &&
  typeof entry.value === 'string' &&
  Array.isArray(entry.names) &&
  entry.names.every((name) => typeof name === 'string')

const isStrings = (list) => Array.isArray(list) && list.length <= MAX_ENTRIES && list.every((text) => typeof text === 'string')

const isStep = (step) =>
  step !== null &&
  typeof step === 'object' &&
  STEP_KINDS.includes(step.do) &&
  typeof step.id === 'string' &&
  (step.do === 'click' || (typeof step.item === 'string' && typeof step.part === 'string'))

/** AI 자동입력이 보낸 명령이 정해 둔 모양인지 본다. */
const isCommand = (command) => {
  if (command === null || typeof command !== 'object') return false
  if (command.kind === 'look') return isStrings(command.secrets)
  if (command.kind === 'tell') return typeof command.text === 'string' && command.text.length <= MAX_NOTE
  if (command.kind !== 'act') return false
  const { steps, values } = command
  return (
    Array.isArray(steps) &&
    steps.length <= MAX_STEPS &&
    steps.every(isStep) &&
    values !== null &&
    typeof values === 'object' &&
    isStrings(Object.values(values))
  )
}

/**
 * 탭 하나의 모든 프레임에서 함수를 실행하고, 채용 사이트 페이지가 돌려준 것만 모은다.
 * withTop이 거짓이면 탭의 맨 위 페이지(apply-desk 화면)는 아무 일도 하지 않고 null을 돌려준다.
 */
const runInTab = (tabId, func, args, withTop) =>
  chrome.scripting
    .executeScript({
      // 권한을 받은 사이트(사람인, 잡코리아, 링커리어)의 프레임에서만 실행된다.
      target: { tabId, allFrames: true },
      func,
      args: [...args, withTop],
      // 다른 탭의 페이지가 다 열리기를 기다리느라 답이 늦어지지 않게, 지금 열려 있는 만큼에서 바로 실행한다.
      injectImmediately: withTop,
    })
    .then((results) => results.filter((result) => result.result).map((result) => result.result))

/** 다른 탭이나 창에 열려 있는 채용 사이트 페이지들 */
const siteTabs = (appTabId) =>
  chrome.tabs.query({ url: SITES }).then(
    (tabs) => tabs.filter((tab) => typeof tab.id === 'number' && tab.id !== appTabId && !tab.discarded),
    () => [],
  )

/** 지원하기 화면 안에 열린 채용 사이트 페이지와, 다른 탭이나 창의 채용 사이트 페이지에서 함수를 실행한다. */
const runOnSites = async (appTabId, func, args) => {
  const others = await siteTabs(appTabId)
  const groups = await Promise.all([
    runInTab(appTabId, func, args, false),
    // 닫히는 중이거나 아직 열리지 않은 탭은 건너뛴다.
    ...others.map((tab) => runInTab(tab.id, func, args, true).catch(() => [])),
  ])
  return groups.flat()
}

/** 보낸 곳이 apply-desk 화면(탭의 맨 위 페이지)인지 본다. */
const fromApp = (sender) => {
  if (sender.frameId !== 0 || typeof sender.url !== 'string') return false
  try {
    const { protocol, hostname, pathname } = new URL(sender.url)
    return APP_PREFIXES.some((prefix) => `${protocol}//${hostname}${pathname}`.startsWith(prefix))
  } catch {
    return false
  }
}

const failure = (error) => ({ ok: false, error: String((error && error.message) || error) })

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !sender.tab || !message) return

  // watch.js가 채용 사이트 페이지에서 보낸 알림. 열려 있는 apply-desk 화면에 "양식이 바뀌었다"는 것만 전한다.
  if (message.kind === 'page-changed') {
    chrome.tabs.query({ url: APP }).then(
      (tabs) => {
        for (const tab of tabs) {
          if (typeof tab.id !== 'number') continue
          chrome.tabs.sendMessage(tab.id, { kind: 'page-changed' }, { frameId: 0 }).catch(() => {})
        }
      },
      () => {},
    )
    return
  }

  // 아래는 이 확장 프로그램의 bridge.js가 apply-desk 화면(탭의 맨 위 페이지)에서 보낸 요청만 받는다.
  if (!fromApp(sender)) return

  if (message.kind === 'fill') {
    const entries = message.entries
    if (!Array.isArray(entries) || entries.length > MAX_ENTRIES || !entries.every(isEntry)) {
      respond({ ok: false, error: 'bad-request' })
      return
    }
    runOnSites(sender.tab.id, self.applyDeskFill, [entries]).then(
      (pages) => respond({ ok: true, pages: pages.filter(Array.isArray) }),
      (error) => respond(failure(error)),
    )
    // 답을 나중에 보낸다는 표시
    return true
  }

  if (message.kind === 'agent') {
    if (!isCommand(message.command)) {
      respond({ ok: false, error: 'bad-request' })
      return
    }
    runOnSites(sender.tab.id, self.applyDeskAgent, [message.command]).then(
      (frames) => respond({ ok: true, frames }),
      (error) => respond(failure(error)),
    )
    return true
  }
})
