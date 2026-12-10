import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { loadApiKey, loadProfile } from './db.ts'
import { agentItems } from './domain/agentPrompt.ts'
import { buildAutofillEntries } from './domain/autofillBookmarklet.ts'
import { ICON_AI_EXTENSION_VERSION, POPUP_EXTENSION_VERSION, versionAtLeast } from './extension/extensionFiles.ts'
import { extensionVersion, saveKeyCopy, saveProfileCopy } from './extensionBridge.ts'

const installed = (needed: string): boolean => {
  const version = extensionVersion()
  return version !== null && versionAtLeast(version, needed)
}

/** 설치된 자동입력 확장 프로그램이 아이콘을 눌러 채우기를 할 수 있는 버전인지 본다. */
export function popupReady(): boolean {
  return installed(POPUP_EXTENSION_VERSION)
}

/** 설치된 자동입력 확장 프로그램이 아이콘을 눌러 채울 때도 AI 자동입력을 할 수 있는 버전인지 본다. */
export function iconAiReady(): boolean {
  return installed(ICON_AI_EXTENSION_VERSION)
}

/**
 * 자동입력 확장 프로그램(1.4.0부터)이 설치되어 있으면, 지금 저장된 내 정보를 그 안에 사본으로 넣어 둔다.
 * 앱의 어느 화면이든 열릴 때 한 번, 그리고 내 정보를 고쳐 저장할 때마다 다시 넣는다.
 *
 * 사용자가 지원서가 열린 탭에서 확장 프로그램의 아이콘을 누르면, 이 앱이 닫혀 있어도 확장 프로그램이 그 사본으로 칸을 채운다.
 * 사본은 이 브라우저의 확장 프로그램 저장소에만 있고 어디로도 보내지 않는다. 내용이 있는 항목이 없으면 사본을 지운다.
 *
 * 1.5.0부터는 Claude API 키의 사본도 같이 넣어 둔다. 키를 넣어 두었으면 아이콘을 눌렀을 때 확장 프로그램이 그 키로
 * Claude에게 양식을 보여 주고 칸을 채운다(AI 자동입력). 키를 넣거나 지울 때마다 사본도 따라 바뀐다.
 * 확장 프로그램은 그 키를 Claude API로만 보낸다.
 */
export function useProfileCopy(): void {
  const profile = useLiveQuery(loadProfile)
  // 아직 읽지 못했으면 undefined, 키가 없으면 빈 글
  const apiKey = useLiveQuery(async () => (await loadApiKey()) ?? '')

  useEffect(() => {
    if (profile === undefined || !popupReady()) return
    void saveProfileCopy(buildAutofillEntries(profile), agentItems(profile))
  }, [profile])

  useEffect(() => {
    if (apiKey === undefined || !iconAiReady()) return
    void saveKeyCopy(apiKey)
  }, [apiKey])
}
