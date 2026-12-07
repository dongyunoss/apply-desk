import type { ReactNode } from 'react'

interface PageProps {
  title: string
  description: string
  /** 제목 오른쪽에 두는 버튼 */
  action?: ReactNode
  children: ReactNode
}

export default function Page({ title, description, action, children }: PageProps) {
  return (
    <section>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-stone-600">{description}</p>
        </div>
        {action}
      </div>
      <div className="mt-6">{children}</div>
    </section>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-12 text-center text-sm text-stone-500">
      {children}
    </div>
  )
}
