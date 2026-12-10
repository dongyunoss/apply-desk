import { Link } from 'react-router'
import ApplyLink from '../components/ApplyLink.tsx'
import CopyButton from '../components/CopyButton.tsx'
import DeadlineBadge from '../components/DeadlineBadge.tsx'
import { fieldClass, invalidFieldClass } from '../components/fieldClass.ts'
import { EmptyState } from '../components/Page.tsx'
import type { SavedPosting } from '../db.ts'
import { countChars, resolveAnswer, type ResolvedAnswer } from '../domain/answers.ts'
import { daysUntil, isClosed } from '../domain/deadline.ts'
import type { FormField } from '../domain/posting.ts'
import type { ProfileItem } from '../domain/profile.ts'
import { canEmbed } from '../domain/sources.ts'

interface AnswerSheetProps {
  posting: SavedPosting
  profile: ProfileItem[]
  overrides: Record<string, string>
  /** 이 공고에서 자동입력을 눌렀는지 */
  autofilled: boolean
  today: Date
  /** 양식 항목의 답을 고친다. override가 undefined면 고친 내용을 없앤다. */
  onChange: (label: string, override: string | undefined) => void
}

/** 고른 공고의 지원서 양식. 자동입력을 누르면 내 정보가 채워지고, 공고에 맞게 고쳐서 복사한다. */
export default function AnswerSheet({ posting, profile, overrides, autofilled, today, onChange }: AnswerSheetProps) {
  const daysLeft = posting.deadline === null ? null : daysUntil(posting.deadline, today)

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{posting.title}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-stone-600">
            <DeadlineBadge daysLeft={daysLeft} />
            <span>{posting.company}</span>
            <span>{posting.deadline === null ? '마감일 없음' : `${posting.deadline} 마감`}</span>
          </div>
        </div>
        <ApplyLink posting={posting} today={today} />
      </div>
      {!isClosed(posting.deadline, today) && (
        <p className="mt-2 text-xs text-stone-500">
          {canEmbed(posting.url, location.origin)
            ? '지원하기를 누르면 공고가 올라온 채용 사이트의 페이지가 이 앱 안에서 열리고, 거기서 지원서 칸이 보이면 저장된 인적사항이 알아서 채워집니다(자동입력 확장 프로그램을 한 번 설치해야 합니다). 제출은 내용을 확인한 뒤 직접 합니다.'
            : '지원하기를 누르면 공고가 올라온 채용 사이트의 페이지가 새 탭으로 열립니다. 지원서 작성과 제출은 그 사이트에서 직접 합니다.'}
        </p>
      )}

      {posting.fields.length === 0 ? (
        <div className="mt-4">
          <EmptyState>
            {canEmbed(posting.url, location.origin)
              ? '이 공고는 앱 안에서 미리 채워 볼 양식 항목 정보가 없습니다. 위의 지원하기를 누르면 채용 사이트의 지원서에 저장된 인적사항이 알아서 채워집니다.'
              : '이 공고는 앱 안에서 미리 채워 볼 양식 항목 정보가 없습니다.'}
          </EmptyState>
        </div>
      ) : (
        <>
          <p className="mt-4 mb-4 text-sm text-stone-600">
            {autofilled
              ? '내 정보에서 이름이 같은 항목의 내용을 채웠습니다. 여기서 고친 내용은 이 공고에만 저장되고 내 정보는 바뀌지 않습니다.'
              : '자동입력을 누르면 저장된 인적사항에서 이름이 같은 항목의 내용이 아래 양식에 채워집니다.'}
          </p>
          <ul id="answer-sheet" className="space-y-4">
            {posting.fields.map((field, index) => {
              const profileValue = resolveAnswer(field.label, profile, {}, autofilled).value
              return (
                <AnswerField
                  key={index}
                  id={`answer-${index}`}
                  field={field}
                  answer={resolveAnswer(field.label, profile, overrides, autofilled)}
                  resetLabel={autofilled ? '내 정보 내용으로 되돌리기' : '지우기'}
                  // 자동으로 채워진 내용과 같으면 고친 것으로 치지 않는다.
                  onChange={(value) => onChange(field.label, value === profileValue ? undefined : value)}
                  onReset={() => onChange(field.label, undefined)}
                />
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}

interface AnswerFieldProps {
  id: string
  field: FormField
  answer: ResolvedAnswer
  /** 고친 내용을 없애는 버튼에 적을 말 */
  resetLabel: string
  onChange: (value: string) => void
  onReset: () => void
}

function AnswerField({ id, field, answer, resetLabel, onChange, onReset }: AnswerFieldProps) {
  const { value, source, profileItem } = answer
  const count = countChars(value)
  const over = field.maxLength != null && count > field.maxLength

  return (
    <li className="rounded-lg border border-stone-200 bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <label htmlFor={id} className="font-medium">
          {field.label}
        </label>
        <span className="text-xs text-stone-500">
          {field.type === 'long' ? '서술형' : '한 줄'}
          {field.maxLength != null && ` · 최대 ${field.maxLength}자`}
        </span>
      </div>

      {field.type === 'long' ? (
        <textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={6}
          className={`mt-2 ${over ? invalidFieldClass : fieldClass}`}
        />
      ) : (
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`mt-2 ${over ? invalidFieldClass : fieldClass}`}
        />
      )}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs">
          {field.maxLength != null && (
            <span className={over ? 'font-semibold text-red-700' : 'text-stone-500'}>
              {count} / {field.maxLength}자{over && ` (${count - field.maxLength}자 초과)`}
            </span>
          )}
          {source === 'override' && (
            <span className="text-stone-500">
              {field.maxLength != null && ' · '}이 공고용으로 고침{' '}
              <button type="button" onClick={onReset} className="font-medium text-stone-900 underline">
                {resetLabel}
              </button>
            </span>
          )}
        </div>
        <CopyButton text={value} disabled={value === ''} />
      </div>

      {source === 'empty' && (
        <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {profileItem
            ? `내 정보의 '${profileItem.label}' 항목이 비어 있습니다. `
            : `내 정보에 '${field.label}' 항목이 없습니다. `}
          <Link to="/profile" className="font-medium underline">
            내 정보로 가기
          </Link>
        </p>
      )}
    </li>
  )
}
