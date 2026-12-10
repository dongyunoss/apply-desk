import { Link } from 'react-router'
import ApplyLink from '../components/ApplyLink.tsx'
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

/** 지원서를 채울 공고를 고르는 목록. 마감이 가까운 순으로 보여 주고, 공고마다 지원하러 가는 버튼을 둔다. */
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
            <li
              key={posting.url}
              className={`flex items-center gap-2 rounded-md border px-2 py-2 ${
                selected ? 'border-stone-900 bg-stone-100' : 'border-transparent hover:bg-stone-50'
              }`}
            >
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(posting.url)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <DeadlineBadge
                  daysLeft={posting.deadline === null ? null : daysUntil(posting.deadline, today)}
                />
                <span className="min-w-0 flex-1">
                  {/* 좁은 화면에서는 방금 찾음 표시가 제목 아래 줄로 내려가 제목이 덜 잘린다. */}
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="min-w-0 truncate text-sm font-medium">{posting.title}</span>
                    {foundUrls.includes(posting.url) && (
                      <span className="shrink-0 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">
                        방금 찾음
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-xs text-stone-500">
                    {posting.company}
                    {posting.fields.length > 0 && ` · 양식 ${posting.fields.length}항목`}
                    {source && source !== posting.company && ` · ${source}`}
                  </span>
                </span>
              </button>
              {/* 지원하러 나가 있는 동안 이 화면에는 그 공고의 양식과 인적사항이 보이도록 같이 고른다. */}
              <ApplyLink posting={posting} today={today} onClick={() => onSelect(posting.url)} />
            </li>
          )
        })}
      </ul>
    </section>
  )
}
