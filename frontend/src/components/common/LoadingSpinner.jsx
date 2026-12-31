/** Something is on its way: the three bars of the logo move until it is there. */
export default function LoadingSpinner({ label = 'Please wait…' }) {
  return (
    <div className="page-state" role="status" aria-live="polite">
      <div className="spinner" aria-hidden="true"><i /><i /><i /></div>
      <span>{label}</span>
    </div>
  )
}
