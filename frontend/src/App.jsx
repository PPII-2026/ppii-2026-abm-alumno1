import { useEffect, useState } from "react";

const emptyForm = {
  legajo: "",
  nombres: "",
  apellidos: "",
  rango_id: "",
  password: "",
  reserva: false,
};

async function request(path, options) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || "No se pudo completar la solicitud.");
  }
  return result;
}

export default function App() {
  const [users, setUsers] = useState([]);
  const [ranks, setRanks] = useState([]);
  const [query, setQuery] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [rankError, setRankError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    request("/api/ranks")
      .then((result) => {
        if (active) {
          setRanks(result);
          setRankError("");
        }
      })
      .catch((cause) => {
        if (active) setRankError(cause.message);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      request(`/api/users?q=${encodeURIComponent(query)}`)
        .then((result) => {
          if (active) {
            setUsers(result);
            setError("");
          }
        })
        .catch((cause) => {
          if (active) setError(cause.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, refresh]);

  function beginCreate() {
    setEditing(null);
    setForm({ ...emptyForm, rango_id: ranks[0]?.rango_id ?? "" });
    setError("");
    setNotice("");
  }

  function beginEdit(user) {
    setEditing(user.legajo);
    setForm({
      legajo: user.legajo,
      nombres: user.nombres,
      apellidos: user.apellidos,
      rango_id: user.rango_id,
      password: "",
      reserva: user.reserva,
    });
    setError("");
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditing(null);
    setForm(emptyForm);
    setError("");
  }

  async function saveUser(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const payload = {
      nombres: form.nombres,
      apellidos: form.apellidos,
      rango_id: Number(form.rango_id),
      reserva: form.reserva,
      password: form.password,
    };
    if (!editing) payload.legajo = form.legajo;
    try {
      await request(
        editing ? `/api/users/${encodeURIComponent(editing)}` : "/api/users",
        {
          method: editing ? "PUT" : "POST",
          body: JSON.stringify(payload),
        },
      );
      setNotice(editing ? "Usuario actualizado." : "Usuario creado.");
      setForm(emptyForm);
      setEditing(null);
      setRefresh((value) => value + 1);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  async function deactivate(user) {
    if (!window.confirm(`¿Dar de baja a ${user.nombres} ${user.apellidos}?`)) {
      return;
    }
    setError("");
    setNotice("");
    try {
      await request(
        `/api/users/${encodeURIComponent(user.legajo)}/deactivate`,
        { method: "PATCH" },
      );
      setNotice(`Se dio de baja a ${user.nombres} ${user.apellidos}.`);
      setRefresh((value) => value + 1);
    } catch (cause) {
      setError(cause.message);
    }
  }

  return (
    <main className="page-shell">
      <header className="page-header">
        <div className="brand-mark" aria-hidden="true">B</div>
        <div>
          <p className="eyebrow">Administración</p>
          <h1>Gestión de usuarios</h1>
          <p className="subtitle">Personal, rangos y estado de cada usuario.</p>
        </div>
      </header>

      {(error || rankError || notice) && (
        <div className={`feedback ${error || rankError ? "feedback-error" : "feedback-success"}`} role="status">
          {error || rankError || notice}
        </div>
      )}

      <section className="panel form-panel" aria-labelledby="form-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">{editing ? "Editar ficha" : "Nuevo registro"}</p>
            <h2 id="form-heading">{editing ? "Modificar usuario" : "Crear usuario"}</h2>
          </div>
          {editing && (
            <button className="button button-quiet" type="button" onClick={cancelEdit}>
              Cancelar edición
            </button>
          )}
        </div>
        <form className="user-form" onSubmit={saveUser}>
          <label>
            Legajo
            <input
              value={form.legajo}
              onChange={(event) => setForm({ ...form, legajo: event.target.value })}
              disabled={Boolean(editing)}
              required
              autoComplete="off"
            />
          </label>
          <label>
            Nombres
            <input
              value={form.nombres}
              onChange={(event) => setForm({ ...form, nombres: event.target.value })}
              required
              autoComplete="given-name"
            />
          </label>
          <label>
            Apellidos
            <input
              value={form.apellidos}
              onChange={(event) => setForm({ ...form, apellidos: event.target.value })}
              required
              autoComplete="family-name"
            />
          </label>
          <label>
            Rango
            <select
              value={form.rango_id}
              onChange={(event) => setForm({ ...form, rango_id: event.target.value })}
              required
              disabled={!ranks.length}
            >
              <option value="" disabled>Seleccionar rango</option>
              {ranks.map((rank) => (
                <option key={rank.rango_id} value={rank.rango_id}>{rank.nombre}</option>
              ))}
            </select>
          </label>
          <label className="password-field">
            Contraseña {editing && <span className="field-note">(opcional)</span>}
            <input
              type="password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              required={!editing}
              autoComplete="new-password"
              placeholder={editing ? "Dejar vacía para conservarla" : "Contraseña inicial"}
            />
          </label>
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={form.reserva}
              onChange={(event) => setForm({ ...form, reserva: event.target.checked })}
            />
            Personal en reserva
          </label>
          <div className="form-actions">
            <button className="button button-primary" type="submit" disabled={saving || !ranks.length}>
              {saving ? "Guardando…" : editing ? "Guardar cambios" : "Crear usuario"}
            </button>
            {!ranks.length && <span className="field-note">No hay rangos disponibles.</span>}
          </div>
        </form>
      </section>

      <section className="panel list-panel" aria-labelledby="list-heading">
        <div className="section-heading list-heading">
          <div>
            <p className="eyebrow">Directorio</p>
            <h2 id="list-heading">Usuarios</h2>
          </div>
          <span className="count-badge">{users.length} {users.length === 1 ? "registro" : "registros"}</span>
        </div>
        <label className="search-field">
          <span className="search-icon" aria-hidden="true">⌕</span>
          <input
            type="search"
            placeholder="Buscar por legajo, nombre, apellido o rango…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Buscar usuarios"
          />
          {query && (
            <button className="clear-search" type="button" onClick={() => setQuery("")}>
              Limpiar
            </button>
          )}
        </label>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Legajo</th>
                <th>Nombre completo</th>
                <th>Rango</th>
                <th>Estado</th>
                <th><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.legajo} className={user.inactivo ? "row-inactive" : ""}>
                  <td className="legajo-cell">{user.legajo}</td>
                  <td>
                    <span className="person-name">{user.nombres} {user.apellidos}</span>
                    {user.reserva && <span className="reserve-label">En reserva</span>}
                  </td>
                  <td>{user.rango}</td>
                  <td>
                    <span className={`status-pill ${user.inactivo ? "status-inactive" : "status-active"}`}>
                      <span className="status-dot" />
                      {user.inactivo ? "Baja" : "Activo"}
                    </span>
                  </td>
                  <td className="actions-cell">
                    <button className="text-button" type="button" onClick={() => beginEdit(user)}>
                      Modificar
                    </button>
                    {!user.inactivo && (
                      <button className="text-button text-danger" type="button" onClick={() => deactivate(user)}>
                        Dar de baja
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && users.length === 0 && (
                <tr>
                  <td className="empty-state" colSpan="5">
                    {query ? "No se encontraron usuarios para esta búsqueda." : "Todavía no hay usuarios registrados."}
                  </td>
                </tr>
              )}
              {loading && (
                <tr><td className="empty-state" colSpan="5">Cargando usuarios…</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      <footer>Gestión de personal · Bomberos</footer>
    </main>
  );
}
