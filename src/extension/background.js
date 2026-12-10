// apply-desk 자동입력 확장 프로그램의 배경 스크립트.
//
// apply-desk의 지원하기 화면이 요청하면, 채용 사이트 페이지에서
// 빈 칸을 채우는 함수나 양식을 읽고 만지는 함수를 실행하고, 페이지(프레임)마다 한 일을 돌려준다.
// 채용 사이트 페이지는 지원하기 화면 안에 열린 것과, 이 브라우저의 다른 탭이나 창에 열려 있는 것을 모두 본다.
// 채용 사이트가 지원서를 새 창으로 여는 일이 많기 때문이다.
// 받은 내 정보는 저장하지 않고 어디로도 보내지 않는다.
//
// 닿는 사이트는 사람인, 잡코리아, 링커리어와, 사용자가 하나씩 허용해 준 사이트뿐이다.
// 다른 사이트는 지원하기 화면이 청하면 브라우저가 사용자에게 직접 묻고(chrome.permissions.request),
// 사용자가 허용한 사이트에만 닿는다. 허용은 브라우저의 확장 프로그램 설정에서 언제든 거둘 수 있다.
//
// 채용 사이트 페이지에 적는 칸이 새로 보이면(watch.js가 알린다) 열려 있는 지원하기 화면에 그 사실만 전한다.

// fill.js는 이름이 같은 빈 칸을 채우는 함수(self.applyDeskFill)를,
// agent.js는 양식을 읽고 만지는 함수(self.applyDeskAgent)를 정의한다. 둘 다 apply-desk 앱의 코드에서 만든 파일이다.
importScripts('fill.js', 'agent.js')

const manifest = chrome.runtime.getManifest()
/** apply-desk 화면의 주소 규칙. bridge.js가 붙는 곳이다. */
const APP = manifest.content_scripts[0].matches
/** 처음부터 닿는 채용 사이트(사람인, 잡코리아, 링커리어)의 주소 규칙 */
const SITES = manifest.host_permissions.filter((pattern) => !APP.includes(pattern))
const APP_PREFIXES = APP.map((pattern) => pattern.replace(/\*$/, ''))
/** apply-desk 화면이 있는 사이트. 이 사이트는 채용 사이트로 허용하지 않는다. */
const APP_HOSTS = APP_PREFIXES.map((prefix) => new URL(prefix).hostname)

