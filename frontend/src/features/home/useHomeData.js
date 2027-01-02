import { useEffect } from 'react'
import { useHomeStore } from '@/store'

/** The lists of Home. They are asked for at every visit, the last ones stay visible until then. */
export default function useHomeData() {
  const { open, leave, load, ...data } = useHomeStore()

  useEffect(() => {
    void open()
    return leave
  }, [open, leave])

  return { ...data, reload: load }
}
