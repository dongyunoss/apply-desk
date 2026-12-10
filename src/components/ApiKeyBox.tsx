import { useState, type ReactNode } from 'react'
import { deleteApiKey, saveApiKey } from '../db.ts'
import { buttonClass } from './buttonClass.ts'
import { fieldClass } from './fieldClass.ts'

const KEY_PAGE = 'https://platform.claude.com/settings/keys'

interface ApiKeyBoxProps {
  /** 저장된 키. 없으면 빈 글 */
  apiKey: string
  /** 키를 쓰는 일이 진행 중이라 지울 수 없으면 true */
  locked: boolean
  /** 키를 넣는 칸의 id. 한 화면에 이 칸이 하나뿐이면 주지 않아도 된다. */
  id?: string
  /** "키는 Claude 콘솔에서 만듭니다." 뒤에 이어 적을 안내. 키를 어디에 쓰고 무엇을 보내는지 적는다. */
  children: ReactNode
}

/** Claude API 키를 넣고 지우는 칸. 키는 이 브라우저에만 저장한다. */
export default function ApiKeyBox({ apiKey, locked, id = 'apiKey', children }: ApiKeyBoxProps) {
  const [draft, setDraft] = useState('')

  if (apiKey) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">Claude API 키</span>
        <span className="font-mono text-stone-600">{mask(apiKey)}</span>
        <span className="text-stone-500">이 브라우저에 저장됨</span>
        <button
          type="button"
          onClick={() => void deleteApiKey()}
          disabled={locked}
          className={buttonClass.secondary}
        >
          키 지우기
        </button>
      </div>
    )
  }

  const save = () => {
    void saveApiKey(draft)
    setDraft('')
  }

  return (
    <div className="mt-4">
      <label htmlFor={id} className="block text-sm font-medium">
        Claude API 키
      </label>
      <div className="mt-1 flex gap-2">
        <input
          id={id}
          type="password"
          autoComplete="off"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // 키를 넣고 Enter를 누르면 다른 일이 아니라 키 저장을 한다.
            if (e.key !== 'Enter') return
            e.preventDefault()
            if (draft.trim()) save()
          }}
          placeholder="sk-ant-..."
          className={fieldClass}
        />
        <button type="button" onClick={save} disabled={!draft.trim()} className={buttonClass.secondary}>
          키 저장
        </button>
      </div>
      <p className="mt-2 text-xs text-stone-500">
        키는{' '}
        <a href={KEY_PAGE} target="_blank" rel="noreferrer" className="underline">
          Claude 콘솔
        </a>
        에서 만듭니다. {children}
      </p>
    </div>
  )
}

/** 키 전체가 화면에 보이지 않게 끝 네 글자만 남긴다. */
function mask(key: string): string {
  return `…${key.slice(-4)}`
}
