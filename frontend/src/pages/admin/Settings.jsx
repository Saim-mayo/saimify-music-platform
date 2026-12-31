import AdminLayout from './components/AdminLayout'
import AdminPageHeader from './components/AdminPageHeader'

export default function Settings() {
  return (
    <AdminLayout>
      <div className="admin-section">
        <AdminPageHeader title="Settings" meta="Not ready yet" />
        <section className="admin-cards">
          <article><strong>Platform settings</strong><span>How the player and the catalog work.</span></article>
          <article><strong>Site notices</strong><span>Messages for all listeners.</span></article>
          <article><strong>Admin preferences</strong><span>Your own settings for these pages.</span></article>
        </section>
      </div>
    </AdminLayout>
  )
}
