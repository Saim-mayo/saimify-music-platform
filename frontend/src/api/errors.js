/** The words of the server. Without an answer axios only says "Network Error": then our own words help more. */
export const getApiErrorMessage = (error, fallback = 'That did not work. Check your connection.') => {
  const message = error?.response?.data?.message || (error?.isAxiosError ? '' : error?.message)
  return typeof message === 'string' && message.trim() ? message : fallback
}

export const getApiFieldErrors = (error) => {
  const errors = error?.response?.data?.errors
  if (!Array.isArray(errors)) return {}

  return errors.reduce((fields, entry) => {
    const field = entry?.path || entry?.param || entry?.field
    if (field && entry?.msg) fields[field] = entry.msg
    return fields
  }, {})
}
