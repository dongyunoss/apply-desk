import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { buttonClass } from '../components/buttonClass.ts'
import { fieldClass, invalidFieldClass } from '../components/fieldClass.ts'
import Page from '../components/Page.tsx'
import { loadProfile, saveProfile } from '../db.ts'
import { isDefaultItem, validateProfile, type ProfileItem } from '../domain/profile.ts'
import { EXTENSION_VERSION, versionAtLeast } from '../extension/extensionFiles.ts'
import { extensionVersion } from '../extensionBridge.ts'
import { iconAiReady, popupReady, smartReady } from '../useProfileCopy.ts'
import ExtensionInstall from './ExtensionInstall.tsx'

/** 기본 항목 입력 칸의 예시 글. 모두 가상의 값이다. */
const PLACEHOLDERS: Record<string, string> = {
  name: '예: 홍길동',
  phone: '예: 010-0000-0000',
  email: '예: gildong@example.com',
  school: '예: 한국대학교',
  major: '예: 컴퓨터공학과',
}

export default function ProfilePage() {
  const stored = useLiveQuery(loadProfile)

  return (
    <Page
      title="내 정보"
      description="이 기기의 브라우저에만 저장하고 서버로 보내지 않습니다."
    >
      {stored && <ProfileForm initial={stored} />}
    </Page>
  )
}

