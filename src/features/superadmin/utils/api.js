export function getAPI() {
  return (
    (typeof window !== 'undefined' && window.API_BASE) ||
    import.meta.env.VITE_API_BASE ||
    'http://localhost:5000'
  )
}
