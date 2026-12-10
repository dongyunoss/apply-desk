// apply-desk 자동입력 확장 프로그램의 배경 스크립트.
//
// apply-desk의 지원하기 화면이 자동입력을 요청하면, 그 탭 안에 열려 있는 채용 사이트 페이지(프레임)에서
// 빈 칸을 채우는 함수를 실행하고, 프레임마다 무엇을 채웠는지 돌려준다.
// 받은 내 정보는 저장하지 않고 어디로도 보내지 않는다. 요청한 그 탭 밖으로는 나가지 않는다.

// fill.js는 칸을 채우는 함수(self.applyDeskFill)를 정의한다. apply-desk 앱의 코드에서 만든 파일이다.
importScripts('fill.js')

const MAX_ENTRIES = 100

const isEntry = (entry) =>
  entry !== null &&
  typeof entry === 'object' &&
  typeof entry.label === 'string' &&
  typeof entry.value === 'string' &&
  Array.isArray(entry.names) &&
  entry.names.every((name) => typeof name === 'string')

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  // 이 확장 프로그램의 bridge.js가 apply-desk 화면(탭의 맨 위 페이지)에서 보낸 요청만 받는다.
  if (sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0) return
  if (!message || message.kind !== 'fill') return

  const entries = message.entries
  if (!Array.isArray(entries) || entries.length > MAX_ENTRIES || !entries.every(isEntry)) {
    respond({ ok: false, error: 'bad-request' })
    return
  }

  chrome.scripting
    .executeScript({
      // 요청한 탭의 모든 프레임. 권한을 받은 사이트(사람인, 잡코리아, 링커리어)의 프레임에서만 실행된다.
      target: { tabId: sender.tab.id, allFrames: true },
      func: self.applyDeskFill,
      args: [entries],
    })
    .then(
      (results) => {
        // 맨 위 페이지(apply-desk 화면)는 채우지 않고 null을 돌려주므로 뺀다.
        const pages = results
          .filter((result) => result.frameId !== 0 && Array.isArray(result.result))
          .map((result) => result.result)
        respond({ ok: true, pages })
      },
      (error) => respond({ ok: false, error: String((error && error.message) || error) }),
    )
  // 답을 나중에 보낸다는 표시
  return true
})
