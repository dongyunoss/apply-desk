import Dexie, { type EntityTable } from 'dexie'
import type { Posting } from './domain/posting.ts'

/** 브라우저에 저장된 공고. 수집기가 준 내용에 앱이 붙이는 정보를 더한다. */
export interface SavedPosting extends Posting {
  /** 처음 저장한 시각(ISO 8601) */
  savedAt: string
}

export const db = new Dexie('apply-desk') as Dexie & {
  postings: EntityTable<SavedPosting, 'url'>
}

db.version(1).stores({
  postings: 'url',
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

export function deletePosting(url: string): Promise<void> {
  return db.postings.delete(url)
}
