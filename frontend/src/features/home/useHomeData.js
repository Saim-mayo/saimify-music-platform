import { useEffect } from 'react'
import { useHomeStore } from '@/store'

/** The lists of Home. They are asked for at every visit, the last ones stay visible until then. */
export default function useHomeData() {
  const { load, refreshHistory, ...data } = useHomeStore()

  useEffect(() => {
    void load()
    const refresh = () => { refreshHistory().catch(() => {}) }
    window.addEventListener('history:refresh', refresh)
    return () => window.removeEventListener('history:refresh', refresh)
  }, [load, refreshHistory])

  return { ...data, reload: load }
}
