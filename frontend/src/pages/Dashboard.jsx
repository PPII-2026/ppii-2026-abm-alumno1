import { useMemo } from 'react'
import { api } from '../services/api'
import { useResource } from '../hooks/useApi'
import { Panel, StatCard, Badge, Empty, Loading, ErrorBox, formatDate, daysUntil } from '../components/Ui'

export default function Dashboard({ onNavigate }) {
  const ingresos = useResource(() => api.ingresos.listar(), [])
  const disponibles = useResource(() => api.ingresosDisponibles.listar(), [])
  const vista = useResource(() => api.ropaVista.listar(), [])
  const personal = useResource(() => api.personal.listar(), [])
  const activas = useResource(() => api.personalRopaActiva.listar(), [])
  const desasignadas = useResource(() => api.personalRopaDesasignada.listar(), [])

  const loading = ingresos.loading || disponibles.loading || vista.loading || personal.loading || activas.loading || desasignadas.loading
  const error = ingresos.error || disponibles.error || vista.error || personal.error || activas.error || desasignadas.error

  const refetchAll = () => {
    ingresos.refetch(); disponibles.refetch(); vista.refetch(); personal.refetch(); activas.refetch(); desasignadas.refetch()
  }

  const stats = useMemo(() => {
    const disp = disponibles.data || []
    const asig = vista.data?.asignada || []
    const noAsig = vista.data?.noAsignada || []
    const pers = personal.data || []
    const act = activas.data || []
    const des = desasignadas.data || []
    const desIds = new Set(des.map((d) => d.personalRopaActivaId))
    const activasVigentes = act.filter((a) => !desIds.has(a.id))
    const personalConRopa = new Set(activasVigentes.map((a) => a.personalId))
    const sinAsignar = pers.filter((p) => !personalConRopa.has(p.id))
    const stockTotal = disp.reduce((acc, i) => acc + (i.cantidadDisponible || 0), 0)
    const porVencerStock = disp.filter((i) => {
      const d = daysUntil(i.vencimiento)
      return d !== null && d <= 30 && d >= 0
    })
    const vencidosStock = disp.filter((i) => {
      const d = daysUntil(i.vencimiento)
      return d !== null && d < 0
    })
    return { stockTotal, asignadas: asig.length, noAsignadas: noAsig.length, sinAsignar, porVencerStock, vencidosStock, activasVigentes }
  }, [disponibles.data, vista.data, personal.data, activas.data, desasignadas.data])

  const asignadas = vista.data?.asignada || []
  const asignadasPorVencer = useMemo(() => asignadas.filter((a) => {
    const d = daysUntil(a.vencimiento)
    return d !== null && d <= 30
  }), [asignadas])

  return (
    <div className="page-grid">
      <ErrorBox error={error} onRetry={refetchAll} />
      <div className="stats-grid">
        <StatCard label="Stock disponible" value={loading ? '…' : stats.stockTotal} detail={`${(disponibles.data || []).length} ingresos con disponibilidad`} tone="ok" />
        <StatCard label="Ropa asignada" value={loading ? '…' : stats.asignadas} detail="Prendas activas en personal" tone="blue" />
        <StatCard label="Ropa sin asignar" value={loading ? '…' : stats.noAsignadas} detail="Números disponibles para asignar" />
        <StatCard label="Personal sin asignar" value={loading ? '…' : stats.sinAsignar.length} detail={`de ${(personal.data || []).length} personas`} tone={stats.sinAsignar.length ? 'warn' : 'ok'} />
        <StatCard label="Stock por vencer" value={loading ? '…' : stats.porVencerStock.length} detail="En próximos 30 días" tone={stats.porVencerStock.length ? 'warn' : ''} />
        <StatCard label="Stock vencido" value={loading ? '…' : stats.vencidosStock.length} detail="Con vencimiento pasado" tone={stats.vencidosStock.length ? 'danger' : ''} />
      </div>

      <div className="split">
        <Panel title="Ropa por vencer asignada" subtitle="Prendas asignadas con vencimiento próximo o vencido" actions={<button className="btn btn-sm" onClick={() => onNavigate?.('asignaciones')}>Ver asignaciones</button>} flush>
          {loading ? <Loading /> : asignadasPorVencer.length ? (
            <div className="alert-list">
              {asignadasPorVencer.map((a) => {
                const d = daysUntil(a.vencimiento)
                const vencido = d < 0
                return (
                  <div className="alert-item" key={a.id}>
                    <div>
                      <div className="alert-item-title">{a.ropa || 'Ropa'} {a.talle ? `· Talle ${a.talle}` : ''} {a.categoria ? `· ${a.categoria}` : ''}</div>
                      <div className="alert-item-meta">Personal: {a.personal || '—'} · N° {a.numeroRopaId ?? '—'} · Vence: {formatDate(a.vencimiento)}</div>
                    </div>
                    <Badge tone={vencido ? 'red' : 'warn'}>{vencido ? `Vencido hace ${Math.abs(d)}d` : `En ${d}d`}</Badge>
                  </div>
                )
              })}
            </div>
          ) : <Empty text="No hay ropa asignada con vencimiento próximo." />}
        </Panel>

        <Panel title="Alertas de vencimiento en stock" subtitle="Ingresos con disponibilidad y vencimiento próximo o vencido" actions={<button className="btn btn-sm" onClick={() => onNavigate?.('stock')}>Ver stock</button>} flush>
          {loading ? <Loading /> : (stats.porVencerStock.length || stats.vencidosStock.length) ? (
            <div className="alert-list">
              {[...stats.vencidosStock, ...stats.porVencerStock].map((i) => {
                const d = daysUntil(i.vencimiento)
                const vencido = d < 0
                return (
                  <div className="alert-item" key={i.id}>
                    <div>
                      <div className="alert-item-title">{i.ropa || 'Ropa'} {i.talle ? `· Talle ${i.talle}` : ''} {i.categoria ? `· ${i.categoria}` : ''}</div>
                      <div className="alert-item-meta">Proveedor: {i.proveedor || '—'} · Disponible: {i.cantidadDisponible} · Vence: {formatDate(i.vencimiento)}</div>
                    </div>
                    <Badge tone={vencido ? 'red' : 'warn'}>{vencido ? `Vencido hace ${Math.abs(d)}d` : `En ${d}d`}</Badge>
                  </div>
                )
              })}
            </div>
          ) : <Empty text="No hay ropa con vencimiento próximo en stock." />}
        </Panel>

      </div>

      <div className="split">
        <Panel title="Personal sin asignar" subtitle="Personas sin ropa activa asignada actualmente" actions={<button className="btn btn-sm" onClick={() => onNavigate?.('asignaciones')}>Asignar</button>} flush>
          {loading ? <Loading /> : stats.sinAsignar.length ? (
            <div className="alert-list">
              {stats.sinAsignar.map((p) => (
                <div className="alert-item" key={p.id}>
                  <div>
                    <div className="alert-item-title">{p.nombre}{p.apellido ? ` ${p.apellido}` : ''}</div>
                    <div className="alert-item-meta">ID {p.id} · Sin prendas activas</div>
                  </div>
                  <Badge tone="warn">Sin asignar</Badge>
                </div>
              ))}
            </div>
          ) : <Empty text="Todo el personal tiene al menos una prenda asignada." />}
        </Panel>
        <Panel title="Resumen rápido" subtitle="Información clave para operar" flush>
          <div className="alert-list">
            <div className="alert-item"><div><div className="alert-item-title">Stock disponible</div><div className="alert-item-meta">Unidades listas para asignar</div></div><Badge tone="green">{stats.stockTotal}</Badge></div>
            <div className="alert-item"><div><div className="alert-item-title">Asignadas activas</div><div className="alert-item-meta">Prendas en uso por personal</div></div><Badge tone="blue">{stats.asignadas}</Badge></div>
            <div className="alert-item"><div><div className="alert-item-title">Números sin asignar</div><div className="alert-item-meta">Ropa física disponible</div></div><Badge tone="gray">{stats.noAsignadas}</Badge></div>
            <div className="alert-item"><div><div className="alert-item-title">Asignadas por vencer</div><div className="alert-item-meta">Vencen en 30 días o ya vencieron</div></div><Badge tone={asignadasPorVencer.length ? 'warn' : 'green'}>{asignadasPorVencer.length}</Badge></div>
          </div>
        </Panel>
      </div>

      <Panel title="Ropa asignada actualmente" subtitle="Detalle de prendas activas en personal" flush>
        {loading ? <Loading /> : asignadas.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Personal</th><th>Ropa</th><th>Categoría</th><th>Talle</th><th>N° Ropa</th><th>Vencimiento</th><th>Fecha asignación</th><th>Estado</th></tr></thead>
              <tbody>
                {asignadas.map((a) => (
                  <tr key={a.id}>
                    <td><strong>{a.personal || '—'}</strong></td>
                    <td>{a.ropa || '—'}</td>
                    <td>{a.categoria ? <Badge tone="blue">{a.categoria}</Badge> : '—'}</td>
                    <td>{a.talle ? <Badge tone="gray">{a.talle}</Badge> : '—'}</td>
                    <td>{a.numeroRopaId ?? '—'}</td>
                    <td>{formatDate(a.vencimiento)}</td>
                    <td>{formatDate(a.fecha)}</td>
                    <td><Badge tone="green">Asignada</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No hay ropa asignada actualmente." />}
      </Panel>
    </div>
  )
}
