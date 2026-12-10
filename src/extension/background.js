// apply-desk 자동입력 확장 프로그램의 배경 스크립트.
//
// apply-desk의 지원하기 화면이 요청하면, 그 탭 안에 열려 있는 채용 사이트 페이지(프레임)에서
// 빈 칸을 채우는 함수나 양식을 읽고 만지는 함수를 실행하고, 프레임마다 한 일을 돌려준다.
// 받은 내 정보는 저장하지 않고 어디로도 보내지 않는다. 요청한 그 탭 밖으로는 나가지 않는다.

// fill.js는 이름이 같은 빈 칸을 채우는 함수(self.applyDeskFill)를,
// agent.js는 AI 자동입력이 양식을 읽고 만지는 함수(self.applyDeskAgent)를 정의한다. 둘 다 apply-desk 앱의 코드에서 만든 파일이다.
importScripts('fill.js', 'agent.js')

const MAX_ENTRIES = 100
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

/** 요청한 탭의 모든 프레임에서 함수를 실행하고, 채용 사이트 프레임이 돌려준 것만 모은다. */
const runInFrames = (tabId, func, args) =>
  chrome.scripting
    .executeScript({
      // 권한을 받은 사이트(사람인, 잡코리아, 링커리어)의 프레임에서만 실행된다.
      target: { tabId, allFrames: true },
      func,
      args,
    })
    // 맨 위 페이지(apply-desk 화면)는 아무 일도 하지 않고 null을 돌려주므로 뺀다.
    .then((results) => results.filter((result) => result.frameId !== 0 && result.result).map((result) => result.result))

const failure = (error) => ({ ok: false, error: String((error && error.message) || error) })

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  // 이 확장 프로그램의 bridge.js가 apply-desk 화면(탭의 맨 위 페이지)에서 보낸 요청만 받는다.
  if (sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0) return
  if (!message) return

  if (message.kind === 'fill') {
    const entries = message.entries
    if (!Array.isArray(entries) || entries.length > MAX_ENTRIES || !entries.every(isEntry)) {
      respond({ ok: false, error: 'bad-request' })
      return
    }
    runInFrames(sender.tab.id, self.applyDeskFill, [entries]).then(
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
    runInFrames(sender.tab.id, self.applyDeskAgent, [message.command]).then(
      (frames) => respond({ ok: true, frames }),
      (error) => respond(failure(error)),
    )
    return true
  }
})
