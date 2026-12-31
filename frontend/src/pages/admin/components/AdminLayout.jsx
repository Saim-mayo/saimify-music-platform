import { useAuthStore } from '@/store'
import AdminSidebar from './AdminSidebar'
import AdminNavbar from './AdminNavbar'

export default function AdminLayout({ children }) {
  const isDemo = useAuthStore((state) => Boolean(state.user?.isDemo))

  return (
    <div className="admin-frame">
      <AdminNavbar />
      <div className="admin-layout">
        <AdminSidebar />
        <main className="admin-content">
          {isDemo ? <p className="admin-demo note">Demo: the people here are invented. Try every button, nothing is saved.</p> : null}
          {children}
        </main>
      </div>
    </div>
  )
}
