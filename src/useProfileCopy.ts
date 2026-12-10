import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { db, loadApiKey, loadFormFileBytes, loadProfile } from './db.ts'
import { agentItems } from './domain/agentPrompt.ts'
import { buildAutofillEntries } from './domain/autofillBookmarklet.ts'
import {
  ICON_AI_EXTENSION_VERSION,
  POPUP_EXTENSION_VERSION,
  SMART_EXTENSION_VERSION,
  versionAtLeast,
} from './extension/extensionFiles.ts'
import { extensionVersion, saveKeyCopy, saveProfileCopy, saveReferencesCopy, type ReferenceCopy } from './extensionBridge.ts'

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

/** 설치된 자동입력 확장 프로그램이 아이콘을 눌러 채울 때 "Claude 앱처럼 채우기"를 할 수 있는 버전인지 본다. */
export function smartReady(): boolean {
  return installed(SMART_EXTENSION_VERSION)
}

/** 확장 프로그램에 넣어 두는 참고 파일의 개수와, 파일 하나의 글자 수 한도 */
export const MAX_REFERENCES = 5
export const MAX_REFERENCE_TEXT = 60_000

/** 양식 파일에 올려 둔 파일들을 글로 읽는다. 새로 올린 것부터 정해 둔 개수까지만 읽고, 읽지 못한 파일은 뺀다. */
async function readReferences(): Promise<ReferenceCopy[]> {
  const files = (await db.files.toArray()).sort((a, b) => b.savedAt.localeCompare(a.savedAt))
  // 양식 파일을 읽는 코드는 크므로 쓸 때만 내려받는다.
  const [{ openFormFile }, { docText }] = await Promise.all([import('./domain/formFile.ts'), import('./domain/formDocAi.ts')])
  const references: ReferenceCopy[] = []
  for (const file of files) {
    if (references.length >= MAX_REFERENCES) break
    try {
      const bytes = await loadFormFileBytes(file.id)
      if (bytes === undefined) continue
      const text = docText((await openFormFile(file.name, bytes)).blocks, file.edits).trim()
      if (text !== '') references.push({ name: file.name.slice(0, 200), text: text.slice(0, MAX_REFERENCE_TEXT) })
    } catch {
      // 읽지 못하는 파일은 참고하지 않는다.
    }
  }
  return references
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
 *
 * 1.6.0부터는 양식 파일에 올려 둔 파일들의 글도 참고 파일의 사본으로 넣어 둔다. 아이콘을 눌러 채울 때
 * "Claude 앱처럼 채우기"가 켜져 있으면 확장 프로그램이 내 정보의 내용과 그 글을 Claude에게 보여 주고 칸에 들어갈 글을 쓰게 한다.
 * 양식 파일을 올리거나 고치거나 지울 때마다 사본도 따라 바뀐다.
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

  // 올려 둔 양식 파일이 바뀔 때마다(올리기, 고치기, 지우기) 달라지는 표시
  const files = useLiveQuery(async () =>
    (await db.files.toArray()).map((file) => `${file.id}:${file.savedAt}:${Object.keys(file.edits).length}`).join('|'),
  )
  useEffect(() => {
    if (files === undefined || !smartReady()) return
    let stale = false
    // 칸을 고치는 동안 글자마다 다시 보내지 않도록 잠깐 기다린다.
    const timer = setTimeout(() => {
      void readReferences().then(
        (references) => {
          if (!stale) void saveReferencesCopy(references)
        },
        () => {},
      )
    }, 1500)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [files])
}
