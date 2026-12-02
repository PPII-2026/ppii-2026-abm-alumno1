import { useMemo, useState } from 'react'
import { api } from '../services/api'
import { useResource, useMutation } from '../hooks/useApi'
import { Panel, Field, Empty, Loading, ErrorBox, Badge, formatDate, daysUntil } from '../components/Ui'

export default function Asignaciones() {
  const vista = useResource(() => api.ropaVista.listar(), [])
  const personal = useResource(() => api.personal.listar(), [])
  const disponibles = useResource(() => api.ingresosDisponibles.listar(), [])
  const desasignadas = useResource(() => api.personalRopaDesasignada.listar(), [])
  const descontinuadas = useResource(() => api.ropaDescontinuada.listar(), [])

  const [modo, setModo] = useState('ingreso') // ingreso | numero
  const [personalId, setPersonalId] = useState('')
  const [ingresoRopaId, setIngresoRopaId] = useState('')
  const [numeroRopaId, setNumeroRopaId] = useState('')
  const [fecha, setFecha] = useState(() => new Date().toISOString().slice(0, 10))
  const [msg, setMsg] = useState(null)
  const [err, setErr] = useState(null)

  // filtros asignadas
  const [fPersona, setFPersona] = useState('')
  const [fRopa, setFRopa] = useState('')
  const [fCategoria, setFCategoria] = useState('')
  const [fVenc, setFVenc] = useState('todos')

  const refetchAll = () => { vista.refetch(); disponibles.refetch(); personal.refetch(); desasignadas.refetch(); descontinuadas.refetch() }

  const asignar = useMutation((payload) => api.personalRopaActiva.crear(payload), () => {
    refetchAll()
    setPersonalId(''); setIngresoRopaId(''); setNumeroRopaId(''); setMsg('Ropa asignada correctamente.')
  })

  const desasignar = useMutation((payload) => api.personalRopaDesasignada.crear(payload), () => {
    refetchAll(); setMsg('Ropa desasignada correctamente.')
  })

  const discontinuar = useMutation((payload) => api.ropaDescontinuada.crear(payload), () => {
    refetchAll(); setMsg('Ropa marcada como descontinuada.')
  })

  const asignadas = vista.data?.asignada || []
  const noAsignadas = vista.data?.noAsignada || []

  const personalSinAsignar = useMemo(() => {
    const pers = personal.data || []
    const conRopa = new Set(asignadas.map((a) => a.personalId))
    return pers.filter((p) => !conRopa.has(p.id))
  }, [personal.data, asignadas])

  const categorias = useMemo(() => [...new Set(asignadas.map((a) => a.categoria).filter(Boolean))].sort(), [asignadas])

  const asignadasFiltradas = useMemo(() => {
    return asignadas.filter((a) => {
      if (fPersona && String(a.personalId) !== fPersona && !(a.personal || '').toLowerCase().includes(fPersona.toLowerCase())) return false
      if (fRopa && !(a.ropa || '').toLowerCase().includes(fRopa.toLowerCase())) return false
      if (fCategoria && a.categoria !== fCategoria) return false
      if (fVenc !== 'todos') {
        const d = daysUntil(a.vencimiento)
        if (fVenc === 'vencidas' && !(d !== null && d < 0)) return false
        if (fVenc === 'por-vencer' && !(d !== null && d >= 0 && d <= 30)) return false
        if (fVenc === 'sin-vencimiento' && a.vencimiento) return false
      }
      return true
    })
  }, [asignadas, fPersona, fRopa, fCategoria, fVenc])

  const onAsignar = async (e) => {
    e.preventDefault()
    setMsg(null); setErr(null)
    if (!personalId || !fecha) { setErr('Seleccioná personal y fecha.'); return }
    const payload = { personalId: Number(personalId), fecha }
    if (modo === 'ingreso') {
      if (!ingresoRopaId) { setErr('Seleccioná un ingreso disponible.'); return }
      payload.ingresoRopaId = Number(ingresoRopaId)
    } else {
      if (!numeroRopaId) { setErr('Seleccioná un número de ropa sin asignar.'); return }
      payload.numeroRopaId = Number(numeroRopaId)
    }
    try { await asignar.run(payload) } catch (e2) { setErr(e2.message) }
  }

  const onDesasignar = async (personalRopaActivaId) => {
    setMsg(null); setErr(null)
    try { await desasignar.run({ personalRopaActivaId, fecha: new Date().toISOString().slice(0, 10) }) } catch (e2) { setErr(e2.message) }
  }

  const onDiscontinuar = async (nroId) => {
    setMsg(null); setErr(null)
    if (!window.confirm(`¿Marcar número de ropa ${nroId} como descontinuado? No podrá reasignarse.`)) return
    try { await discontinuar.run({ numeroRopaId: Number(nroId) }) } catch (e2) { setErr(e2.message) }
  }

  const loading = vista.loading || personal.loading || disponibles.loading
  const error = vista.error || personal.error || disponibles.error

  return (
    <div className="page-grid">
      <ErrorBox error={error} onRetry={refetchAll} />
      <div className="stats-grid">
        <div className="stat-card ok"><div className="stat-label">Asignadas activas</div><div className="stat-value">{loading ? '…' : asignadas.length}</div><div className="stat-detail">Prendas actualmente en uso</div></div>
        <div className="stat-card"><div className="stat-label">Números sin asignar</div><div className="stat-value">{loading ? '…' : noAsignadas.length}</div><div className="stat-detail">Disponibles para entrega</div></div>
        <div className="stat-card warn"><div className="stat-label">Personal sin asignar</div><div className="stat-value">{loading ? '…' : personalSinAsignar.length}</div><div className="stat-detail">Sin prendas activas</div></div>
        <div className="stat-card danger"><div className="stat-label">Descontinuadas</div><div className="stat-value">{descontinuadas.loading ? '…' : (descontinuadas.data || []).length}</div><div className="stat-detail">No reasignables</div></div>
      </div>

      <div className="split">
        <Panel title="Asignar ropa" subtitle="Asigná desde stock nuevo (ingreso) o re-asigná un número de ropa ya existente y no asignado.">
          <form onSubmit={onAsignar}>
            <div className="form-grid">
              <Field label="Modo de asignación">
                <select value={modo} onChange={(e) => { setModo(e.target.value); setIngresoRopaId(''); setNumeroRopaId('') }}>
                  <option value="ingreso">Desde ingreso (stock disponible)</option>
                  <option value="numero">Re-asignar número existente</option>
                </select>
              </Field>
              <Field label="Personal">
                <select value={personalId} onChange={(e) => setPersonalId(e.target.value)} required>
                  <option value="">Seleccionar personal</option>
                  {(personal.data || []).map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.apellido ? ` ${p.apellido}` : ''}</option>)}
                </select>
              </Field>
              {modo === 'ingreso' ? (
                <Field label="Ingreso disponible">
                  <select value={ingresoRopaId} onChange={(e) => setIngresoRopaId(e.target.value)} required>
                    <option value="">Seleccionar ingreso</option>
                    {(disponibles.data || []).map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.ropa}{i.categoria ? ` / ${i.categoria}` : ''}{i.talle ? ` / ${i.talle}` : ''} · disp: {i.cantidadDisponible}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : (
                <Field label="Número de ropa (sin asignar)">
                  <select value={numeroRopaId} onChange={(e) => setNumeroRopaId(e.target.value)} required>
                    <option value="">Seleccionar número de ropa</option>
                    {noAsignadas.map((n) => (
                      <option key={n.id} value={n.id}>
                        N° {n.numeroRopa ?? n.id} · {n.ropa}{n.categoria ? ` / ${n.categoria}` : ''}{n.talle ? ` / ${n.talle}` : ''}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <Field label="Fecha de asignación">
                <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
              </Field>
            </div>
            {err && <div className="inline-alert error" style={{ marginTop: 14 }}>{err}</div>}
            {msg && <div className="inline-alert success" style={{ marginTop: 14 }}>{msg}</div>}
            <div className="form-actions">
              <button type="submit" className="btn btn-primary" disabled={asignar.loading}>{asignar.loading ? 'Asignando...' : 'Asignar prenda'}</button>
            </div>
          </form>
        </Panel>

        <Panel title="Personal sin asignar" subtitle="Personas que no tienen ropa activa." flush>
          {loading ? <Loading /> : personalSinAsignar.length ? (
            <div className="alert-list">
              {personalSinAsignar.map((p) => (
                <div className="alert-item" key={p.id}>
                  <div>
                    <div className="alert-item-title">{p.nombre}{p.apellido ? ` ${p.apellido}` : ''}</div>
                    <div className="alert-item-meta">ID {p.id}</div>
                  </div>
                  <Badge tone="warn">Sin asignar</Badge>
                </div>
              ))}
            </div>
          ) : <Empty text="Todo el personal tiene asignación activa." />}
        </Panel>
      </div>

      <Panel
        title="Ropa asignada"
        subtitle="Prendas activas. Filtrá por persona, ropa, categoría o vencimiento."
        actions={<>
          <input className="input" placeholder="Persona..." value={fPersona} onChange={(e) => setFPersona(e.target.value)} />
          <input className="input" placeholder="Ropa..." value={fRopa} onChange={(e) => setFRopa(e.target.value)} />
          <select className="input" value={fCategoria} onChange={(e) => setFCategoria(e.target.value)}>
            <option value="">Todas las categorías</option>
            {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className="input" value={fVenc} onChange={(e) => setFVenc(e.target.value)}>
            <option value="todos">Todos vencimientos</option>
            <option value="por-vencer">Por vencer (30d)</option>
            <option value="vencidas">Vencidas</option>
            <option value="sin-vencimiento">Sin vencimiento</option>
          </select>
        </>}
        flush
      >
        {vista.loading ? <Loading /> : asignadasFiltradas.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Personal</th><th>Ropa</th><th>Categoría</th><th>Talle</th><th>N° Ropa</th><th>Vencimiento</th><th>Fecha</th><th>Estado</th><th></th></tr></thead>
              <tbody>
                {asignadasFiltradas.map((a) => {
                  const d = daysUntil(a.vencimiento)
                  const vTone = d === null ? 'gray' : d < 0 ? 'red' : d <= 30 ? 'warn' : 'green'
                  const vLabel = d === null ? 'Sin venc.' : d < 0 ? 'Vencida' : d <= 30 ? `Por vencer (${d}d)` : 'Vigente'
                  return (
                    <tr key={a.id}>
                      <td><strong>{a.personal || '—'}</strong></td>
                      <td>{a.ropa || '—'}</td>
                      <td>{a.categoria ? <Badge tone="blue">{a.categoria}</Badge> : '—'}</td>
                      <td>{a.talle ? <Badge tone="gray">{a.talle}</Badge> : '—'}</td>
                      <td>{a.numeroRopaId ?? '—'}</td>
                      <td><div>{formatDate(a.vencimiento)}</div><Badge tone={vTone}>{vLabel}</Badge></td>
                      <td>{formatDate(a.fecha)}</td>
                      <td><Badge tone="green">Asignada</Badge></td>
                      <td><button className="btn btn-sm btn-danger" onClick={() => onDesasignar(a.id)} disabled={desasignar.loading}>Desasignar</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No hay ropa asignada con esos filtros." />}
      </Panel>

      <div className="split">
        <Panel title="Ropa sin asignar / desasignada" subtitle="Números de ropa disponibles para re-asignar o descontinuar." flush>
          {vista.loading ? <Loading /> : noAsignadas.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>N° Ropa</th><th>Ropa</th><th>Categoría</th><th>Talle</th><th>Vencimiento</th><th></th></tr></thead>
                <tbody>
                  {noAsignadas.map((n) => (
                    <tr key={n.id}>
                      <td>{n.numeroRopa ?? n.id}</td>
                      <td><strong>{n.ropa || '—'}</strong></td>
                      <td>{n.categoria ? <Badge tone="blue">{n.categoria}</Badge> : '—'}</td>
                      <td>{n.talle ? <Badge tone="gray">{n.talle}</Badge> : '—'}</td>
                      <td>{formatDate(n.vencimiento)}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button className="btn btn-sm" onClick={() => { setModo('numero'); setNumeroRopaId(String(n.id)); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>Re-asignar</button>
                          <button className="btn btn-sm btn-danger" onClick={() => onDiscontinuar(n.id)} disabled={discontinuar.loading}>Descontinuar</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty text="No hay números de ropa sin asignar." />}
        </Panel>

        <Panel title="Ropa descontinuada" subtitle="No puede ser re-asignada. Se excluye de disponibles." flush>
          {descontinuadas.loading ? <Loading /> : (descontinuadas.data || []).length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>N° Ropa</th><th>Ropa</th><th>Categoría</th><th>Talle</th><th>Ingreso</th></tr></thead>
                <tbody>
                  {(descontinuadas.data || []).map((d) => (
                    <tr key={d.id}>
                      <td>{d.numeroRopaId}</td>
                      <td><strong>{d.ropa || '—'}</strong></td>
                      <td>{d.categoria ? <Badge tone="blue">{d.categoria}</Badge> : '—'}</td>
                      <td>{d.talle ? <Badge tone="gray">{d.talle}</Badge> : '—'}</td>
                      <td>{d.ingresoRopaId ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty text="No hay ropa descontinuada." />}
        </Panel>
      </div>

      <Panel title="Historial de desasignaciones" subtitle="Registros de ropa devuelta." flush>
        {desasignadas.loading ? <Loading /> : (desasignadas.data || []).length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Fecha</th><th>Ropa</th><th>N° Ropa</th><th>Ingreso</th></tr></thead>
              <tbody>
                {(desasignadas.data || []).map((d) => (
                  <tr key={d.id}>
                    <td>{formatDate(d.fecha)}</td>
                    <td><strong>{d.ropa || '—'}</strong></td>
                    <td>{d.numeroRopaId ?? '—'}</td>
                    <td>{d.ingresoRopaId ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No hay desasignaciones registradas." />}
      </Panel>
    </div>
  )
}
