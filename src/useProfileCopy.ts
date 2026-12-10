import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { loadProfile } from './db.ts'
import { buildAutofillEntries } from './domain/autofillBookmarklet.ts'
import { POPUP_EXTENSION_VERSION, versionAtLeast } from './extension/extensionFiles.ts'
import { extensionVersion, saveProfileCopy } from './extensionBridge.ts'

/** 설치된 자동입력 확장 프로그램이 아이콘을 눌러 채우기를 할 수 있는 버전인지 본다. */
export function popupReady(): boolean {
  const version = extensionVersion()
  return version !== null && versionAtLeast(version, POPUP_EXTENSION_VERSION)
}

/**
 * 자동입력 확장 프로그램(1.4.0부터)이 설치되어 있으면, 지금 저장된 내 정보를 그 안에 사본으로 넣어 둔다.
 * 앱의 어느 화면이든 열릴 때 한 번, 그리고 내 정보를 고쳐 저장할 때마다 다시 넣는다.
 *
 * 사용자가 지원서가 열린 탭에서 확장 프로그램의 아이콘을 누르면, 이 앱이 닫혀 있어도 확장 프로그램이 그 사본으로 칸을 채운다.
 * 사본은 이 브라우저의 확장 프로그램 저장소에만 있고 어디로도 보내지 않는다. 내용이 있는 항목이 없으면 사본을 지운다.
 */
export function useProfileCopy(): void {
  const profile = useLiveQuery(loadProfile)
  useEffect(() => {
    if (profile === undefined || !popupReady()) return
    void saveProfileCopy(buildAutofillEntries(profile))
  }, [profile])
}
