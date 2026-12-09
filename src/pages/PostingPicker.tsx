import { Link } from 'react-router'
import DeadlineBadge from '../components/DeadlineBadge.tsx'
import { EmptyState } from '../components/Page.tsx'
import type { SavedPosting } from '../db.ts'
import { daysUntil, sortByDeadline } from '../domain/deadline.ts'
import { sourceName } from '../domain/sources.ts'

interface PostingPickerProps {
  postings: SavedPosting[]
  /** 지금 고른 공고의 주소 */
  selectedUrl: string | null
  /** 방금 자동으로 찾아 저장한 공고의 주소 */
  foundUrls: string[]
  today: Date
  onSelect: (url: string) => void
}

/** 지원서를 채울 공고를 고르는 목록. 마감이 가까운 순으로 보여 준다. */
export default function PostingPicker({ postings, selectedUrl, foundUrls, today, onSelect }: PostingPickerProps) {
  if (postings.length === 0) {
    return (
      <EmptyState>
        <p>저장된 공고가 없습니다.</p>
        <Link to="/import" className="mt-2 inline-block font-medium text-stone-900 underline">
          공고 가져오기
        </Link>
      </EmptyState>
    )
  }

  return (
    <section className="rounded-lg border border-stone-200 bg-white p-4">
      <h2 className="font-semibold">공고 선택</h2>
      <ul id="posting-picker" className="mt-3 max-h-72 space-y-1 overflow-y-auto">
        {sortByDeadline(postings, today).map((posting) => {
          const selected = posting.url === selectedUrl
          const source = sourceName(posting.url)
          return (
            <li key={posting.url}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(posting.url)}
                className={`flex w-full items-center gap-3 rounded-md border px-2 py-2 text-left ${
                  selected ? 'border-stone-900 bg-stone-100' : 'border-transparent hover:bg-stone-50'
                }`}
              >
                <DeadlineBadge
                  daysLeft={posting.deadline === null ? null : daysUntil(posting.deadline, today)}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{posting.title}</span>
                  <span className="block truncate text-xs text-stone-500">
                    {posting.company}
                    {posting.fields.length > 0 && ` · 양식 ${posting.fields.length}항목`}
                    {source && ` · ${source}`}
                  </span>
                </span>
                {foundUrls.includes(posting.url) && (
                  <span className="shrink-0 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">
                    방금 찾음
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
