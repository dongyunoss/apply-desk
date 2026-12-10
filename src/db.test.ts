import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  addFormFile,
  db,
  deleteApiKey,
  deleteFormFile,
  deletePosting,
  loadAnswers,
  loadApiKey,
  loadFormFileBytes,
  loadProfile,
  markAutofilled,
  saveApiKey,
  saveFormEdits,
  saveProfile,
  savePostings,
  setOverride,
} from './db.ts'
import type { Posting } from './domain/posting.ts'
import { DEFAULT_ITEMS } from './domain/profile.ts'

const posting = (n: number, title = `공고 ${n}`): Posting => ({
  url: `https://example.com/careers/${n}`,
  company: '예시테크',
  title,
  deadline: null,
  fields: [{ label: '지원동기', type: 'long', maxLength: 500 }],
})

/** 이 공고용으로 고친 답만 읽는다. */
const loadOverrides = async (url: string) => (await loadAnswers(url)).overrides

beforeEach(async () => {
  await Promise.all([
    db.postings.clear(),
    db.profile.clear(),
    db.answers.clear(),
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

  it('갱신해도 그 공고용으로 고친 답은 남는다', async () => {
    await savePostings([posting(1)])
    await setOverride(posting(1).url, '지원동기', '고친 답')
    await savePostings([posting(1, '바뀐 제목')])
    expect(await loadOverrides(posting(1).url)).toEqual({ 지원동기: '고친 답' })
  })
})

describe('deletePosting', () => {
  it('공고를 지우면 그 공고의 답도 같이 지운다', async () => {
    await savePostings([posting(1), posting(2)])
    await setOverride(posting(1).url, '지원동기', '1번 답')
    await setOverride(posting(2).url, '지원동기', '2번 답')

    await deletePosting(posting(1).url)

    expect(await db.postings.get(posting(1).url)).toBeUndefined()
    expect(await loadOverrides(posting(1).url)).toEqual({})
    expect(await loadOverrides(posting(2).url)).toEqual({ 지원동기: '2번 답' })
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

describe('setOverride', () => {
  const url = posting(1).url

  it('공고별, 항목별로 고친 답을 저장한다', async () => {
    await setOverride(url, '지원동기', '고친 답')
    await setOverride(url, '성명', '김가상')
    expect(await loadOverrides(url)).toEqual({ 지원동기: '고친 답', 성명: '김가상' })
    expect(await loadOverrides(posting(2).url)).toEqual({})
  })

  it('undefined를 주면 그 항목의 고친 답만 없앤다', async () => {
    await setOverride(url, '지원동기', '고친 답')
    await setOverride(url, '성명', '김가상')
    await setOverride(url, '지원동기', undefined)
    expect(await loadOverrides(url)).toEqual({ 성명: '김가상' })
  })

  it('고친 답이 하나도 남지 않으면 레코드를 지운다', async () => {
    await setOverride(url, '지원동기', '고친 답')
    await setOverride(url, '지원동기', undefined)
    expect(await db.answers.count()).toBe(0)
  })
})

describe('자동입력 여부', () => {
  const url = posting(1).url

  it('자동입력을 한 적이 없으면 하지 않았다고 알려 준다', async () => {
    expect(await loadAnswers(url)).toEqual({ autofilled: false, overrides: {} })
  })

  it('자동입력을 했다고 적어 두면 공고별로 다시 읽을 수 있다', async () => {
    await markAutofilled(url)
    expect(await loadAnswers(url)).toEqual({ autofilled: true, overrides: {} })
    expect((await loadAnswers(posting(2).url)).autofilled).toBe(false)
  })

  it('먼저 적어 둔 답을 지우지 않는다', async () => {
    await setOverride(url, '지원동기', '먼저 적은 글')
    await markAutofilled(url)
    expect(await loadAnswers(url)).toEqual({ autofilled: true, overrides: { 지원동기: '먼저 적은 글' } })
  })

  it('고친 답을 모두 되돌려도 자동입력을 한 것은 남는다', async () => {
    await markAutofilled(url)
    await setOverride(url, '지원동기', '고친 답')
    await setOverride(url, '지원동기', undefined)
    expect(await loadAnswers(url)).toEqual({ autofilled: true, overrides: {} })
  })

  it('공고를 지우면 같이 지운다', async () => {
    await savePostings([posting(1)])
    await markAutofilled(url)
    await deletePosting(url)
    expect(await db.answers.count()).toBe(0)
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
