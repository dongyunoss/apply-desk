import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  addFormFile,
  db,
  deleteApiKey,
  deleteFormFile,
  deletePosting,
  loadApiKey,
  loadFormFileBytes,
  loadProfile,
  saveApiKey,
  saveFormEdits,
  saveProfile,
  savePostings,
} from './db.ts'
import type { Posting } from './postings/posting.ts'
import { DEFAULT_ITEMS } from './profile/profile.ts'

const posting = (n: number, title = `공고 ${n}`): Posting => ({
  url: `https://example.com/careers/${n}`,
  company: '예시테크',
  title,
  deadline: null,
  fields: [{ label: '지원동기', type: 'long', maxLength: 500 }],
})

beforeEach(async () => {
  await Promise.all([
    db.postings.clear(),
    db.profile.clear(),
    db.settings.clear(),
    db.files.clear(),
    db.fileData.clear(),
  ])
})

describe('savePostings', () => {
  it('새 공고와 갱신한 공고의 수를 돌려준다', async () => {
    expect(await savePostings([posting(1), posting(2)])).toEqual({ added: 2, updated: 0 })
    expect(await savePostings([posting(2, '바뀐 제목'), posting(3)])).toEqual({ added: 1, updated: 1 })
    expect(await db.postings.count()).toBe(3)
    expect((await db.postings.get(posting(2).url))?.title).toBe('바뀐 제목')
  })
})

describe('deletePosting', () => {
  it('고른 공고만 지운다', async () => {
    await savePostings([posting(1), posting(2)])

    await deletePosting(posting(1).url)

    expect(await db.postings.get(posting(1).url)).toBeUndefined()
    expect(await db.postings.get(posting(2).url)).toBeDefined()
  })
})

describe('내 정보', () => {
  it('저장한 적이 없으면 빈 기본 항목을 돌려준다', async () => {
    expect(await loadProfile()).toEqual(DEFAULT_ITEMS)
  })

  it('저장한 항목을 그대로 다시 읽는다', async () => {
    const items = [
      ...DEFAULT_ITEMS.map((item) => ({ ...item, value: `${item.label} 값` })),
      { id: 'a', label: '지원동기', type: 'long' as const, value: '배우고 싶습니다.' },
    ]
    await saveProfile(items)
    expect(await loadProfile()).toEqual(items)
  })
})

describe('Claude API 키', () => {
  it('저장한 적이 없으면 없다고 알려 준다', async () => {
    expect(await loadApiKey()).toBeUndefined()
  })

  it('앞뒤 공백을 떼고 저장하고, 다시 읽을 수 있다', async () => {
    await saveApiKey('  test-key-1234\n')

    expect(await loadApiKey()).toBe('test-key-1234')
  })

  it('지우면 남지 않는다', async () => {
    await saveApiKey('test-key-1234')
    await deleteApiKey()

    expect(await loadApiKey()).toBeUndefined()
    expect(await db.settings.count()).toBe(0)
  })
})

describe('양식 파일', () => {
  const bytes = (...values: number[]) => new Uint8Array(new ArrayBuffer(values.length)).map((_, at) => values[at])
  const file = (name: string) => ({ name, kind: 'docx' as const, size: 3, edits: {}, filled: [] })

  it('올린 파일의 내용과 고친 내용을 따로 저장한다', async () => {
    const id = await addFormFile({ ...file('지원서.docx'), edits: { '0:1': '홍길동' }, filled: [{ label: '성명', key: '0:1' }] }, bytes(1, 2, 3))
    expect(await db.files.get(id)).toMatchObject({ id, name: '지원서.docx', kind: 'docx', size: 3, edits: { '0:1': '홍길동' } })
    expect(Date.parse((await db.files.get(id))!.savedAt)).not.toBeNaN()
    expect([...(await loadFormFileBytes(id))!]).toEqual([1, 2, 3])

    await saveFormEdits(id, { '0:1': '홍길동', '0:4': '직접 적음' }, [])
    expect(await db.files.get(id)).toMatchObject({ name: '지원서.docx', edits: { '0:1': '홍길동', '0:4': '직접 적음' }, filled: [] })
    expect([...(await loadFormFileBytes(id))!]).toEqual([1, 2, 3])
  })

  it('파일마다 번호가 따로 붙고, 지우면 그 파일의 것만 없어진다', async () => {
    const first = await addFormFile(file('가.docx'), bytes(1))
    const second = await addFormFile(file('나.docx'), bytes(2))
    expect(second).not.toBe(first)

    await deleteFormFile(first)
    expect(await db.files.get(first)).toBeUndefined()
    expect(await loadFormFileBytes(first)).toBeUndefined()
    expect((await db.files.toArray()).map((one) => one.name)).toEqual(['나.docx'])
    expect([...(await loadFormFileBytes(second))!]).toEqual([2])
  })
})
