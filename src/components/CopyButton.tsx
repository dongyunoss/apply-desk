import { useEffect, useRef, useState } from 'react'
import { buttonClass } from './buttonClass.ts'

interface CopyButtonProps {
  /** 클립보드에 넣을 글 */
  text: string
  label?: string
  variant?: keyof typeof buttonClass
  disabled?: boolean
  className?: string
}

/** 누르면 글을 클립보드에 복사하고 결과를 잠깐 보여 주는 버튼. */
export default function CopyButton({
  text,
  label = '복사',
  variant = 'secondary',
  disabled,
  className = '',
}: CopyButtonProps) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setState('failed')
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setState('idle'), 2000)
  }

  return (
    <button
      type="button"
      onClick={copy}
      disabled={disabled}
      aria-live="polite"
      className={`${buttonClass[variant]} ${className}`}
    >
      {state === 'copied' ? '복사했습니다' : state === 'failed' ? '복사하지 못했습니다' : label}
    </button>
  )
}
