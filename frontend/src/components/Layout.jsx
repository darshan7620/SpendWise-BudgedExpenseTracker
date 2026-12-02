import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import Icon from './Icon'
import Alert from './ui/Alert'
import BackupRestoreDialog from './BackupRestoreDialog'
import {
  dismissStorageWarning,
  ensureInitialized,
  getStorageWarning,
  subscribeStorage,
} from '../services/storage/storageManager.js'

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { to: '/transactions', label: 'Transactions', icon: 'transactions' },
  { to: '/categories', label: 'Categories', icon: 'categories' },
  { to: '/budgets', label: 'Budgets', icon: 'budgets' },
  { to: '/goals', label: 'Savings Goals', icon: 'goals' },
  { to: '/reports', label: 'Reports', icon: 'reports' },
]

export default function Layout() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [backupOpen, setBackupOpen] = useState(false)
  const [storageWarning, setStorageWarning] = useState(getStorageWarning())

  useEffect(() => {
    try {
      ensureInitialized()
    } catch {
      // Pages surface storage read/write errors through their own alerts.
    }
    setStorageWarning(getStorageWarning())
    return subscribeStorage(() => setStorageWarning(getStorageWarning()))
  }, [])

  function handleDismissWarning() {
    dismissStorageWarning()
    setStorageWarning(null)
  }

  return (
    <div className="app-shell">
      <div
        className={`sidebar-backdrop ${menuOpen ? 'show' : ''}`}
        onClick={() => setMenuOpen(false)}
        aria-hidden="true"
      />
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`} aria-label="Primary navigation">
        <div className="sidebar-brand">
          <span className="brand-mark">S</span>
          SpendWise
        </div>
        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              onClick={() => setMenuOpen(false)}
            >
              <Icon name={item.icon} className="nav-icon" />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ width: '100%', marginBottom: 10 }}
            onClick={() => setBackupOpen(true)}
          >
            <Icon name="inbox" size={15} />
            Backup &amp; restore
          </button>
          <span className="text-small text-muted">Local demo · no sign-in required</span>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <button
            type="button"
            className="btn-icon"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label="Toggle navigation menu"
            aria-expanded={menuOpen}
          >
            <Icon name={menuOpen ? 'close' : 'menu'} size={22} />
          </button>
          <span className="topbar-brand">
            <span className="brand-mark" style={{ width: 28, height: 28, borderRadius: 8, background: 'linear-gradient(135deg, var(--brand), var(--brand-dark))', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 15 }}>
              S
            </span>
            SpendWise
          </span>
          <span className="text-small text-muted">Local development mode</span>
        </header>

        <main className="app-content">
          {storageWarning ? (
            <div className="mb-16">
              <Alert variant="error" onDismiss={handleDismissWarning}>
                {storageWarning}
              </Alert>
            </div>
          ) : null}
          <Outlet />
        </main>
      </div>

      <BackupRestoreDialog open={backupOpen} onClose={() => setBackupOpen(false)} />
    </div>
  )
}
