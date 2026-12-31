import { create } from 'zustand'

const STORAGE_KEY = 'theme'

const getInitialTheme = () => {
  if (typeof window === 'undefined') return 'dark'
  return window.localStorage.getItem(STORAGE_KEY) === 'light' ? 'light' : 'dark'
}

// The browser paints its own bars in the colour of the page.
const BAR_COLOURS = { dark: '#000000', light: '#f6f6f6' }

export const applyTheme = (theme = getInitialTheme()) => {
  if (typeof document === 'undefined') return
  document.documentElement.setAttribute('data-theme', theme)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOURS[theme])
}

export const useThemeStore = create((set, get) => ({
  theme: getInitialTheme(),

  toggleTheme() {
    const theme = get().theme === 'dark' ? 'light' : 'dark'
    applyTheme(theme)
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, theme)
    }
    set({ theme })
    return theme
  },
}))
