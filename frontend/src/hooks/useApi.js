import { useCallback, useEffect, useState } from 'react'

export function useResource(fetcher, deps = []) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetcher()
      setData(res)
    } catch (e) {
      setError(e.message || 'Error al cargar')
    } finally {
      setLoading(false)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  useEffect(() => { refetch() }, [refetch])

  return { data, loading, error, refetch, setData }
}

export function useMutation(action, onSuccess) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const run = async (...args) => {
    setLoading(true)
    setError(null)
    try {
      const res = await action(...args)
      onSuccess?.(res)
      return res
    } catch (e) {
      setError(e.message || 'Error')
      throw e
    } finally {
      setLoading(false)
    }
  }

  return { run, loading, error, setError }
}
