// apply-desk 자동입력 확장 프로그램이 apply-desk 화면에 넣는 스크립트.
//
// 웹 페이지는 확장 프로그램에 직접 말을 걸 수 없다. 그래서 이 스크립트가 화면과 확장 프로그램 사이에서
// 자동입력 요청과 그 결과, 그리고 채용 사이트 페이지의 양식이 바뀌었다는 알림만 전해 준다.
// 화면이 보낸 내 정보의 사본, Claude API 키의 사본, 참고 파일의 글의 사본도 확장 프로그램에 전한다. 넣어 두는 것은 배경 스크립트가 하고,
// 이 스크립트는 아무것도 저장하지 않는다.

// 화면이 확장 프로그램이 설치되어 있는지 알 수 있게 표시를 남긴다.
document.documentElement.dataset.applyDeskExtension = chrome.runtime.getManifest().version

/** 화면이 보내는 요청의 이름별로, 확장 프로그램에 전할 말과 화면에 돌려줄 답의 이름 */
const REQUESTS = {
  // 이름이 같은 빈 칸 채우기
  'fill-request': { result: 'fill-result', toExtension: (message) => ({ kind: 'fill', entries: message.entries }) },
  // AI 자동입력: 양식을 읽거나, 칸을 채우고 버튼을 누른다
  'agent-request': { result: 'agent-result', toExtension: (message) => ({ kind: 'agent', command: message.command }) },
  // 사람인, 잡코리아, 링커리어가 아닌 사이트: 허용받았는지 묻기, 허용을 청하기(브라우저가 사용자에게 묻는다)
  'site-request': { result: 'site-result', toExtension: (message) => ({ kind: 'site', origin: message.origin }) },
  'allow-request': { result: 'allow-result', toExtension: (message) => ({ kind: 'allow-site', origin: message.origin }) },
  // 아이콘을 눌러 채울 때 쓰도록, 지금의 내 정보를 확장 프로그램 안에 사본으로 넣어 두기
  'profile-request': {
    result: 'profile-result',
    toExtension: (message) => ({ kind: 'profile', entries: message.entries, agent: message.agent }),
  },
  // 아이콘을 눌러 채울 때 AI 자동입력을 할 수 있도록, 화면에 넣어 둔 Claude API 키를 사본으로 넣어 두기(빈 글이면 지우기)
  'key-request': { result: 'key-result', toExtension: (message) => ({ kind: 'key', apiKey: message.apiKey }) },
  // 아이콘을 눌러 Claude 앱처럼 채울 때 참고하도록, 양식 파일에 올려 둔 파일들의 글을 사본으로 넣어 두기(비어 있으면 지우기)
  'references-request': {
    result: 'references-result',
    toExtension: (message) => ({ kind: 'references', references: message.references }),
  },
}

window.addEventListener('message', (event) => {
  // 이 화면 자신이 보낸 요청만 받는다. 화면 안에 열린 다른 사이트의 페이지가 보낸 것은 받지 않는다.
  if (event.source !== window || event.origin !== location.origin) return
  const message = event.data
  if (!message || typeof message.id !== 'string' || !Object.hasOwn(REQUESTS, message.applyDesk)) return
  const request = REQUESTS[message.applyDesk]

  const reply = (answer) => {
    window.postMessage({ applyDesk: request.result, id: message.id, answer }, location.origin)
  }
  try {
    chrome.runtime.sendMessage(request.toExtension(message), (answer) => {
      if (chrome.runtime.lastError) reply({ ok: false, error: chrome.runtime.lastError.message || 'no-answer' })
      else reply(answer || { ok: false, error: 'no-answer' })
    })
  } catch (error) {
    // 확장 프로그램을 다시 불러오거나 지운 뒤에는 이 스크립트가 확장 프로그램에 닿지 못한다.
    reply({ ok: false, error: String((error && error.message) || error) })
  }
})

// 채용 사이트 페이지에 적는 칸이 새로 보였다는 알림(page-changed)과, 허용해 준 사이트가 바뀌었다는 알림(access-changed)을
// 화면에 전한다. 화면은 앞의 것을 듣고 누르지 않아도 채우기 시작한다.
const NOTICES = ['page-changed', 'access-changed']
chrome.runtime.onMessage.addListener((message) => {
  if (message && NOTICES.includes(message.kind)) window.postMessage({ applyDesk: message.kind }, location.origin)
})
