import { useMemo, useState } from 'react'
import { api } from '../services/api'
import { useResource, useMutation } from '../hooks/useApi'
import { Panel, Badge, Empty, Loading, ErrorBox, formatDate, daysUntil } from '../components/Ui'

function vencimientoTone(v) {
  const d = daysUntil(v)
  if (d === null) return { tone: 'gray', label: 'Sin vencimiento' }
  if (d < 0) return { tone: 'red', label: `Vencido (${Math.abs(d)}d)` }
  if (d <= 30) return { tone: 'warn', label: `Por vencer (${d}d)` }
  return { tone: 'green', label: 'Vigente' }
}

export default function Stock() {
  const disponibles = useResource(() => api.ingresosDisponibles.listar(), [])
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState('todos')
  const [msg, setMsg] = useState(null)
  const [err, setErr] = useState(null)

  const descontinuar = useMutation(
    (ingresoRopaId) => api.ingresosDescontinuados.crear({ ingresoRopaId, fecha: new Date().toISOString().slice(0, 10) }),
    () => { disponibles.refetch(); setMsg('Ingreso marcado como descontinuado.') },
  )

  const onDescontinuar = async (ingresoRopaId) => {
    setMsg(null); setErr(null)
    if (!window.confirm('¿Marcar este ingreso como descontinuado? Dejará de aparecer en el stock disponible.')) return
    try { await descontinuar.run(ingresoRopaId) } catch (e) { setErr(e.message) }
  }

  const items = useMemo(() => {
    let list = disponibles.data || []
    if (q.trim()) {
      const s = q.toLowerCase()
      list = list.filter((i) => [i.ropa, i.categoria, i.proveedor, i.talle].filter(Boolean).some((v) => String(v).toLowerCase().includes(s)))
    }
    if (filtro === 'por-vencer') list = list.filter((i) => { const d = daysUntil(i.vencimiento); return d !== null && d >= 0 && d <= 30 })
    if (filtro === 'vencidos') list = list.filter((i) => { const d = daysUntil(i.vencimiento); return d !== null && d < 0 })
    if (filtro === 'sin-vencimiento') list = list.filter((i) => !i.vencimiento)
    return list
  }, [disponibles.data, q, filtro])

  const stats = useMemo(() => {
    const list = disponibles.data || []
    return {
      total: list.reduce((a, i) => a + (i.cantidadDisponible || 0), 0),
      lineas: list.length,
      porVencer: list.filter((i) => { const d = daysUntil(i.vencimiento); return d !== null && d >= 0 && d <= 30 }).length,
      vencidos: list.filter((i) => { const d = daysUntil(i.vencimiento); return d !== null && d < 0 }).length,
    }
  }, [disponibles.data])

  return (
    <div className="page-grid">
      <div className="stats-grid">
        <div className="stat-card ok"><div className="stat-label">Unidades disponibles</div><div className="stat-value">{disponibles.loading ? '…' : stats.total}</div><div className="stat-detail">Stock real para asignar</div></div>
        <div className="stat-card"><div className="stat-label">Ingresos con stock</div><div className="stat-value">{disponibles.loading ? '…' : stats.lineas}</div><div className="stat-detail">Líneas con disponibilidad</div></div>
        <div className="stat-card warn"><div className="stat-label">Por vencer</div><div className="stat-value">{disponibles.loading ? '…' : stats.porVencer}</div><div className="stat-detail">Próximos 30 días</div></div>
        <div className="stat-card danger"><div className="stat-label">Vencidos</div><div className="stat-value">{disponibles.loading ? '…' : stats.vencidos}</div><div className="stat-detail">Revisar urgencia</div></div>
      </div>

      <Panel
        title="Stock disponible"
        subtitle="Cantidad disponible = ingresado - asignado en números de ropa. Solo muestra ingresos con disponibilidad."
        actions={<>
          <input className="input" placeholder="Buscar ropa, categoría, proveedor..." value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="todos">Todos</option>
            <option value="por-vencer">Por vencer (30d)</option>
            <option value="vencidos">Vencidos</option>
            <option value="sin-vencimiento">Sin vencimiento</option>
          </select>
          <button className="btn btn-sm" onClick={disponibles.refetch}>Actualizar</button>
        </>}
        flush
      >
        <ErrorBox error={disponibles.error} onRetry={disponibles.refetch} />
        {err && <div className="inline-alert error" style={{ margin: '12px 20px 0' }}>{err}</div>}
        {msg && <div className="inline-alert success" style={{ margin: '12px 20px 0' }}>{msg}</div>}
        {disponibles.loading ? <Loading /> : items.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Ropa</th><th>Categoría</th><th>Talle</th><th>Proveedor</th><th>Fecha ingreso</th><th>Vencimiento</th><th>Garantía</th><th>Ingresado</th><th>Usado</th><th>Disponible</th><th>Estado</th></tr></thead>
              <tbody>
                {items.map((i) => {
                  const v = vencimientoTone(i.vencimiento)
                  return (
                    <tr key={i.id}>
                      <td><strong>{i.ropa || '—'}</strong></td>
                      <td>{i.categoria ? <Badge tone="blue">{i.categoria}</Badge> : '—'}</td>
                      <td>{i.talle ? <Badge tone="gray">{i.talle}</Badge> : '—'}</td>
                      <td>{i.proveedor || '—'}</td>
                      <td>{formatDate(i.fecha)}</td>
                      <td>{formatDate(i.vencimiento)}</td>
                      <td>{formatDate(i.garantia)}</td>
                      <td>{i.cantidad}</td>
                      <td>{i.usados}</td>
                      <td><strong>{i.cantidadDisponible}</strong></td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                          <Badge tone={v.tone}>{v.label}</Badge>
                          {v.tone === 'red' && (
                            <button className="btn btn-sm btn-danger" onClick={() => onDescontinuar(i.id)} disabled={descontinuar.loading}>Descontinuar</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No hay stock disponible con los filtros actuales." />}
      </Panel>
    </div>
  )
}
