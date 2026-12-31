/** Previous, next, and where you are. list: what the hooks of useAdminData give. */
export default function AdminPagination({ list }) {
  const { page, setPage, pagination } = list
  const lastPage = pagination.totalPages || 1

  return (
    <div className="admin-pagination">
      <button type="button" className="btn btn-ghost btn-compact" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span className="subtitle">Page {page} / {lastPage}</span>
      <button type="button" className="btn btn-ghost btn-compact" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next</button>
    </div>
  )
}
