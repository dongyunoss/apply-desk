import { BrowserRouter, NavLink, Route, Routes } from 'react-router'
import ImportPage from './pages/ImportPage.tsx'
import PostingsPage from './pages/PostingsPage.tsx'
import ProfilePage from './pages/ProfilePage.tsx'

const tabs = [
  { to: '/', label: '공고' },
  { to: '/profile', label: '내 정보' },
]

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-dvh bg-stone-50 break-keep text-stone-900">
        <header className="border-b border-stone-200 bg-white">
          <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
            <span className="font-semibold tracking-tight">apply-desk</span>
            <nav className="flex gap-1">
              {tabs.map((tab) => (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  end
                  className={({ isActive }) =>
                    `rounded-md px-3 py-1.5 text-sm font-medium ${
                      isActive
                        ? 'bg-stone-900 text-white'
                        : 'text-stone-600 hover:bg-stone-100'
                    }`
                  }
                >
                  {tab.label}
                </NavLink>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-3xl px-4 py-8">
          <Routes>
            <Route path="/" element={<PostingsPage />} />
            <Route path="/import" element={<ImportPage />} />
            <Route path="/profile" element={<ProfilePage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}
