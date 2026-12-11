import { api } from '../services/api'
import { useResource, useMutation } from './useApi'

export function usePersonalRopaPropia() {
  const resource = useResource(() => api.personalRopaPropia.listar(), [])

  const crear = useMutation(
    (payload) => api.personalRopaPropia.crear(payload),
    () => resource.refetch(),
  )

  const eliminar = useMutation(
    (id) => api.personalRopaPropia.eliminar(id),
    () => resource.refetch(),
  )

  return { ...resource, crear, eliminar }
}

export function usePersonalRopaPropiaDesasignada() {
  const resource = useResource(() => api.personalRopaPropiaDesasignada.listar(), [])

  const crear = useMutation(
    (payload) => api.personalRopaPropiaDesasignada.crear(payload),
    () => resource.refetch(),
  )

  return { ...resource, crear }
}
