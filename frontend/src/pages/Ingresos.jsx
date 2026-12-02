import { useMemo, useState } from 'react'
import { api } from '../services/api'
import { useResource, useMutation } from '../hooks/useApi'
import { Panel, Field, Empty, Loading, ErrorBox, Badge, formatDate } from '../components/Ui'

const emptyTalle = () => ({ talleId: '', cantidad: '' })
const emptyIngreso = () => ({ ropaId: '', vencimiento: '', garantia: '', talles: [emptyTalle()] })

export default function Ingresos() {
  const ingresos = useResource(() => api.ingresos.listar(), [])
  const ropa = useResource(() => api.ropa.listar(), [])
  const proveedores = useResource(() => api.proveedores.listar(), [])
  const talles = useResource(() => api.talles.listar(), [])

  const [fecha, setFecha] = useState('')
  const [proveedorId, setProveedorId] = useState('')
  const [grupos, setGrupos] = useState([emptyIngreso()])
  const [formError, setFormError] = useState(null)
  const [ok, setOk] = useState(null)

  const crear = useMutation((payload) => api.ingresos.crear(payload), () => {
    ingresos.refetch()
    setFecha(''); setProveedorId(''); setGrupos([emptyIngreso()]); setOk('Ingreso registrado correctamente.')
  })

  const setGrupo = (gi, k, v) => setGrupos((prev) => prev.map((g, i) => i === gi ? { ...g, [k]: v } : g))
  const addGrupo = () => setGrupos((prev) => [...prev, emptyIngreso()])
  const removeGrupo = (gi) => setGrupos((prev) => prev.length === 1 ? prev : prev.filter((_, i) => i !== gi))

  const setTalle = (gi, ti, k, v) => setGrupos((prev) => prev.map((g, i) => {
    if (i !== gi) return g
    return { ...g, talles: g.talles.map((t, j) => j === ti ? { ...t, [k]: v } : t) }
  }))
  const addTalle = (gi) => setGrupos((prev) => prev.map((g, i) => i === gi ? { ...g, talles: [...g.talles, emptyTalle()] } : g))
  const removeTalle = (gi, ti) => setGrupos((prev) => prev.map((g, i) => {
    if (i !== gi) return g
    return { ...g, talles: g.talles.length === 1 ? g.talles : g.talles.filter((_, j) => j !== ti) }
  }))

  const submit = async (e) => {
    e.preventDefault()
    setFormError(null); setOk(null)

    const ingresosPayload = grupos
      .filter((g) => g.ropaId)
      .map((g) => ({
        ropaId: Number(g.ropaId),
        vencimiento: g.vencimiento || null,
        garantia: g.garantia || null,
        talles: g.talles
          .filter((t) => t.cantidad)
          .map((t) => ({
            talleId: t.talleId ? Number(t.talleId) : null,
            cantidad: Number(t.cantidad),
          })),
      }))
      .filter((g) => g.talles.length > 0)

    if (!fecha || !proveedorId || !ingresosPayload.length) {
      setFormError('Completá fecha, proveedor y al menos una prenda con un talle/cantidad.')
      return
    }

    try {
      await crear.run({ fecha, proveedorId: Number(proveedorId), ingresos: ingresosPayload })
    } catch (err) {
      setFormError(err.message)
    }
  }

  const resumen = useMemo(() => {
    const list = ingresos.data || []
    const totalUnidades = list.reduce((a, i) => a + (i.cantidad || 0), 0)
    return { registros: list.length, unidades: totalUnidades }
  }, [ingresos.data])

  return (
    <div className="page-grid">
      <div className="stats-grid">
        <div className="stat-card"><div className="stat-label">Registros de ingreso</div><div className="stat-value">{ingresos.loading ? '…' : resumen.registros}</div><div className="stat-detail">Líneas ingresadas</div></div>
        <div className="stat-card ok"><div className="stat-label">Unidades ingresadas</div><div className="stat-value">{ingresos.loading ? '…' : resumen.unidades}</div><div className="stat-detail">Total histórico</div></div>
      </div>

      <Panel title="Registrar ingreso" subtitle="Cabecera: fecha y proveedor. Cada ingreso define ropa, vencimiento/garantía y sus talles con cantidad.">
        <form onSubmit={submit}>
          <div className="form-grid">
            <Field label="Fecha de ingreso">
              <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
            </Field>
            <Field label="Proveedor">
              <select value={proveedorId} onChange={(e) => setProveedorId(e.target.value)} required>
                <option value="">Seleccionar proveedor</option>
                {(proveedores.data || []).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </Field>
          </div>

          <div style={{ marginTop: 18 }}>
            <div className="section-title">Ingresos (ropa + detalle)</div>
            <div className="ingreso-items">
              {grupos.map((g, gi) => (
                <div className="ingreso-item" key={gi}>
                  <div className="ingreso-item-header">
                    <span>Ingreso {gi + 1}</span>
                    <button type="button" className="btn btn-sm btn-danger" onClick={() => removeGrupo(gi)} disabled={grupos.length === 1}>Quitar ingreso</button>
                  </div>
                  <div className="ingreso-item-grid">
                    <Field label="Ropa">
                      <select value={g.ropaId} onChange={(e) => setGrupo(gi, 'ropaId', e.target.value)} required>
                        <option value="">Seleccionar ropa</option>
                        {(ropa.data || []).map((r) => <option key={r.id} value={r.id}>{r.nombre}{r.categoria ? ` (${r.categoria})` : ''}</option>)}
                      </select>
                    </Field>
                    <Field label="Vencimiento">
                      <input type="date" value={g.vencimiento} onChange={(e) => setGrupo(gi, 'vencimiento', e.target.value)} />
                    </Field>
                    <Field label="Garantía">
                      <input type="date" value={g.garantia} onChange={(e) => setGrupo(gi, 'garantia', e.target.value)} />
                    </Field>
                  </div>

                  <div style={{ marginTop: 14 }}>
                    <div className="section-title">Talles y cantidades</div>
                    <div className="ingreso-items">
                      {g.talles.map((t, ti) => (
                        <div className="ingreso-item" key={ti} style={{ background: '#fff' }}>
                          <div className="ingreso-item-grid">
                            <Field label="Talle">
                              <select value={t.talleId} onChange={(e) => setTalle(gi, ti, 'talleId', e.target.value)}>
                                <option value="">Sin talle</option>
                                {(talles.data || []).map((ta) => <option key={ta.id} value={ta.id}>{ta.talle}</option>)}
                              </select>
                            </Field>
                            <Field label="Cantidad">
                              <input type="number" min="1" value={t.cantidad} onChange={(e) => setTalle(gi, ti, 'cantidad', e.target.value)} required />
                            </Field>
                            <div className="field" style={{ justifyContent: 'end' }}>
                              <button type="button" className="btn btn-sm btn-danger" onClick={() => removeTalle(gi, ti)} disabled={g.talles.length === 1}>Quitar talle</button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="form-actions" style={{ marginTop: 10 }}>
                      <button type="button" className="btn btn-sm" onClick={() => addTalle(gi)}>+ Agregar talle</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {formError && <div className="inline-alert error" style={{ marginTop: 14 }}>{formError}</div>}
          {ok && <div className="inline-alert success" style={{ marginTop: 14 }}>{ok}</div>}
          <div className="form-actions">
            <button type="button" className="btn" onClick={addGrupo}>+ Agregar ingreso</button>
            <button type="submit" className="btn btn-primary" disabled={crear.loading}>{crear.loading ? 'Guardando...' : 'Registrar ingreso'}</button>
          </div>
        </form>
      </Panel>

      <Panel title="Historial de ingresos" subtitle="Detalle de prendas ingresadas por lote/proveedor." actions={<button className="btn btn-sm" onClick={ingresos.refetch}>Actualizar</button>} flush>
        <ErrorBox error={ingresos.error} onRetry={ingresos.refetch} />
        {ingresos.loading ? <Loading /> : (ingresos.data || []).length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Fecha</th><th>Proveedor</th><th>Ropa</th><th>Talle</th><th>Cantidad</th><th>Vencimiento</th><th>Garantía</th><th>Lote</th></tr></thead>
              <tbody>
                {(ingresos.data || []).map((i) => (
                  <tr key={i.id}>
                    <td>{formatDate(i.fecha)}</td>
                    <td>{i.proveedor || '—'}</td>
                    <td><strong>{i.ropa || '—'}</strong></td>
                    <td>{i.talle ? <Badge tone="gray">{i.talle}</Badge> : '—'}</td>
                    <td>{i.cantidad}</td>
                    <td>{formatDate(i.vencimiento)}</td>
                    <td>{formatDate(i.garantia)}</td>
                    <td><Badge tone="blue">Lote {i.loteId}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No hay ingresos registrados." />}
      </Panel>
    </div>
  )
}
