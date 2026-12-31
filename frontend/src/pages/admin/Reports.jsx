import AdminLayout from './components/AdminLayout'
import AdminPageHeader from './components/AdminPageHeader'

export default function Reports() {
  return (
    <AdminLayout>
      <div className="admin-section">
        <AdminPageHeader title="Reports" meta="Not ready yet" />
        <p>Reports to download will stand here.</p>
        <div className="row-actions"><button type="button" className="btn btn-ghost" disabled>Prepare export</button></div>
      </div>
    </AdminLayout>
  )
}
