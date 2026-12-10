import { Link } from 'react-router'
import type { SavedPosting } from '../db.ts'
import { isClosed } from '../domain/deadline.ts'
import { canEmbed, otherSite, sourceName } from '../domain/sources.ts'
import { applyPath } from '../paths.ts'
import { buttonClass } from './buttonClass.ts'

interface ApplyLinkProps {
  posting: SavedPosting
  today: Date
  /** 버튼을 누를 때 같이 할 일. 공고 페이지는 이것과 상관없이 열린다. */
  onClick?: () => void
}

/**
 * 공고에 지원하러 가는 버튼.
 *
 * https 주소의 공고는 이 앱 안의 지원하기 화면에서 그 사이트의 공고 페이지를 열고,
 * 지원서 칸이 보이면 저장된 인적사항을 채운다. 예시 공고처럼 열 페이지가 없는 주소와 http 주소는 새 탭으로 연다.
 *
 * 웹앱은 다른 사이트에 대신 로그인하거나 그 사이트의 지원 버튼을 누를 수 없으므로,
 * 지원서 작성과 제출은 열린 페이지에서 사용자가 직접 한다. 마감이 지난 공고는 지원할 수 없으니
 * 공고 보기로 바꿔 보여 준다.
 */
export default function ApplyLink({ posting, today, onClick }: ApplyLinkProps) {
  const closed = isClosed(posting.deadline, today)
  const site = sourceName(posting.url) ?? otherSite(posting.url, location.origin)?.replace('https://', '') ?? '채용 사이트'
  const label = closed ? '공고 보기' : '지원하기'
  const className = closed ? buttonClass.secondary : buttonClass.primary

  if (canEmbed(posting.url, location.origin)) {
    return (
      <Link
        to={applyPath(posting.url)}
        onClick={onClick}
        title={
          closed
            ? `마감이 지난 공고입니다. ${site}의 공고 페이지를 이 앱 안에서 엽니다.`
            : `${site}의 공고 페이지를 이 앱 안에서 엽니다. 지원서 칸이 보이면 저장된 인적사항이 알아서 채워지고, 제출은 그 사이트에서 직접 합니다.`
        }
        className={className}
      >
        {label}
      </Link>
    )
  }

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
      className={className}
    >
      {label}
    </a>
  )
}
