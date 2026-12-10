import Dexie, { type EntityTable } from 'dexie'
import type { DocEdits, FillResult, FormKind } from './domain/formDoc.ts'
import type { Posting } from './domain/posting.ts'
import { DEFAULT_ITEMS, type ProfileItem } from './domain/profile.ts'

/** 브라우저에 저장된 공고. 수집기가 준 내용에 앱이 붙이는 정보를 더한다. */
export interface SavedPosting extends Posting {
  /** 처음 저장한 시각(ISO 8601) */
  savedAt: string
}

/** 내 정보. 한 사람만 쓰므로 레코드는 id가 'me'인 하나뿐이다. */
interface ProfileRecord {
  id: 'me'
  items: ProfileItem[]
}

/** 공고 하나의 답안 상태. */
interface AnswersRecord {
  url: string
  /** 이 공고용으로 고친 답. 양식 항목 이름이 키다. */
  values: Record<string, string>
  /** 이 공고에서 자동입력을 눌렀는지. 눌러야 내 정보가 양식에 채워진다. */
  autofilled?: boolean
}

/** 화면에서 쓰는 공고 하나의 답안 상태 */
export interface PostingAnswers {
  autofilled: boolean
  overrides: Record<string, string>
}

/**
 * 앱 설정.
 * apiKey는 Claude로 찾기와 AI 자동입력에 쓰는 Claude API 키다.
 * autoFill은 지원하기 화면에서 누르지 않아도 채우기를 껐을 때만 'off'로 남는다.
 */
interface SettingRecord {
  name: 'apiKey' | 'autoFill'
  value: string
}

/** 올린 양식 파일 하나. 파일의 내용은 크므로 따로(FormFileData) 둔다. */
export interface FormFileRecord {
  id: number
  /** 올린 파일의 이름 */
  name: string
  kind: FormKind
  /** 파일 크기(바이트) */
  size: number
  /** 고친 내용. 문단의 key → 새 글. 자동입력으로 채운 것도 여기에 든다. */
  edits: DocEdits
  /** 자동입력으로 채운 항목과 문단 */
  filled: FillResult['filled']
  /** 올린 시각(ISO 8601) */
  savedAt: string
  /** 옛 Word 파일(.doc)을 docx로 바꿔 넣은 것이면 'doc'. 이름과 내용은 바꾼 뒤의 것이다. */
  convertedFrom?: 'doc'
}

/** 올린 양식 파일의 원래 내용. 고친 내용은 내려받을 때 여기에 입혀 새 파일을 만든다. */
interface FormFileData {
  id: number
  bytes: Uint8Array<ArrayBuffer>
}

/**
 * 모든 데이터는 이 기기 브라우저의 IndexedDB에만 저장한다. 이 파일에는 밖으로 보내는 코드가 없다.
 * API 키는 Claude로 찾기(postingSearch.ts)와 AI 자동입력(formAgent.ts)이 Claude API를 부를 때만 쓴다.
 */
export const db = new Dexie('apply-desk') as Dexie & {
  postings: EntityTable<SavedPosting, 'url'>
  profile: EntityTable<ProfileRecord, 'id'>
  answers: EntityTable<AnswersRecord, 'url'>
  settings: EntityTable<SettingRecord, 'name'>
  files: EntityTable<FormFileRecord, 'id'>
  fileData: EntityTable<FormFileData, 'id'>
}

db.version(1).stores({
  postings: 'url',
})
db.version(2).stores({
  postings: 'url',
  profile: 'id',
  answers: 'url',
})
db.version(3).stores({
  postings: 'url',
  profile: 'id',
  answers: 'url',
  settings: 'name',
})
db.version(4).stores({
  postings: 'url',
  profile: 'id',
  answers: 'url',
  settings: 'name',
  files: '++id',
  fileData: 'id',
})

/** 공고를 저장한다. 주소가 같은 공고가 이미 있으면 내용을 새것으로 바꾼다. */
export async function savePostings(postings: Posting[]): Promise<{ added: number; updated: number }> {
  return db.transaction('rw', db.postings, async () => {
    const existing = await db.postings.bulkGet(postings.map((p) => p.url))
    const now = new Date().toISOString()
    await db.postings.bulkPut(
      postings.map((posting, i) => ({ ...posting, savedAt: existing[i]?.savedAt ?? now })),
    )
    const updated = existing.filter(Boolean).length
    return { added: postings.length - updated, updated }
  })
}

