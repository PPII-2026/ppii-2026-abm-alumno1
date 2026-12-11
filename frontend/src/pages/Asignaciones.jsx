import { useMemo, useState } from 'react'
import { api } from '../services/api'
import { useResource, useMutation } from '../hooks/useApi'
import { usePersonalRopaPropia, usePersonalRopaPropiaDesasignada } from '../hooks/usePersonalRopaPropia'
import { Panel, Field, Empty, Loading, ErrorBox, Badge, formatDate, daysUntil } from '../components/Ui'

export default function Asignaciones() {
  const vista = useResource(() => api.ropaVista.listar(), [])
  const personal = useResource(() => api.personal.listar(), [])
  const disponibles = useResource(() => api.ingresosDisponibles.listar(), [])
  const desasignadas = useResource(() => api.personalRopaDesasignada.listar(), [])
  const descontinuadas = useResource(() => api.ropaDescontinuada.listar(), [])
  const ropas = useResource(() => api.ropa.listar(), [])
  const ropasPropias = usePersonalRopaPropia()
  const bajasRopaPropia = usePersonalRopaPropiaDesasignada()

  const [msg, setMsg] = useState(null)
  const [err, setErr] = useState(null)

  // listado / modal de personal
  const [buscarPersonal, setBuscarPersonal] = useState('')
  const [buscarLegajo, setBuscarLegajo] = useState('')
  const [filtroPersonal, setFiltroPersonal] = useState('todos')
  const [personaModal, setPersonaModal] = useState(null)
  const [modalModo, setModalModo] = useState('ingreso') // ingreso | numero | propia
  const [modalIngresoRopaId, setModalIngresoRopaId] = useState('')
  const [modalNumeroRopaId, setModalNumeroRopaId] = useState('')
  const [modalRopaPropiaId, setModalRopaPropiaId] = useState('')
  const [modalFecha, setModalFecha] = useState(() => new Date().toISOString().slice(0, 10))
  const [modalRopa, setModalRopa] = useState('')
  const [modalCategoria, setModalCategoria] = useState('')
  const [modalMsg, setModalMsg] = useState(null)
  const [modalErr, setModalErr] = useState(null)

  // filtros asignadas
  const [fPersona, setFPersona] = useState('')
  const [fLegajo, setFLegajo] = useState('')
  const [fRopa, setFRopa] = useState('')
  const [fCategoria, setFCategoria] = useState('')
  const [fVenc, setFVenc] = useState('todos')

  const refetchAll = () => { vista.refetch(); disponibles.refetch(); personal.refetch(); desasignadas.refetch(); descontinuadas.refetch(); ropasPropias.refetch(); bajasRopaPropia.refetch() }

  const asignar = useMutation(
    (payload) => api.personalRopaActiva.crear(payload),
    () => { refetchAll() },
  )

  const desasignar = useMutation((payload) => api.personalRopaDesasignada.crear(payload), () => {
    refetchAll()
  })

  const discontinuar = useMutation((payload) => api.ropaDescontinuada.crear(payload), () => {
    refetchAll(); setMsg('Ropa marcada como descontinuada.')
  })

  const asignadasEmpresa = useMemo(() => vista.data?.asignada || [], [vista.data])
  const noAsignadas = useMemo(() => vista.data?.noAsignada || [], [vista.data])

  const idsRopaPropiaDesasignada = useMemo(
    () => new Set((bajasRopaPropia.data || []).map((b) => b.personalRopaPropiaId)),
    [bajasRopaPropia.data],
  )

  const ropasPropiasActivas = useMemo(
    () => (ropasPropias.data || []).filter((r) => !idsRopaPropiaDesasignada.has(r.id)),
    [ropasPropias.data, idsRopaPropiaDesasignada],
  )

  const asignadas = useMemo(() => [
    ...asignadasEmpresa.map((a) => ({ ...a, origen: 'empresa', uid: `empresa-${a.id}` })),
    ...ropasPropiasActivas.map((r) => ({ ...r, origen: 'propia', uid: `propia-${r.id}` })),
  ], [asignadasEmpresa, ropasPropiasActivas])

  const personalSinAsignar = useMemo(() => {
    const pers = personal.data || []
    const conRopa = new Set(asignadas.map((a) => a.personalId))
    return pers.filter((p) => !conRopa.has(p.id))
  }, [personal.data, asignadas])

  const categorias = useMemo(() => [...new Set(asignadas.map((a) => a.categoria).filter(Boolean))].sort(), [asignadas])

  const asignacionesPorPersona = useMemo(() => {
    const mapa = new Map()
    asignadas.forEach((a) => {
      const lista = mapa.get(a.personalId) || []
      lista.push(a)
      mapa.set(a.personalId, lista)
    })
    return mapa
  }, [asignadas])

  const legajoPorPersonal = useMemo(() => {
    const mapa = new Map()
    ;(personal.data || []).forEach((p) => mapa.set(p.id, p.legajo))
    return mapa
  }, [personal.data])

  const personalListado = useMemo(() => {
    let lista = (personal.data || []).map((p) => ({
      ...p,
      asignaciones: asignacionesPorPersona.get(p.id) || [],
    }))

    const busqueda = buscarPersonal.trim().toLowerCase()
    if (busqueda) {
      lista = lista.filter((p) => `${p.nombre || ''} ${p.apellido || ''}`.toLowerCase().includes(busqueda))
    }

    const legajo = buscarLegajo.trim()
    if (legajo) {
      lista = lista.filter((p) => String(p.legajo ?? '').includes(legajo))
    }

    if (filtroPersonal === 'sin-asignaciones') {
      lista = lista.filter((p) => p.asignaciones.length === 0)
    }

    return lista
  }, [personal.data, asignacionesPorPersona, buscarPersonal, buscarLegajo, filtroPersonal])

  const categoriasDisponibles = useMemo(() => (
    [...new Set([
      ...(disponibles.data || []),
      ...noAsignadas,
      ...(ropas.data || []),
    ].map((i) => i.categoria).filter(Boolean))].sort()
  ), [disponibles.data, noAsignadas, ropas.data])

  const modalDisponibles = useMemo(() => {
    let lista = disponibles.data || []
    const busqueda = modalRopa.trim().toLowerCase()
    if (busqueda) lista = lista.filter((i) => (i.ropa || '').toLowerCase().includes(busqueda))
    if (modalCategoria) lista = lista.filter((i) => i.categoria === modalCategoria)
    return lista
  }, [disponibles.data, modalRopa, modalCategoria])

  const modalNumeros = useMemo(() => {
    let lista = noAsignadas
    const busqueda = modalRopa.trim().toLowerCase()
    if (busqueda) lista = lista.filter((n) => (n.ropa || '').toLowerCase().includes(busqueda))
    if (modalCategoria) lista = lista.filter((n) => n.categoria === modalCategoria)
    return lista
  }, [noAsignadas, modalRopa, modalCategoria])

  const modalRopasPropias = useMemo(() => {
    let lista = ropas.data || []
    const busqueda = modalRopa.trim().toLowerCase()
    if (busqueda) lista = lista.filter((r) => (r.nombre || '').toLowerCase().includes(busqueda))
    if (modalCategoria) lista = lista.filter((r) => r.categoria === modalCategoria)
    return lista
  }, [ropas.data, modalRopa, modalCategoria])

  const asignacionesPersona = useMemo(
    () => (personaModal ? asignacionesPorPersona.get(personaModal.id) || [] : []),
    [personaModal, asignacionesPorPersona],
  )

  const asignadasFiltradas = useMemo(() => {
    const legajo = fLegajo.trim()

    return asignadas.filter((a) => {
      if (fPersona && String(a.personalId) !== fPersona && !(a.personal || '').toLowerCase().includes(fPersona.toLowerCase())) return false
      if (legajo && !String(legajoPorPersonal.get(a.personalId) ?? '').includes(legajo)) return false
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
  }, [asignadas, legajoPorPersonal, fPersona, fLegajo, fRopa, fCategoria, fVenc])

  const abrirPersona = (p) => {
    setPersonaModal(p)
    setModalModo('ingreso')
    setModalIngresoRopaId('')
    setModalNumeroRopaId('')
    setModalRopaPropiaId('')
    setModalFecha(new Date().toISOString().slice(0, 10))
    setModalRopa('')
    setModalCategoria('')
    setModalMsg(null)
    setModalErr(null)
  }

  const cerrarPersona = () => {
    setPersonaModal(null)
    setModalMsg(null)
    setModalErr(null)
  }

  const onAsignarModal = async (e) => {
    e.preventDefault()
    setModalMsg(null); setModalErr(null)
    if (!personaModal) { setModalErr('Seleccioná un personal.'); return }
    if (!modalFecha) { setModalErr('Seleccioná una fecha.'); return }

    if (modalModo === 'propia') {
      if (!modalRopaPropiaId) { setModalErr('Seleccioná una prenda del catálogo.'); return }

      try {
        await ropasPropias.crear.run({
          personalId: Number(personaModal.id),
          ropaId: Number(modalRopaPropiaId),
          fecha: modalFecha,
        })
        setModalRopaPropiaId('')
        setModalMsg('Ropa propia asignada correctamente.')
      } catch (e2) { setModalErr(e2.message) }

      return
    }

    const payload = { personalId: Number(personaModal.id), fecha: modalFecha }

    if (modalModo === 'ingreso') {
      if (!modalIngresoRopaId) { setModalErr('Seleccioná un ingreso disponible.'); return }
      payload.ingresoRopaId = Number(modalIngresoRopaId)
    } else {
      if (!modalNumeroRopaId) { setModalErr('Seleccioná un número de ropa sin asignar.'); return }
      payload.numeroRopaId = Number(modalNumeroRopaId)
    }

    try {
      await asignar.run(payload)
      setModalIngresoRopaId('')
      setModalNumeroRopaId('')
      setModalMsg('Ropa asignada correctamente.')
    } catch (e2) { setModalErr(e2.message) }
  }

  const onDesasignar = async (personalRopaActivaId) => {
    setMsg(null); setErr(null)
    try { await desasignar.run({ personalRopaActivaId, fecha: new Date().toISOString().slice(0, 10) }) } catch (e2) { setErr(e2.message) }
  }

  const onDesasignarModal = async (personalRopaActivaId) => {
    setModalMsg(null); setModalErr(null)
    try {
      await desasignar.run({ personalRopaActivaId, fecha: new Date().toISOString().slice(0, 10) })
      setModalMsg('Ropa desasignada correctamente.')
    } catch (e2) { setModalErr(e2.message) }
  }

  const onDesasignarPropia = async (personalRopaPropiaId) => {
    setMsg(null); setErr(null)
    try { await bajasRopaPropia.crear.run({ personalRopaPropiaId, fecha: new Date().toISOString().slice(0, 10) }) } catch (e2) { setErr(e2.message) }
  }

  const onDesasignarPropiaModal = async (personalRopaPropiaId) => {
    setModalMsg(null); setModalErr(null)
    try {
      await bajasRopaPropia.crear.run({ personalRopaPropiaId, fecha: new Date().toISOString().slice(0, 10) })
      setModalMsg('Ropa propia desasignada correctamente.')
    } catch (e2) { setModalErr(e2.message) }
  }

  const onDiscontinuar = async (nroId) => {
    setMsg(null); setErr(null)
    if (!window.confirm(`¿Marcar número de ropa ${nroId} como descontinuado? No podrá reasignarse.`)) return
    try { await discontinuar.run({ numeroRopaId: Number(nroId) }) } catch (e2) { setErr(e2.message) }
  }

  const loading = vista.loading || personal.loading || disponibles.loading || ropas.loading || ropasPropias.loading || bajasRopaPropia.loading
  const error = vista.error || personal.error || disponibles.error || ropas.error || ropasPropias.error || bajasRopaPropia.error

  return (
    <div className="page-grid">
      <ErrorBox error={error} onRetry={refetchAll} />
      {err && <div className="inline-alert error">{err}</div>}
      {msg && <div className="inline-alert success">{msg}</div>}
      <div className="stats-grid">
        <div className="stat-card ok"><div className="stat-label">Asignadas activas</div><div className="stat-value">{loading ? '…' : asignadas.length}</div><div className="stat-detail">Prendas de empresa y propias en uso</div></div>
        <div className="stat-card"><div className="stat-label">Números sin asignar</div><div className="stat-value">{loading ? '…' : noAsignadas.length}</div><div className="stat-detail">Disponibles para entrega</div></div>
        <div className="stat-card warn"><div className="stat-label">Personal sin asignar</div><div className="stat-value">{loading ? '…' : personalSinAsignar.length}</div><div className="stat-detail">Sin prendas activas</div></div>
        <div className="stat-card danger"><div className="stat-label">Descontinuadas</div><div className="stat-value">{descontinuadas.loading ? '…' : (descontinuadas.data || []).length}</div><div className="stat-detail">No reasignables</div></div>
      </div>

      <Panel
        title="Personal y asignaciones"
        subtitle="Buscá personal, revisá sus asignaciones activas y asigná ropa nueva (desde ingreso), re-asigná un número existente o registrá ropa propia."
        actions={<>
          <input className="input" placeholder="Buscar por nombre o apellido..." value={buscarPersonal} onChange={(e) => setBuscarPersonal(e.target.value)} />
          <input className="input" placeholder="Legajo..." value={buscarLegajo} onChange={(e) => setBuscarLegajo(e.target.value)} />
          <select className="input" value={filtroPersonal} onChange={(e) => setFiltroPersonal(e.target.value)}>
            <option value="todos">Todo el personal</option>
            <option value="sin-asignaciones">Sin asignaciones</option>
          </select>
        </>}
        flush
      >
        {loading ? <Loading /> : personalListado.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Nombre y apellido</th><th>Legajo</th><th>Asignaciones</th><th></th></tr></thead>
              <tbody>
                {personalListado.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.nombre}{p.apellido ? ` ${p.apellido}` : ''}</strong></td>
                    <td>{p.legajo ?? '—'}</td>
                    <td><Badge tone={p.asignaciones.length ? 'green' : 'warn'}>{p.asignaciones.length}</Badge></td>
                    <td>
                      <button className="btn btn-sm" onClick={() => abrirPersona(p)} disabled={personal.loading}>Ver asignaciones</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No hay personal con esos filtros." />}
      </Panel>

      {personaModal && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => { if (e.target === e.currentTarget) cerrarPersona() }}
        >
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-personal-title">
            <div className="modal-header">
              <div>
                <h2 id="modal-personal-title">{personaModal.nombre}{personaModal.apellido ? ` ${personaModal.apellido}` : ''}</h2>
                <p>{personaModal.legajo != null ? `Legajo: ${personaModal.legajo} · ` : ''}Asignaciones activas y opciones para asignar ropa.</p>
              </div>
              <button className="btn btn-sm" onClick={cerrarPersona}>Cerrar</button>
            </div>

            <div className="modal-body">
              {modalErr && <div className="inline-alert error" style={{ marginBottom: 14 }}>{modalErr}</div>}
              {modalMsg && <div className="inline-alert success" style={{ marginBottom: 14 }}>{modalMsg}</div>}

              <div className="section-title">Asignaciones activas</div>
              {asignacionesPersona.length ? (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Ropa</th><th>Origen</th><th>Categoría</th><th>Talle</th><th>N° Ropa</th><th>Vencimiento</th><th>Fecha</th><th></th></tr></thead>
                    <tbody>
                      {asignacionesPersona.map((a) => {
                        const d = daysUntil(a.vencimiento)
                        const vTone = d === null ? 'gray' : d < 0 ? 'red' : d <= 30 ? 'warn' : 'green'
                        const vLabel = d === null ? 'Sin venc.' : d < 0 ? 'Vencida' : d <= 30 ? `Por vencer (${d}d)` : 'Vigente'
                        return (
                          <tr key={a.uid ?? a.id}>
                            <td><strong>{a.ropa || '—'}</strong></td>
                            <td><Badge tone={a.origen === 'propia' ? 'blue' : 'green'}>{a.origen === 'propia' ? 'Propia' : 'Empresa'}</Badge></td>
                            <td>{a.categoria ? <Badge tone="blue">{a.categoria}</Badge> : '—'}</td>
                            <td>{a.talle ? <Badge tone="gray">{a.talle}</Badge> : '—'}</td>
                            <td>{a.numeroRopaId ?? '—'}</td>
                            <td><div>{formatDate(a.vencimiento)}</div><Badge tone={vTone}>{vLabel}</Badge></td>
                            <td>{formatDate(a.fecha)}</td>
                            <td>
                              {a.origen === 'propia' ? (
                                <button className="btn btn-sm btn-danger" onClick={() => onDesasignarPropiaModal(a.id)} disabled={bajasRopaPropia.crear.loading}>Desasignar</button>
                              ) : (
                                <button className="btn btn-sm btn-danger" onClick={() => onDesasignarModal(a.id)} disabled={desasignar.loading}>Desasignar</button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ) : <Empty text="Este personal no tiene asignaciones activas." />}

              <div className="section-title" style={{ marginTop: 18 }}>Asignar ropa</div>
              <form onSubmit={onAsignarModal}>
                <div className="form-grid">
                  <Field label="Modo de asignación">
                    <select value={modalModo} onChange={(e) => { setModalModo(e.target.value); setModalIngresoRopaId(''); setModalNumeroRopaId(''); setModalRopaPropiaId('') }}>
                      <option value="ingreso">Desde ingreso (stock disponible)</option>
                      <option value="numero">Re-asignar número existente</option>
                      <option value="propia">Ropa propia del personal</option>
                    </select>
                  </Field>
                  <Field label="Fecha de asignación">
                    <input type="date" value={modalFecha} onChange={(e) => setModalFecha(e.target.value)} required />
                  </Field>
                  <Field label="Filtrar por ropa">
                    <input className="input" placeholder="Nombre de ropa..." value={modalRopa} onChange={(e) => setModalRopa(e.target.value)} />
                  </Field>
                  <Field label="Filtrar por categoría">
                    <select value={modalCategoria} onChange={(e) => setModalCategoria(e.target.value)}>
                      <option value="">Todas las categorías</option>
                      {categoriasDisponibles.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </Field>
                  {modalModo === 'ingreso' && (
                    <Field label="Ingreso disponible">
                      <select value={modalIngresoRopaId} onChange={(e) => setModalIngresoRopaId(e.target.value)} required>
                        <option value="">Seleccionar ingreso</option>
                        {modalDisponibles.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.ropa}{i.categoria ? ` / ${i.categoria}` : ''}{i.talle ? ` / ${i.talle}` : ''} · disp: {i.cantidadDisponible}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                  {modalModo === 'numero' && (
                    <Field label="Número de ropa (sin asignar)">
                      <select value={modalNumeroRopaId} onChange={(e) => setModalNumeroRopaId(e.target.value)} required>
                        <option value="">Seleccionar número de ropa</option>
                        {modalNumeros.map((n) => (
                          <option key={n.id} value={n.id}>
                            N° {n.numeroRopa ?? n.id} · {n.ropa}{n.categoria ? ` / ${n.categoria}` : ''}{n.talle ? ` / ${n.talle}` : ''}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                  {modalModo === 'propia' && (
                    <Field label="Prenda propia (catálogo)">
                      <select value={modalRopaPropiaId} onChange={(e) => setModalRopaPropiaId(e.target.value)} required>
                        <option value="">Seleccionar prenda</option>
                        {modalRopasPropias.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.nombre}{r.categoria ? ` / ${r.categoria}` : ''}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                </div>
                {!modalDisponibles.length && modalModo === 'ingreso' && <div className="kbd-hint" style={{ marginTop: 10 }}>No hay ingresos disponibles con los filtros actuales.</div>}
                {!modalNumeros.length && modalModo === 'numero' && <div className="kbd-hint" style={{ marginTop: 10 }}>No hay números de ropa sin asignar con los filtros actuales.</div>}
                {!modalRopasPropias.length && modalModo === 'propia' && (
                  <div className="kbd-hint" style={{ marginTop: 10 }}>
                    {(ropas.data || []).length
                      ? 'No hay prendas en el catálogo con los filtros actuales.'
                      : 'No hay prendas en el catálogo. Cargalas desde Catálogos.'}
                  </div>
                )}
                <div className="form-actions">
                  <button type="submit" className="btn btn-primary" disabled={asignar.loading || ropasPropias.crear.loading}>
                    {asignar.loading || ropasPropias.crear.loading
                      ? 'Asignando...'
                      : modalModo === 'ingreso'
                        ? 'Asignar ropa nueva'
                        : modalModo === 'numero'
                          ? 'Re-asignar ropa'
                          : 'Asignar ropa propia'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      <Panel
        title="Ropa asignada"
        subtitle="Prendas activas de la empresa y propias del personal. Filtrá por persona, ropa, categoría o vencimiento."
        actions={<>
          <input className="input" placeholder="Persona..." value={fPersona} onChange={(e) => setFPersona(e.target.value)} />
          <input className="input" placeholder="Legajo..." value={fLegajo} onChange={(e) => setFLegajo(e.target.value)} />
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
              <thead><tr><th>Personal</th><th>Ropa</th><th>Origen</th><th>Categoría</th><th>Talle</th><th>N° Ropa</th><th>Vencimiento</th><th>Fecha</th><th>Estado</th><th></th></tr></thead>
              <tbody>
                {asignadasFiltradas.map((a) => {
                  const d = daysUntil(a.vencimiento)
                  const vTone = d === null ? 'gray' : d < 0 ? 'red' : d <= 30 ? 'warn' : 'green'
                  const vLabel = d === null ? 'Sin venc.' : d < 0 ? 'Vencida' : d <= 30 ? `Por vencer (${d}d)` : 'Vigente'
                  return (
                    <tr key={a.uid ?? a.id}>
                      <td>
                        <strong>{a.personal || '—'}</strong>
                        {legajoPorPersonal.get(a.personalId) != null && (
                          <div className="kbd-hint">Legajo: {legajoPorPersonal.get(a.personalId)}</div>
                        )}
                      </td>
                      <td>{a.ropa || '—'}</td>
                      <td><Badge tone={a.origen === 'propia' ? 'blue' : 'green'}>{a.origen === 'propia' ? 'Propia' : 'Empresa'}</Badge></td>
                      <td>{a.categoria ? <Badge tone="blue">{a.categoria}</Badge> : '—'}</td>
                      <td>{a.talle ? <Badge tone="gray">{a.talle}</Badge> : '—'}</td>
                      <td>{a.numeroRopaId ?? '—'}</td>
                      <td><div>{formatDate(a.vencimiento)}</div><Badge tone={vTone}>{vLabel}</Badge></td>
                      <td>{formatDate(a.fecha)}</td>
                      <td><Badge tone="green">Asignada</Badge></td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {a.origen === 'propia' ? (
                            <button className="btn btn-sm btn-danger" onClick={() => onDesasignarPropia(a.id)} disabled={bajasRopaPropia.crear.loading}>Desasignar</button>
                          ) : (
                            <>
                              <button className="btn btn-sm btn-danger" onClick={() => onDesasignar(a.id)} disabled={desasignar.loading}>Desasignar</button>
                              {d !== null && d < 0 && a.numeroRopaId != null && (
                                <button className="btn btn-sm btn-danger" onClick={() => onDiscontinuar(a.numeroRopaId)} disabled={discontinuar.loading}>Descontinuar</button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No hay ropa asignada con esos filtros." />}
      </Panel>

      <Panel title="Ropa sin asignar / desasignada" subtitle="Números de ropa sin asignar. Se re-asignan desde el personal o se pueden descontinuar." flush>
         {vista.loading ? <Loading /> : noAsignadas.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>N° Ropa</th><th>Ropa</th><th>Categoría</th><th>Talle</th><th>Vencimiento</th><th>Estado</th><th></th></tr></thead>
                <tbody>
                  {noAsignadas.map((n) => {
                    const d = daysUntil(n.vencimiento)
                    const vTone = d === null ? 'gray' : d < 0 ? 'red' : d <= 30 ? 'warn' : 'green'
                    const vLabel = d === null ? 'Sin venc.' : d < 0 ? 'Vencida' : d <= 30 ? `Por vencer (${d}d)` : 'Vigente'
                    return (
                      <tr key={n.id}>
                        <td>{n.numeroRopa ?? n.id}</td>
                        <td><strong>{n.ropa || '—'}</strong></td>
                        <td>{n.categoria ? <Badge tone="blue">{n.categoria}</Badge> : '—'}</td>
                        <td>{n.talle ? <Badge tone="gray">{n.talle}</Badge> : '—'}</td>
                        <td>{formatDate(n.vencimiento)}</td>
                        <td><Badge tone={vTone}>{vLabel}</Badge></td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button className="btn btn-sm btn-danger" onClick={() => onDiscontinuar(n.id)} disabled={discontinuar.loading}>Descontinuar</button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : <Empty text="No hay números de ropa sin asignar." />}
        </Panel>

      {/* <div className="split">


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
      </div> */}

      {/* <Panel title="Historial de desasignaciones" subtitle="Registros de ropa devuelta." flush>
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
      </Panel> */}
    </div>
  )
}
