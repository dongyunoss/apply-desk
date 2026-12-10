import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { buttonClass } from '../components/buttonClass.ts'
import Page, { EmptyState } from '../components/Page.tsx'
import { db, deletePosting, type SavedPosting } from '../db.ts'
import DeadlineBadge from './DeadlineBadge.tsx'
import { daysUntil, isClosed, sortByDeadline } from './deadline.ts'
import PostingSearch from './PostingSearch.tsx'
import { sourceName } from './sources.ts'

/**
 * 공고 찾기 화면. 양식 채우기에 딸린 부가 기능이다.
 * 분야로 인턴 공고를 찾아 마감일 순으로 모아 보고, 공고 보기로 그 채용 사이트의 공고 페이지를 새 탭에 연다.
 * 여기서는 공고를 찾기만 한다. 지원서를 채우거나 채용 사이트의 화면을 건드리지 않는다.
 */
export default function PostingsPage() {
  const postings = useLiveQuery(() => db.postings.toArray())
  const [today] = useState(() => new Date())

  return (
    <Page title="공고 찾기" description="분야로 인턴 공고를 찾아 마감일 순으로 모아 봅니다.">
      <div className="space-y-6">
        <PostingSearch />
        <section>
          <h2 className="font-semibold">찾아 둔 공고{postings && postings.length > 0 ? ` ${postings.length}개` : ''}</h2>
          <div className="mt-3">
            {postings === undefined ? null : postings.length === 0 ? (
              <EmptyState>아직 찾아 둔 공고가 없습니다. 위에서 분야를 적고 공고 찾기를 눌러 보세요.</EmptyState>
            ) : (
              <ul id="postings" className="space-y-3">
                {sortByDeadline(postings, today).map((posting) => (
                  <PostingItem key={posting.url} posting={posting} today={today} />
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </Page>
  )
}

function PostingItem({ posting, today }: { posting: SavedPosting; today: Date }) {
  const daysLeft = posting.deadline === null ? null : daysUntil(posting.deadline, today)
  const closed = isClosed(posting.deadline, today)
  const source = sourceName(posting.url)

  const remove = () => {
    if (window.confirm(`${posting.company} 공고를 목록에서 지울까요?`)) void deletePosting(posting.url)
  }

  return (
    <li
      className={`flex flex-wrap items-start gap-x-4 gap-y-3 rounded-lg border border-stone-200 bg-white p-4 ${closed ? 'opacity-60' : ''}`}
    >
      <DeadlineBadge daysLeft={daysLeft} />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-stone-600">{posting.company}</p>
        <p className="font-medium">{posting.title}</p>
        <p className="mt-1 text-sm text-stone-500">
          {posting.deadline === null ? '마감일 없음' : `${posting.deadline} 마감`}
          {source && source !== posting.company && ` · ${source}`}
        </p>
      </div>
      <div className="flex w-full justify-end gap-2 sm:w-auto">
        {/^https?:\/\//i.test(posting.url) && (
          <a
            href={posting.url}
            target="_blank"
            rel="noreferrer"
            title={`${source ?? '채용 사이트'}의 공고 페이지를 새 탭으로 엽니다.`}
            className={buttonClass.secondary}
          >
            공고 보기
          </a>
        )}
        <button type="button" onClick={remove} className={buttonClass.secondary}>
          삭제
        </button>
      </div>
    </li>
  )
}