/** 공고를 지운다. 그 공고용으로 고친 답도 같이 지운다. */
export function deletePosting(url: string): Promise<void> {
  return db.transaction('rw', db.postings, db.answers, async () => {
    await db.postings.delete(url)
    await db.answers.delete(url)
  })
}

/** 저장된 내 정보를 읽는다. 저장한 적이 없으면 빈 기본 항목을 돌려준다. */
export async function loadProfile(): Promise<ProfileItem[]> {
  const record = await db.profile.get('me')
  return record?.items ?? DEFAULT_ITEMS
}

export async function saveProfile(items: ProfileItem[]): Promise<void> {
  await db.profile.put({ id: 'me', items })
}

/** 공고 하나의 답안 상태(자동입력을 했는지, 이 공고용으로 고친 답)를 읽는다. */
export async function loadAnswers(url: string): Promise<PostingAnswers> {
  const record = await db.answers.get(url)
  return { autofilled: record?.autofilled === true, overrides: record?.values ?? {} }
}

/** 이 공고에서 자동입력을 했다고 적어 둔다. 고친 답은 그대로 둔다. */
export function markAutofilled(url: string): Promise<void> {
  return db.transaction('rw', db.answers, async () => {
    const record = await db.answers.get(url)
    await db.answers.put({ url, values: record?.values ?? {}, autofilled: true })
  })
}

/** 양식 항목 하나의 고친 답을 저장한다. value가 undefined면 고친 답을 없앤다. */
export function setOverride(url: string, label: string, value: string | undefined): Promise<void> {
  return db.transaction('rw', db.answers, async () => {
    const record = await db.answers.get(url)
    const values = { ...record?.values }
    if (value === undefined) delete values[label]
    else values[label] = value

    // 남길 내용이 없는 기록은 지운다.
    if (Object.keys(values).length === 0 && !record?.autofilled) await db.answers.delete(url)
    else await db.answers.put({ ...record, url, values })
  })
}

/** 저장해 둔 Claude API 키를 읽는다. 없으면 undefined. */
export async function loadApiKey(): Promise<string | undefined> {
  return (await db.settings.get('apiKey'))?.value
}

export async function saveApiKey(key: string): Promise<void> {
  await db.settings.put({ name: 'apiKey', value: key.trim() })
}

export async function deleteApiKey(): Promise<void> {
  await db.settings.delete('apiKey')
}

/** 지원하기 화면에서 지원서 칸이 보이면 누르지 않아도 채울지. 끈 적이 없으면 켜져 있다. */
export async function loadAutoFill(): Promise<boolean> {
  return (await db.settings.get('autoFill'))?.value !== 'off'
}

export async function saveAutoFill(on: boolean): Promise<void> {
  if (on) await db.settings.delete('autoFill')
  else await db.settings.put({ name: 'autoFill', value: 'off' })
}

/** 올린 양식 파일을 저장하고 붙은 번호를 돌려준다. */
export function addFormFile(file: Omit<FormFileRecord, 'id' | 'savedAt'>, bytes: Uint8Array<ArrayBuffer>): Promise<number> {
  return db.transaction('rw', db.files, db.fileData, async () => {
    const id = await db.files.add({ ...file, savedAt: new Date().toISOString() })
    await db.fileData.put({ id, bytes })
    return id
  })
}

/** 올린 양식 파일의 원래 내용. 없으면 undefined */
export async function loadFormFileBytes(id: number): Promise<Uint8Array<ArrayBuffer> | undefined> {
  return (await db.fileData.get(id))?.bytes
}

/** 양식 파일에서 고친 내용을 저장한다. 파일의 원래 내용은 건드리지 않는다. */
export async function saveFormEdits(id: number, edits: DocEdits, filled: FillResult['filled']): Promise<void> {
  await db.files.update(id, { edits, filled })
}

/** 올린 양식 파일과 거기에 고친 내용을 지운다. */
export function deleteFormFile(id: number): Promise<void> {
  return db.transaction('rw', db.files, db.fileData, async () => {
    await db.files.delete(id)
    await db.fileData.delete(id)
  })
}
