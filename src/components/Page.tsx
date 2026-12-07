import type { ReactNode } from 'react'

interface PageProps {
  title: string
  description: string
  children: ReactNode
}

export default function Page({ title, description, children }: PageProps) {
  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-stone-600">{description}</p>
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
