/** A field with its name above and, when something is wrong, the reason below. children: a button inside of the field. */
export default function Input({ id, label, error, children, ...props }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-line">
        <input id={id} className={`input${error ? ' input-error' : ''}`} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} {...props} />
        {children}
      </div>
      {error ? <small id={`${id}-error`} className="error-text">{error}</small> : null}
    </div>
  )
}
