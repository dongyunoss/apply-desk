import type { SavedPosting } from '../db.ts'
import { isClosed } from '../domain/deadline.ts'
import { sourceName } from '../domain/sources.ts'
import { buttonClass } from './buttonClass.ts'

interface ApplyLinkProps {
  posting: SavedPosting
  today: Date
  /** 버튼을 누를 때 같이 할 일. 공고 페이지는 이것과 상관없이 새 탭으로 열린다. */
  onClick?: () => void
}

/**
 * 공고에 지원하러 가는 버튼. 공고가 올라온 채용 사이트의 페이지를 새 탭으로 연다.
 *
 * 웹앱은 다른 사이트에 대신 로그인하거나 그 사이트의 지원 버튼을 누를 수 없으므로,
 * 지원서 작성과 제출은 열린 페이지에서 사용자가 직접 한다. 마감이 지난 공고는 지원할 수 없으니
 * 공고 보기로 바꿔 보여 준다.
 */
export default function ApplyLink({ posting, today, onClick }: ApplyLinkProps) {
  const closed = isClosed(posting.deadline, today)
  const site = sourceName(posting.url) ?? '채용 사이트'

  return (
    <a
      href={posting.url}
      target="_blank"
      rel="noreferrer"
      onClick={onClick}
      title={
        closed
          ? `마감이 지난 공고입니다. ${site}의 공고 페이지를 새 탭으로 엽니다.`
          : `${site}의 공고 페이지를 새 탭으로 엽니다. 지원서 제출은 그 사이트에서 합니다.`
      }
      className={closed ? buttonClass.secondary : buttonClass.primary}
    >
      {closed ? '공고 보기' : '지원하기'}
    </a>
  )
}
