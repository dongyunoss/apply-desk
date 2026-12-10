import { HashRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import Page, { EmptyState } from './components/Page.tsx'
import FormFilePage from './form/FormFilePage.tsx'
import { FORM_FILES_PATH, POSTINGS_PATH, PROFILE_PATH } from './paths.ts'
import PostingsPage from './postings/PostingsPage.tsx'
import ProfilePage from './profile/ProfilePage.tsx'

/**
 * 주소의 # 뒤에 화면 경로를 두는 HashRouter를 쓴다. GitHub Pages는 정적 파일만 내주므로,
 * 이렇게 해야 하위 주소에서 새로고침하거나 주소로 바로 들어와도 열린다.
 *
 * 화면은 셋이다. 메인은 입사지원서 양식 파일을 채우는 화면(form/)이고, 거기에 채울 내용을 적어 두는
 * 내 정보(profile/)가 딸려 있다. 공고 찾기(postings/)는 공고를 찾아 모아 보기만 하는 부가 기능이다.
 */
export default function App() {
  return (
    <HashRouter>
      <Layout />
    </HashRouter>
  )
}

function Layout() {
  // 양식 파일을 열어 둔 화면은 문서와 인적사항을 좌우로 나란히 두므로 다른 화면보다 넓게 쓴다.
  const { pathname, search } = useLocation()
  const width = pathname === FORM_FILES_PATH && search.includes('id=') ? 'max-w-6xl' : 'max-w-3xl'

  return (
    <div className="min-h-dvh bg-stone-50 break-keep text-stone-900">
      <header className="border-b border-stone-200 bg-white">
        <div className={`mx-auto flex h-14 items-center justify-between px-4 ${width}`}>
          <Link to={FORM_FILES_PATH} className="font-semibold tracking-tight">
            apply-desk
          </Link>
          <Tabs />
        </div>
      </header>
      <main className={`mx-auto px-4 py-8 ${width}`}>
        <Routes>
          <Route path={FORM_FILES_PATH} element={<FormFilePage />} />
          <Route path={PROFILE_PATH} element={<ProfilePage />} />
          <Route path={POSTINGS_PATH} element={<PostingsPage />} />
          {/* 예전 주소로 들어와도 맞는 화면이 열리게 한다. */}
          <Route path="/file" element={<Navigate to={{ pathname: FORM_FILES_PATH, search }} replace />} />
          <Route path="/import" element={<Navigate to={POSTINGS_PATH} replace />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </div>
  )
}

function Tabs() {
  const { pathname } = useLocation()
  const tabClass = (active: boolean, main: boolean) =>
    `rounded-md px-3 py-1.5 text-sm ${main ? 'font-medium' : ''} ${
      active ? 'bg-stone-900 text-white' : main ? 'text-stone-700 hover:bg-stone-100' : 'text-stone-500 hover:bg-stone-100'
    }`

  return (
    <nav className="flex items-center gap-1">
      <NavLink to={FORM_FILES_PATH} className={tabClass(pathname === FORM_FILES_PATH, true)}>
        양식 채우기
      </NavLink>
      <NavLink to={PROFILE_PATH} className={tabClass(pathname.startsWith(PROFILE_PATH), true)}>
        내 정보
      </NavLink>
      <span aria-hidden="true" className="mx-1 h-4 w-px bg-stone-300" />
      <NavLink to={POSTINGS_PATH} className={tabClass(pathname.startsWith(POSTINGS_PATH), false)}>
        공고 찾기
      </NavLink>
    </nav>
  )
}

function NotFoundPage() {
  return (
    <Page title="없는 화면" description="주소에 맞는 화면이 없습니다.">
      <EmptyState>
        <Link to={FORM_FILES_PATH} className="font-medium text-stone-900 underline">
          양식 채우기로 돌아가기
        </Link>
      </EmptyState>
    </Page>
  )
}
