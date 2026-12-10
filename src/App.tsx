import { HashRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router'
import Page, { EmptyState } from './components/Page.tsx'
import AnswersPage from './pages/AnswersPage.tsx'
import ApplyPage from './pages/ApplyPage.tsx'
import FormFilePage from './pages/FormFilePage.tsx'
import ImportPage from './pages/ImportPage.tsx'
import PostingsPage from './pages/PostingsPage.tsx'
import ProfilePage from './pages/ProfilePage.tsx'
import { useProfileCopy } from './useProfileCopy.ts'

/**
 * 주소의 # 뒤에 화면 경로를 두는 HashRouter를 쓴다. GitHub Pages는 정적 파일만 내주므로,
 * 이렇게 해야 지원서 채우기 화면 같은 하위 주소에서 새로고침하거나 주소로 바로 들어와도 열린다.
 */
export default function App() {
  return (
    <HashRouter>
      <Layout />
    </HashRouter>
  )
}

function Layout() {
  // 지원서 채우기 화면은 양식과 인적사항을 좌우로 나란히 두므로 다른 화면보다 넓게 쓴다.
  // 지원하기 화면은 채용 사이트의 페이지를 안에 넣으므로 창의 너비를 다 쓴다.
  // 양식 파일을 열어 둔 화면도 문서와 인적사항을 좌우로 나란히 둔다.
  const { pathname, search } = useLocation()
  // 자동입력 확장 프로그램이 있으면, 아이콘을 눌러 채울 때 쓰도록 내 정보의 사본을 넣어 둔다.
  useProfileCopy()
  const width = pathname.startsWith('/apply')
    ? 'max-w-none'
    : pathname.startsWith('/answers') || (pathname.startsWith('/file') && search.includes('id='))
      ? 'max-w-6xl'
      : 'max-w-3xl'

  return (
    <div className="min-h-dvh bg-stone-50 break-keep text-stone-900">
      <header className="border-b border-stone-200 bg-white">
        <div className={`mx-auto flex h-14 items-center justify-between px-4 ${width}`}>
          <Link to="/" className="font-semibold tracking-tight">
            apply-desk
          </Link>
          <Tabs />
        </div>
      </header>
      <main className={`mx-auto px-4 py-8 ${width}`}>
        <Routes>
          <Route path="/" element={<PostingsPage />} />
          <Route path="/import" element={<ImportPage />} />
          <Route path="/answers" element={<AnswersPage />} />
          <Route path="/apply" element={<ApplyPage />} />
          <Route path="/file" element={<FormFilePage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </div>
  )
}

function Tabs() {
  // 가져오기, 지원서 채우기, 지원하기 화면도 공고에 딸린 화면이므로 "공고" 탭을 켠 채로 둔다.
  const { pathname } = useLocation()
  const onProfile = pathname.startsWith('/profile')
  const onFile = pathname.startsWith('/file')
  const tabClass = (active: boolean) =>
    `rounded-md px-3 py-1.5 text-sm font-medium ${
      active ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'
    }`

  return (
    <nav className="flex gap-1">
      <NavLink to="/" className={tabClass(!onProfile && !onFile)}>
        공고
      </NavLink>
      <NavLink to="/file" className={tabClass(onFile)}>
        양식 파일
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
