import { Component } from 'react'

/**
 * Catches the error of a page, so that only the page is lost and the music goes on. It also shows
 * when the file of a page did not arrive: no network, or the app got a new version meanwhile.
 * Give it the path as `key`, then the next page starts without the error.
 */
export default class PageBoundary extends Component {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error) {
    console.error('[Page]', error)
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <div className="empty" role="alert">
        <h2>This page did not open</h2>
        <p>Check your connection, then load it again.</p>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Load again</button>
      </div>
    )
  }
}
