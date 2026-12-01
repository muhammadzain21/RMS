import { useEffect, useState } from 'react'
import { useData } from '@/state/DataContext.jsx'
import PortalShell from './components/PortalShell.jsx'

// Hidden SuperAdmin portal — open with Ctrl+Alt+S
export default function SuperAdminPortal() {
  const [open, setOpen] = useState(false)
  const { dispatch } = useData()

  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey && e.altKey && (e.key === 's' || e.key === 'S')) {
        e.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!open) return null
  return <PortalShell onClose={() => setOpen(false)} dispatch={dispatch} />
}