function ProfileForm({ initial }: { initial: ProfileItem[] }) {
  /** 설치된 자동입력 확장 프로그램의 버전. 없으면 null. */
  const installed = extensionVersion()
  const [items, setItems] = useState(initial)
  const [saved, setSaved] = useState(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [justSaved, setJustSaved] = useState(false)

  const dirty = JSON.stringify(items) !== JSON.stringify(saved)
  const hasErrors = Object.keys(errors).length > 0
  const defaults = items.filter(isDefaultItem)
  const customs = items.filter((item) => !isDefaultItem(item))

  const change = (next: ProfileItem[]) => {
    setItems(next)
    setJustSaved(false)
  }
  // 고치거나 지운 항목의 오류 표시는 바로 지운다. 나머지는 다음 저장 때 다시 확인한다.
  const clearError = (id: string) =>
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)))

  const update = (id: string, patch: Partial<ProfileItem>) => {
    change(items.map((item) => (item.id === id ? { ...item, ...patch } : item)))
    if (patch.label !== undefined) clearError(id)
  }
  const add = () => {
    const id = `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    change([...items, { id, label: '', type: 'long', value: '' }])
  }
  const remove = (id: string) => {
    change(items.filter((item) => item.id !== id))
    clearError(id)
  }

  const save = async () => {
    const trimmed = items.map((item) => ({ ...item, label: item.label.trim() }))
    const problems = validateProfile(trimmed)
    setErrors(problems)
    if (Object.keys(problems).length > 0) return

    await saveProfile(trimmed)
    setItems(trimmed)
    setSaved(trimmed)
    setJustSaved(true)
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
      className="space-y-6"
    >
      <section className="rounded-lg border border-stone-200 bg-white p-5">
        <h2 className="mb-4 font-semibold">기본 항목</h2>
        <div className="space-y-3">
          {defaults.map((item) => (
            <div key={item.id} className="sm:flex sm:items-center sm:gap-4">
              <label htmlFor={`value-${item.id}`} className="block text-sm font-medium sm:w-16">
                {item.label}
              </label>
              <input
                id={`value-${item.id}`}
                value={item.value}
                onChange={(e) => update(item.id, { value: e.target.value })}
                placeholder={PLACEHOLDERS[item.id]}
                className={`mt-1 sm:mt-0 ${fieldClass}`}
              />
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-stone-200 bg-white p-5">
        <h2 className="font-semibold">추가 항목</h2>
        <p className="mt-1 mb-4 text-sm text-stone-600">
          지원동기, 자기소개처럼 공고 양식에 자주 나오는 항목을 더해 둡니다. 양식 항목과 이름이
          같으면 자동입력으로 채워집니다.
        </p>
        <ul className="space-y-4">
          {customs.map((item) => (
            <CustomItem
              key={item.id}
              item={item}
              error={errors[item.id]}
              onChange={(patch) => update(item.id, patch)}
              onRemove={() => remove(item.id)}
            />
          ))}
        </ul>
        <button type="button" onClick={add} className={`${buttonClass.secondary} ${customs.length > 0 ? 'mt-4' : ''}`}>
          항목 추가
        </button>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={buttonClass.primary}>
          저장
        </button>
        <p role="status" className="text-sm">
          {hasErrors ? (
            <span className="text-red-700">저장하지 않았습니다. 표시된 항목 이름을 고쳐 주세요.</span>
          ) : justSaved ? (
            <span className="text-green-700">저장했습니다</span>
          ) : dirty ? (
            <span className="text-stone-500">저장하지 않은 변경 사항이 있습니다.</span>
          ) : null}
        </p>
      </div>
      {popupReady() && (
        <p id="extension-copy" className="text-xs text-stone-500">
          자동입력 확장 프로그램이 연결되어 있습니다. 저장한 내용은 확장 프로그램 안에도 사본으로 들어가, 지원서가 열린
          탭에서 브라우저의 apply-desk 자동입력 아이콘을 누르면 채워집니다. 사본은 이 브라우저 안에만 있습니다.
          {!iconAiReady() && ' 내용은 어디로도 보내지 않습니다.'}
          {iconAiReady() &&
            (smartReady()
              ? ' Claude API 키를 넣어 두지 않았으면 내용은 어디로도 가지 않습니다. 키를 넣어 두었으면 아이콘을 눌렀을 때 Claude가 양식을 읽고 채우는데, 처음 상태(Claude 앱처럼 채우기)에서는 여기 적은 내용과 양식 파일에 올려 둔 파일의 글이 Claude로 갑니다. 아이콘을 누르면 뜨는 창에서 끄면 항목의 이름과 내용의 종류만 갑니다.'
              : ' Claude API 키를 넣어 두었으면 아이콘을 눌렀을 때 Claude가 양식을 읽고 채우는데, 그때 Claude로 가는 것은 항목의 이름과 내용의 종류뿐입니다.')}
        </p>
      )}
      {/* 확장 프로그램이 없거나 지금 버전보다 낮으면 여기서 바로 받을 수 있게 한다. */}
      {(installed === null || !versionAtLeast(installed, EXTENSION_VERSION)) && <ExtensionInstall update={installed !== null} />}
    </form>
  )
}

interface CustomItemProps {
  item: ProfileItem
  error?: string
  onChange: (patch: Partial<ProfileItem>) => void
  onRemove: () => void
}

function CustomItem({ item, error, onChange, onRemove }: CustomItemProps) {
  const errorId = `error-${item.id}`

  return (
    <li className="rounded-md border border-stone-200 p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-40">
          <label htmlFor={`label-${item.id}`} className="block text-sm font-medium">
            항목 이름
          </label>
          <input
            id={`label-${item.id}`}
            value={item.label}
            onChange={(e) => onChange({ label: e.target.value })}
            placeholder="예: 지원동기"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className={`mt-1 ${error ? invalidFieldClass : fieldClass}`}
          />
        </div>
        <div>
          <label htmlFor={`type-${item.id}`} className="block text-sm font-medium">
            종류
          </label>
          <select
            id={`type-${item.id}`}
            value={item.type}
            onChange={(e) => onChange({ type: e.target.value as ProfileItem['type'] })}
            className={`mt-1 ${fieldClass}`}
          >
            <option value="short">한 줄</option>
            <option value="long">서술형</option>
          </select>
        </div>
        <button type="button" onClick={onRemove} className={buttonClass.secondary}>
          삭제
        </button>
      </div>
      {error && (
        <p id={errorId} className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <label htmlFor={`value-${item.id}`} className="mt-3 block text-sm font-medium">
        내용
      </label>
      {item.type === 'long' ? (
        <textarea
          id={`value-${item.id}`}
          value={item.value}
          onChange={(e) => onChange({ value: e.target.value })}
          rows={5}
          className={`mt-1 ${fieldClass}`}
        />
      ) : (
        <input
          id={`value-${item.id}`}
          value={item.value}
          onChange={(e) => onChange({ value: e.target.value })}
          className={`mt-1 ${fieldClass}`}
        />
      )}
    </li>
  )
}
