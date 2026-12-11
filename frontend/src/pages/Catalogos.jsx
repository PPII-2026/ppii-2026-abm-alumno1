import { useState } from 'react'
import { api } from '../services/api'
import { useResource, useMutation } from '../hooks/useApi'
import { Panel, Field, Empty, Loading, ErrorBox, Badge } from '../components/Ui'

function CrudSection({ title, subtitle, resource, service, columns, formFields, toPayload, initial }) {
  const [form, setForm] = useState(initial)
  const [err, setErr] = useState(null)
  const crear = useMutation((payload) => service.crear(payload), () => { resource.refetch(); setForm(initial) })
  const eliminar = useMutation((id) => service.eliminar(id), () => resource.refetch())

  const submit = async (e) => {
    e.preventDefault()
    setErr(null)
    try {
      await crear.run(toPayload(form))
    } catch (e2) { setErr(e2.message) }
  }

  const onEliminar = async (id) => {
    setErr(null)
    try { await eliminar.run(id) } catch (e2) { setErr(e2.message) }
  }

  return (
    <Panel title={title} subtitle={subtitle}>
      <form onSubmit={submit} style={{ marginBottom: 16 }}>
        <div className="form-grid">
          {formFields.map((f) => (
            <Field key={f.key} label={f.label}>
              {f.type === 'select' ? (
                <select value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} required={f.required}>
                  <option value="">Seleccionar</option>
                  {(f.options || []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : (
                <input type={f.type || 'text'} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} required={f.required} placeholder={f.placeholder} />
              )}
            </Field>
          ))}
        </div>
        {err && <div className="inline-alert error" style={{ marginTop: 12 }}>{err}</div>}
        <div className="form-actions">
          <button className="btn btn-primary" type="submit" disabled={crear.loading}>{crear.loading ? 'Guardando...' : 'Agregar'}</button>
        </div>
      </form>

      <ErrorBox error={resource.error} onRetry={resource.refetch} />
      {resource.loading ? <Loading /> : (resource.data || []).length ? (
        <div className="table-wrap">
          <table>
            <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}<th></th></tr></thead>
            <tbody>
              {(resource.data || []).map((row) => (
                <tr key={row.id}>
                  {columns.map((c) => <td key={c.key}>{c.render ? c.render(row) : (row[c.key] ?? '—')}</td>)}
                  <td><button className="btn btn-sm btn-danger" onClick={() => onEliminar(row.id)} disabled={eliminar.loading}>Eliminar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty />}
    </Panel>
  )
}

export default function Catalogos() {
  const categorias = useResource(() => api.categorias.listar(), [])
  const talles = useResource(() => api.talles.listar(), [])
  const ropa = useResource(() => api.ropa.listar(), [])
  const proveedores = useResource(() => api.proveedores.listar(), [])
  const personal = useResource(() => api.personal.listar(), [])

  const catOpts = (categorias.data || []).map((c) => ({ value: c.id, label: c.nombre }))

  return (
    <div className="page-grid">
      <div className="split">
        <CrudSection
          title="Categorías"
          subtitle="Clasificación de prendas. No se pueden eliminar si tienen ropa asociada."
          resource={categorias}
          service={api.categorias}
          columns={[{ key: 'id', label: 'ID' }, { key: 'nombre', label: 'Nombre' }]}
          formFields={[{ key: 'nombre', label: 'Nombre', required: true, placeholder: 'Ej: Invierno' }]}
          toPayload={(f) => ({ nombre: f.nombre })}
          initial={{ nombre: '' }}
        />
        <CrudSection
          title="Talles"
          subtitle="Talles disponibles para ingresos. No se pueden eliminar si tienen ingresos asociados."
          resource={talles}
          service={api.talles}
          columns={[{ key: 'id', label: 'ID' }, { key: 'talle', label: 'Talle' }]}
          formFields={[{ key: 'talle', label: 'Talle', required: true, placeholder: 'Ej: M, L, XL' }]}
          toPayload={(f) => ({ talle: f.talle })}
          initial={{ talle: '' }}
        />
      </div>

      <CrudSection
        title="Ropa"
        subtitle="Prendas del catálogo con su categoría."
        resource={ropa}
        service={api.ropa}
        columns={[
          { key: 'id', label: 'ID' },
          { key: 'nombre', label: 'Nombre' },
          { key: 'categoria', label: 'Categoría', render: (r) => r.categoria ? <Badge tone="blue">{r.categoria}</Badge> : '—' },
        ]}
        formFields={[
          { key: 'nombre', label: 'Nombre', required: true, placeholder: 'Ej: Campera táctica' },
          { key: 'categoriaId', label: 'Categoría', type: 'select', options: catOpts },
        ]}
        toPayload={(f) => ({ nombre: f.nombre, categoriaId: f.categoriaId ? Number(f.categoriaId) : null })}
        initial={{ nombre: '', categoriaId: '' }}
      />

      <div className="split">
        <CrudSection
          title="Proveedores"
          subtitle="Proveedores de ingresos."
          resource={proveedores}
          service={api.proveedores}
          columns={[
            { key: 'id', label: 'ID' },
            { key: 'nombre', label: 'Nombre' },
            { key: 'email', label: 'Email' },
            { key: 'telefono', label: 'Teléfono' },
            { key: 'descripcion', label: 'Descripción' },
          ]}
          formFields={[
            { key: 'nombre', label: 'Nombre', required: true, placeholder: 'Nombre del proveedor' },
            { key: 'email', label: 'Email', type: 'email', placeholder: 'proveedor@correo.com' },
            { key: 'telefono', label: 'Teléfono', type: 'tel', placeholder: 'Ej: 11 5555-5555' },
            { key: 'descripcion', label: 'Descripción', placeholder: 'Descripción del proveedor' },
          ]}
          toPayload={(f) => ({
            nombre: f.nombre,
            email: f.email || null,
            telefono: f.telefono || null,
            descripcion: f.descripcion || null,
          })}
          initial={{ nombre: '', email: '', telefono: '', descripcion: '' }}
        />
        <CrudSection
          title="Personal"
          subtitle="Personas a las que se asigna ropa."
          resource={personal}
          service={api.personal}
          columns={[
            { key: 'id', label: 'ID' },
            { key: 'legajo', label: 'Legajo' },
            { key: 'nombre', label: 'Nombre' },
            { key: 'apellido', label: 'Apellido' },
          ]}
          formFields={[
            { key: 'legajo', label: 'Legajo', type: 'number', placeholder: 'Ej: 1234' },
            { key: 'nombre', label: 'Nombre', required: true, placeholder: 'Nombre' },
            { key: 'apellido', label: 'Apellido', placeholder: 'Apellido' },
          ]}
          toPayload={(f) => ({
            nombre: f.nombre,
            apellido: f.apellido || null,
            legajo: f.legajo ? Number(f.legajo) : null,
          })}
          initial={{ legajo: '', nombre: '', apellido: '' }}
        />
      </div>
    </div>
  )
}
