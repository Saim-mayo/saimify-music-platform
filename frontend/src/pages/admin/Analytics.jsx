import AdminLayout from './components/AdminLayout'
import AdminPageHeader from './components/AdminPageHeader'

export default function Analytics() {
  return (
    <AdminLayout>
      <div className="admin-section">
        <AdminPageHeader title="Analytics" meta="Not ready yet" />
        <section className="admin-cards">
          <article><strong>Listening</strong><span>How often songs are played and found.</span></article>
          <article><strong>Growth</strong><span>New accounts and new artists.</span></article>
          <article><strong>Revenue</strong><span>How the plans do over time.</span></article>
        </section>
      </div>
    </AdminLayout>
  )
}
