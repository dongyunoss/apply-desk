import { HashRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router'
import Page, { EmptyState } from './components/Page.tsx'
import AnswersPage from './pages/AnswersPage.tsx'
import ImportPage from './pages/ImportPage.tsx'
import PostingsPage from './pages/PostingsPage.tsx'
import ProfilePage from './pages/ProfilePage.tsx'

/**
 * 주소의 # 뒤에 화면 경로를 두는 HashRouter를 쓴다. GitHub Pages는 정적 파일만 내주므로,
 * 이렇게 해야 답안 화면 같은 하위 주소에서 새로고침하거나 주소로 바로 들어와도 열린다.
 */
export default function App() {
  return (
    <HashRouter>
      <div className="min-h-dvh bg-stone-50 break-keep text-stone-900">
        <header className="border-b border-stone-200 bg-white">
          <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
            <Link to="/" className="font-semibold tracking-tight">
              apply-desk
            </Link>
            <Tabs />
          </div>
        </header>
        <main className="mx-auto max-w-3xl px-4 py-8">
          <Routes>
            <Route path="/" element={<PostingsPage />} />
            <Route path="/import" element={<ImportPage />} />
            <Route path="/answers" element={<AnswersPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </main>
      </div>
    </HashRouter>
  )
}

function Tabs() {
  // 가져오기와 답안 화면도 공고에 딸린 화면이므로 "공고" 탭을 켠 채로 둔다.
  const onProfile = useLocation().pathname.startsWith('/profile')
  const tabClass = (active: boolean) =>
    `rounded-md px-3 py-1.5 text-sm font-medium ${
      active ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'
    }`

  return (
    <nav className="flex gap-1">
      <NavLink to="/" className={tabClass(!onProfile)}>
        공고
      </NavLink>
      <NavLink to="/profile" className={tabClass(onProfile)}>
        내 정보
      </NavLink>
    </nav>
  )
}

function NotFoundPage() {
  return (
    <Page title="없는 화면" description="주소에 맞는 화면이 없습니다.">
      <EmptyState>
        <Link to="/" className="font-medium text-stone-900 underline">
          공고 목록으로 돌아가기
        </Link>
      </EmptyState>
    </Page>
  )
}
