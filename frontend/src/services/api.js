const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'

async function request(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  })
  if (res.status === 204) return null
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const msg = data?.error || `Error ${res.status}`
    throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg))
  }
  return data
}

const crud = (base) => ({
  listar: () => request(`${base}/`),
  obtener: (id) => request(`${base}/${id}`),
  crear: (body) => request(`${base}/`, { method: 'POST', body: JSON.stringify(body) }),
  actualizar: (id, body) => request(`${base}/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  eliminar: (id) => request(`${base}/${id}`, { method: 'DELETE' }),
})

export const api = {
  categorias: crud('/categorias'),
  talles: crud('/talles'),
  ropa: crud('/ropa'),
  proveedores: crud('/proveedores'),
  lotes: crud('/lotes'),
  ingresos: crud('/ingresos'),
  ingresosDisponibles: { listar: () => request('/ingresos-disponibles/') },
  ingresosDescontinuados: crud('/ingresos-descontinuados'),
  personal: crud('/personal'),
  personalRopaActiva: crud('/personal-ropa-activas'),
  personalRopaDesasignada: crud('/personal-ropa-desasignadas'),
  personalRopaPropia: crud('/personal-ropa-propias'),
  personalRopaPropiaDesasignada: crud('/personal-ropa-propias-desasignadas'),
  ropaVista: { listar: (tipo) => request(tipo ? `/ropa-vista/?tipo=${tipo}` : '/ropa-vista/') },
  numerosRopa: crud('/numeros-ropa'),
  ropaDescontinuada: crud('/ropa-descontinuadas'),
}