/** 사용자가 허용해 준 사이트의 주소 규칙은 "https://사이트/*" 꼴이다. */
const MORE_SITE = /^https:\/\/([^/*:]+)\/\*$/
/** 허용해 준 사이트에 watch.js를 붙이는 등록의 이름 */
const WATCH_ID = 'apply-desk-watch-more'

/** 주소 규칙에서 사이트 이름을 읽는다. 허용해 준 사이트의 규칙이 아니면 null. */
const moreSiteHost = (pattern) => {
  const match = MORE_SITE.exec(pattern)
  return match !== null && !APP_HOSTS.includes(match[1]) ? match[1] : null
}

/** 사용자가 허용해 준 사이트들의 주소 규칙 */
const moreSites = () =>
  chrome.permissions.getAll().then(
    (granted) => (granted.origins || []).filter((pattern) => moreSiteHost(pattern) !== null),
    () => [],
  )

/**
 * 화면이 보낸 사이트 주소("https://사이트")를 허용을 청할 주소 규칙으로 바꾼다. 받을 수 없는 주소면 null.
 * https 사이트만 받고, apply-desk 화면이 있는 사이트는 받지 않는다.
 */
const sitePattern = (origin) => {
  if (typeof origin !== 'string' || origin.length > 300) return null
  try {
    const url = new URL(origin)
    if (url.protocol !== 'https:' || url.origin !== origin) return null
    if (!url.hostname.includes('.') || APP_HOSTS.includes(url.hostname)) return null
    const pattern = `https://${url.hostname}/*`
    return MORE_SITE.test(pattern) ? pattern : null
  } catch {
    return null
  }
}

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

/** 다른 탭이나 창에 열려 있는 채용 사이트 페이지들. 허용해 준 사이트의 페이지도 같이 본다. */
const siteTabs = async (appTabId) =>
  chrome.tabs.query({ url: [...SITES, ...(await moreSites())] }).then(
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

/** 열려 있는 apply-desk 화면들에 알림을 전한다. 알림에는 이름만 있고 내용은 없다. */
const tellApp = (kind) =>
  chrome.tabs.query({ url: APP }).then(
    (tabs) => {
      for (const tab of tabs) {
        if (typeof tab.id !== 'number') continue
        chrome.tabs.sendMessage(tab.id, { kind }, { frameId: 0 }).catch(() => {})
      }
    },
    () => {},
  )

let syncing = Promise.resolve()
/**
 * 허용해 준 사이트의 페이지에도 watch.js가 붙도록 등록을 맞춘다. 허용이 늘거나 줄 때마다 부른다.
 * 사람인, 잡코리아, 링커리어에는 manifest.json에 적은 대로 처음부터 붙는다.
 */
const syncWatch = () => {
  const sync = async () => {
    const matches = await moreSites()
    const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [WATCH_ID] })
    if (matches.length === 0) {
      if (registered.length > 0) await chrome.scripting.unregisterContentScripts({ ids: [WATCH_ID] })
    } else if (registered.length > 0) {
      await chrome.scripting.updateContentScripts([{ id: WATCH_ID, matches }])
    } else {
      await chrome.scripting.registerContentScripts([
        { id: WATCH_ID, matches, js: ['watch.js'], runAt: 'document_idle', allFrames: true, persistAcrossSessions: true },
      ])
    }
  }
  syncing = syncing.then(sync).catch(() => {})
  return syncing
}

/**
 * 방금 허용받은 사이트의 페이지가 이미 열려 있으면 거기에도 watch.js를 붙인다.
 * 등록해 둔 스크립트는 새로 열리는 페이지에만 붙기 때문이다.
 */
const watchOpenPages = async (patterns) => {
  const hosts = patterns.map(moreSiteHost).filter((host) => host !== null)
  if (hosts.length === 0) return
  const tabs = await chrome.tabs.query({ url: [...APP, ...patterns] }).catch(() => [])
  await Promise.all(
    tabs.map(async (tab) => {
      if (typeof tab.id !== 'number' || tab.discarded) return
      try {
        // 그 사이트의 프레임만 고른다. apply-desk 화면이나 다른 채용 사이트의 프레임에는 다시 붙이지 않는다.
        const frames = await chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          func: (names) => location.protocol === 'https:' && names.includes(location.hostname),
          args: [hosts],
        })
        const frameIds = frames.filter((frame) => frame.result === true).map((frame) => frame.frameId)
        if (frameIds.length > 0) {
          await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds }, files: ['watch.js'] })
        }
      } catch {
        // 닫히는 중이거나 닿을 수 없는 탭은 건너뛴다.
      }
    }),
  )
}

chrome.runtime.onInstalled.addListener(() => void syncWatch())
chrome.runtime.onStartup.addListener(() => void syncWatch())
chrome.permissions.onAdded.addListener((added) => {
  void syncWatch()
    .then(() => watchOpenPages(added.origins || []))
    .then(() => tellApp('access-changed'))
})
chrome.permissions.onRemoved.addListener(() => {
  void syncWatch().then(() => tellApp('access-changed'))
})

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !sender.tab || !message) return

  // watch.js가 채용 사이트 페이지에서 보낸 알림. 열려 있는 apply-desk 화면에 "양식이 바뀌었다"는 것만 전한다.
  if (message.kind === 'page-changed') {
    void tellApp('page-changed')
    return
  }

  // 아래는 이 확장 프로그램의 bridge.js가 apply-desk 화면(탭의 맨 위 페이지)에서 보낸 요청만 받는다.
  if (!fromApp(sender)) return

  // 이 사이트에 닿아도 된다고 허용받았는지 알려 준다.
  if (message.kind === 'site') {
    const pattern = sitePattern(message.origin)
    if (pattern === null) {
      respond({ ok: false, error: 'bad-request' })
      return
    }
    chrome.permissions.contains({ origins: [pattern] }).then(
      (allowed) => respond({ ok: true, allowed }),
      (error) => respond(failure(error)),
    )
    return true
  }

  // 이 사이트에 닿아도 되는지 브라우저가 사용자에게 묻게 한다. 사용자가 화면에서 누른 직후에만 물을 수 있고,
  // 사용자가 허용해야만 닿는다. 이미 허용한 사이트면 묻지 않고 허용으로 답한다.
  if (message.kind === 'allow-site') {
    const pattern = sitePattern(message.origin)
    if (pattern === null) {
      respond({ ok: false, error: 'bad-request' })
      return
    }
    chrome.permissions.request({ origins: [pattern] }).then(
      (allowed) => respond({ ok: true, allowed }),
      (error) => respond(failure(error)),
    )
    return true
  }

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
