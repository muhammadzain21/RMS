import { useState } from 'react'
import LoginPage from '../pages/LoginPage.jsx'
import FeaturesPage from '../pages/FeaturesPage.jsx'
import LicensePage from '../pages/LicensePage.jsx'
import PortalSidebar, { NAV } from './PortalSidebar.jsx'
import PortalHeader from './PortalHeader.jsx'

export default function PortalShell({ onClose, dispatch }) {
  const [step, setStep] = useState('login') // 'login' | 'app'
  const [saToken, setSaToken] = useState('')
  const [saUser, setSaUser] = useState(null)
  const [page, setPage] = useState('features')
  const [sidebarOpen, setSidebarOpen] = useState(true)

  const onLoginSuccess = ({ token, user }) => {
    setSaToken(token)
    setSaUser(user)
    setStep('app')
    setPage('features')
  }

  const logout = () => {
    setSaToken('')
    setSaUser(null)
    setStep('login')
  }

  const activeNav = NAV.find(n => n.id === page) || NAV[0]

  return (
    <div className="app-full-bleed fixed inset-0 z-[3000] flex flex-col h-[100dvh] w-full bg-gray-50 dark:bg-gray-900">
      {step === 'login' ? (
        <LoginPage onSuccess={onLoginSuccess} onClose={onClose} />
      ) : (
        <div className="flex-1 flex min-h-0 h-full w-full overflow-hidden">
          <PortalSidebar
            page={page}
            onNavigate={setPage}
            sidebarOpen={sidebarOpen}
            onLogout={logout}
            username={saUser?.username}
          />
          <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full overflow-hidden">
            <PortalHeader
              pageLabel={activeNav.label}
              username={saUser?.username}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen(v => !v)}
              onClose={onClose}
              onLogout={logout}
            />
            <main className="flex-1 overflow-y-auto min-h-0 p-4 sm:p-6 bg-gray-50 dark:bg-gray-900 w-full">
              {page === 'features' && (
                <FeaturesPage saToken={saToken} dispatch={dispatch} />
              )}
              {page === 'license' && (
                <LicensePage saToken={saToken} />
              )}
            </main>
          </div>
        </div>
      )}
    </div>
  )
}
