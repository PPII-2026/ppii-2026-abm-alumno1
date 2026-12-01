import { useEffect, useState } from "react";

const emptyForm = {
  legajo: "",
  nombres: "",
  apellidos: "",
  rango_id: "",
  password: "",
  reserva: false,
};

const RECENTLY_LOADED_DAYS = 7;

function wasRecentlyLoaded(item) {
  if (!item.fecha_carga) return false;
  const timestamp = Date.parse(`${item.fecha_carga.replace(" ", "T")}Z`);
  const age = Date.now() - timestamp;
  return Number.isFinite(timestamp) && age >= 0 && age <= RECENTLY_LOADED_DAYS * 24 * 60 * 60 * 1000;
}

async function request(path, options) {
  const response = await fetch(path, {
    ...options,
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || "No se pudo completar la solicitud.");
    error.status = response.status;
    throw error;
  }
  return result;
}

function Login({ onLogin, initialError = "" }) {
  const [legajo, setLegajo] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(initialError);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const user = await request("/api/login", {
        method: "POST",
        body: JSON.stringify({ legajo, password }),
      });
      const loginError = onLogin(user);
      if (loginError) setError(loginError);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-card" aria-labelledby="login-heading">
        <div className="login-brand">
          <div className="brand-mark" aria-hidden="true">B</div>
          <div>
            <p className="eyebrow">Bomberos</p>
            <h1 id="login-heading">Iniciar sesión</h1>
          </div>
        </div>
        <form className="login-form" onSubmit={handleSubmit}>
          <label>
            Legajo
            <input
              value={legajo}
              onChange={(event) => setLegajo(event.target.value)}
              required
              autoComplete="username"
              placeholder="Ingrese su legajo"
            />
          </label>
          <label>
            Contraseña
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              autoComplete="current-password"
              placeholder="Ingrese su contraseña"
            />
          </label>
          {error && <div className="feedback feedback-error" role="alert">{error}</div>}
          <button className="button button-primary login-button" type="submit" disabled={loading}>
            {loading ? "Ingresando…" : "Ingresar"}
          </button>
        </form>
      </section>
    </main>
  );
}

function UsersSection() {
  const [users, setUsers] = useState([]);
  const [ranks, setRanks] = useState([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [reserveFilter, setReserveFilter] = useState("");
  const [rankFilter, setRankFilter] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [rankError, setRankError] = useState("");
  const [notice, setNotice] = useState("");
  const filteredUsers = users.filter((user) => {
    const matchesStatus = !statusFilter
      || (statusFilter === "active" ? !user.inactivo : user.inactivo);
    const matchesReserve = !reserveFilter
      || (reserveFilter === "yes" ? user.reserva : !user.reserva);
    const matchesRank = !rankFilter || String(user.rango_id) === rankFilter;
    return matchesStatus && matchesReserve && matchesRank;
  });
  const hasFilters = Boolean(query || statusFilter || reserveFilter || rankFilter);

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
    if (!window.confirm(`¿Dar de baja a ${user.nombres} ${user.apellidos}?`)) return;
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
    <div className="content-stack">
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
          {editing ? (
            <button className="button button-quiet" type="button" onClick={cancelEdit}>Cancelar edición</button>
          ) : (
            <button className="button button-quiet" type="button" onClick={beginCreate}>Nuevo usuario</button>
          )}
        </div>
        <form className="user-form" onSubmit={saveUser}>
          <label>Legajo<input value={form.legajo} onChange={(event) => setForm({ ...form, legajo: event.target.value })} disabled={Boolean(editing)} required /></label>
          <label>Nombres<input value={form.nombres} onChange={(event) => setForm({ ...form, nombres: event.target.value })} required /></label>
          <label>Apellidos<input value={form.apellidos} onChange={(event) => setForm({ ...form, apellidos: event.target.value })} required /></label>
          <label>Rango
            <select value={form.rango_id} onChange={(event) => setForm({ ...form, rango_id: event.target.value })} required disabled={!ranks.length}>
              <option value="" disabled>Seleccionar rango</option>
              {ranks.map((rank) => <option key={rank.rango_id} value={rank.rango_id}>{rank.nombre}</option>)}
            </select>
          </label>
          <label className="password-field">Contraseña {editing && <span className="field-note">(opcional)</span>}
            <input type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required={!editing} placeholder={editing ? "Dejar vacía para conservarla" : "Contraseña inicial"} />
          </label>
          <label className="checkbox-field"><input type="checkbox" checked={form.reserva} onChange={(event) => setForm({ ...form, reserva: event.target.checked })} />Personal en reserva</label>
          <div className="form-actions">
            <button className="button button-primary" type="submit" disabled={saving || !ranks.length}>{saving ? "Guardando…" : editing ? "Guardar cambios" : "Crear usuario"}</button>
            {!ranks.length && <span className="field-note">No hay rangos disponibles.</span>}
          </div>
        </form>
      </section>
      <section className="panel list-panel" aria-labelledby="list-heading">
        <div className="section-heading list-heading">
          <div><p className="eyebrow">Directorio</p><h2 id="list-heading">Usuarios</h2></div>
          <span className="count-badge">{filteredUsers.length} de {users.length} usuarios</span>
        </div>
        <div className="user-filters">
          <label className="user-search">
            <span className="search-icon" aria-hidden="true">⌕</span>
            <input type="search" placeholder="Buscar legajo, nombre o rango…" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar usuarios" />
          </label>
          <label>Estado
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">Todos los estados</option>
              <option value="active">Activo</option>
              <option value="inactive">De baja</option>
            </select>
          </label>
          <label>Reserva
            <select value={reserveFilter} onChange={(event) => setReserveFilter(event.target.value)}>
              <option value="">Con y sin reserva</option>
              <option value="yes">En reserva</option>
              <option value="no">Sin reserva</option>
            </select>
          </label>
          <label>Rango
            <select value={rankFilter} onChange={(event) => setRankFilter(event.target.value)}>
              <option value="">Todos los rangos</option>
              {ranks.map((rank) => <option key={rank.rango_id} value={rank.rango_id}>{rank.nombre}</option>)}
            </select>
          </label>
          {hasFilters && (
            <button className="button button-quiet clear-user-filters" type="button" onClick={() => {
              setQuery("");
              setStatusFilter("");
              setReserveFilter("");
              setRankFilter("");
            }}>Limpiar filtros</button>
          )}
        </div>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Legajo</th><th>Nombre completo</th><th>Rango</th><th>Estado</th><th><span className="sr-only">Acciones</span></th></tr></thead>
            <tbody>
              {filteredUsers.map((user) => (
                <tr key={user.legajo} className={user.inactivo ? "row-inactive" : ""}>
                  <td className="legajo-cell">{user.legajo}</td>
                  <td><span className="person-name">{user.nombres} {user.apellidos}</span>{user.reserva && <span className="reserve-label">En reserva</span>}</td>
                  <td>{user.rango}</td>
                  <td><span className={`status-pill ${user.inactivo ? "status-inactive" : "status-active"}`}><span className="status-dot" />{user.inactivo ? "Baja" : "Activo"}</span></td>
                  <td className="actions-cell"><button className="text-button" type="button" onClick={() => beginEdit(user)}>Modificar</button>{!user.inactivo && <button className="text-button text-danger" type="button" onClick={() => deactivate(user)}>Dar de baja</button>}</td>
                </tr>
              ))}
              {!loading && filteredUsers.length === 0 && <tr><td className="empty-state" colSpan="5">{hasFilters ? "No hay usuarios que coincidan con los filtros seleccionados." : "Todavía no hay usuarios registrados."}</td></tr>}
              {loading && <tr><td className="empty-state" colSpan="5">Cargando usuarios…</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function UserHistorySection() {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    request("/api/user-history")
      .then((result) => {
        if (active) {
          setHistory(result);
          setError("");
        }
      })
      .catch((cause) => {
        if (active) setError(cause.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function actionLabel(entry) {
    if (entry.tipo === "permisos") return "Cambio de permisos";
    return ({
      alta: "Alta",
      modificacion: "Modificación",
      baja: "Baja",
    })[entry.accion] || entry.accion;
  }

  return (
    <section className="panel list-panel">
      {error && <div className="feedback feedback-error" role="alert">{error}</div>}
      <div className="section-heading list-heading">
        <div><p className="eyebrow">Auditoría</p><h2>Historial de usuarios y permisos</h2></div>
        <span className="count-badge">{history.length} movimientos</span>
      </div>
      <p className="permission-help">Se registran altas, modificaciones, bajas y cambios de permisos con el usuario que realizó cada acción.</p>
      <div className="table-scroll">
        <table className="history-table">
          <thead><tr><th>Fecha</th><th>Tipo</th><th>Movimiento</th><th>Usuario afectado</th><th>Realizado por</th><th>Detalle</th></tr></thead>
          <tbody>
            {history.map((entry) => (
              <tr key={entry.historial_id}>
                <td>{entry.fecha}</td>
                <td>{entry.tipo === "permisos" ? "Permisos" : "Usuario"}</td>
                <td><span className={`movement-pill movement-${entry.accion}`}>{actionLabel(entry)}</span></td>
                <td className="legajo-cell">{entry.usuario_nombre}<small className="table-subtext">{entry.legajo}</small></td>
                <td>{entry.actor_nombre}<small className="table-subtext">{entry.actor_legajo}</small></td>
                <td><details className="history-details"><summary>Ver datos</summary><div className="history-snapshots">
                  {entry.datos_anteriores && <div><strong>Antes</strong><pre>{JSON.stringify(JSON.parse(entry.datos_anteriores), null, 2)}</pre></div>}
                  {entry.datos_nuevos && <div><strong>Después</strong><pre>{JSON.stringify(JSON.parse(entry.datos_nuevos), null, 2)}</pre></div>}
                </div></details></td>
              </tr>
            ))}
            {!loading && !history.length && <tr><td className="empty-state" colSpan="6">Todavía no hay cambios registrados.</td></tr>}
            {loading && <tr><td className="empty-state" colSpan="6">Cargando historial…</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function PermissionsSection() {
  const [permissions, setPermissions] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedLegajo, setSelectedLegajo] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true);
    try {
      const [permissionList, userList] = await Promise.all([
        request("/api/permissions"),
        request("/api/user-permissions"),
      ]);
      setPermissions(permissionList);
      setUsers(userList);
      if (!selectedLegajo && userList[0]) selectUser(userList[0], false);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function selectUser(user, clearNotice = true) {
    setSelectedLegajo(user.legajo);
    setSelectedIds(user.permissions.map((permission) => permission.perm_id));
    if (clearNotice) {
      setNotice("");
      setError("");
    }
  }

  function togglePermission(permId) {
    setSelectedIds((current) => current.includes(permId)
      ? current.filter((id) => id !== permId)
      : [...current, permId]);
  }

  async function savePermissions() {
    if (!selectedLegajo) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const updated = await request(
        `/api/users/${encodeURIComponent(selectedLegajo)}/permissions`,
        { method: "PUT", body: JSON.stringify({ perm_ids: selectedIds }) },
      );
      setUsers((current) => current.map((user) => user.legajo === updated.legajo ? updated : user));
      selectUser(updated);
      setNotice(`Permisos actualizados para ${updated.nombres} ${updated.apellidos}.`);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  const selectedUser = users.find((user) => user.legajo === selectedLegajo);

  return (
    <div className="permissions-layout">
      {(error || notice) && <div className={`feedback ${error ? "feedback-error" : "feedback-success"} permissions-feedback`} role="status">{error || notice}</div>}
      <section className="panel permission-users">
        <div className="section-heading"><div><p className="eyebrow">Asignaciones</p><h2>Usuarios</h2></div></div>
        {loading ? <p className="muted-state">Cargando usuarios…</p> : (
          <div className="permission-user-list">
            {users.map((user) => (
              <button className={`permission-user ${selectedLegajo === user.legajo ? "selected" : ""}`} type="button" key={user.legajo} onClick={() => selectUser(user)}>
                <span className="permission-avatar">{user.nombres.charAt(0)}{user.apellidos.charAt(0)}</span>
                <span><strong>{user.nombres} {user.apellidos}</strong><small>{user.legajo} · {user.rango}</small></span>
                <span className="permission-count">{user.permissions.length}</span>
              </button>
            ))}
          </div>
        )}
      </section>
      <section className="panel permission-editor">
        <div className="section-heading"><div><p className="eyebrow">Permisos predefinidos</p><h2>{selectedUser ? `${selectedUser.nombres} ${selectedUser.apellidos}` : "Seleccione un usuario"}</h2></div></div>
        {selectedUser ? (
          <>
            <p className="permission-help">Marque los permisos que estarán disponibles para este usuario.</p>
            <div className="permission-cards">
              {permissions.map((permission) => (
                <label className="permission-card" key={permission.perm_id}>
                  <input type="checkbox" checked={selectedIds.includes(permission.perm_id)} onChange={() => togglePermission(permission.perm_id)} />
                  <span><strong>{permission.nombre}</strong><small>{permission.descripcion || "Sin descripción."}</small></span>
                </label>
              ))}
            </div>
            <button className="button button-primary" type="button" onClick={savePermissions} disabled={saving}>{saving ? "Guardando…" : "Guardar permisos"}</button>
          </>
        ) : <p className="muted-state">No hay usuarios disponibles.</p>}
      </section>
    </div>
  );
}

function InventorySection() {
  const [tab, setTab] = useState("items");
  const [categories, setCategories] = useState([]);
  const [states, setStates] = useState([]);
  const [items, setItems] = useState([]);
  const [history, setHistory] = useState([]);
  const [itemSearch, setItemSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [categoryForm, setCategoryForm] = useState({ nombre: "", iniciales: "" });
  const [form, setForm] = useState({
    ropatipo_id: "",
    estado_id: "",
    fecha_garantia: "",
    fecha_vencimiento: "",
    cantidad: 1,
  });
  const [editingId, setEditingId] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [showItemForm, setShowItemForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const filteredItems = items.filter((item) => {
    const search = itemSearch.trim().toLocaleLowerCase();
    const matchesSearch = !search
      || item.serial.toLocaleLowerCase().includes(search)
      || item.categoria.toLocaleLowerCase().includes(search)
      || item.estado.toLocaleLowerCase().includes(search);
    const matchesCategory = !categoryFilter
      || item.ropatipo_id === Number(categoryFilter);
    const matchesState = !stateFilter
      || item.estado_id === Number(stateFilter);
    return matchesSearch && matchesCategory && matchesState;
  });
  const hasActiveFilters = Boolean(itemSearch || categoryFilter || stateFilter);
  const selectedItems = items.filter(
    (item) => selectedIds.includes(item.ropa_id) && !item.inactivo,
  );
  const selectableFilteredItems = filteredItems.filter((item) => !item.inactivo);
  const allFilteredSelected = selectableFilteredItems.length > 0
    && selectableFilteredItems.every((item) => selectedIds.includes(item.ropa_id));

  async function loadInventory() {
    setLoading(true);
    try {
      const [categoryList, stateList, itemList, historyList] = await Promise.all([
        request("/api/clothing/categories"),
        request("/api/clothing/states"),
        request("/api/clothing/items"),
        request("/api/clothing/history"),
      ]);
      setCategories(categoryList);
      setStates(stateList);
      setItems(itemList);
      setHistory(historyList);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadInventory();
  }, []);

  function beginCreateItem() {
    setEditingId(null);
    const availableState = states.find(
      (state) => state.nombre.toLocaleLowerCase() === "disponible",
    );
    setForm({
      ropatipo_id: categories[0]?.ropatipo_id ?? "",
      estado_id: availableState?.estado_id ?? states[0]?.estado_id ?? "",
      fecha_garantia: "",
      fecha_vencimiento: "",
      cantidad: 1,
    });
    setShowItemForm(true);
    setError("");
    setNotice("");
  }

  function beginEditItem(item) {
    setEditingId(item.ropa_id);
    setForm({
      ropatipo_id: item.ropatipo_id,
      estado_id: item.estado_id,
      fecha_garantia: item.fecha_garantia || "",
      fecha_vencimiento: item.fecha_vencimiento || "",
      cantidad: 1,
    });
    setShowItemForm(true);
    setError("");
    setNotice("");
  }

  function cancelItemForm() {
    setEditingId(null);
    setShowItemForm(false);
  }

  async function saveCategory(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const created = await request("/api/clothing/categories", {
        method: "POST",
        body: JSON.stringify(categoryForm),
      });
      setCategories((current) => [...current, created].sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setCategoryForm({ nombre: "", iniciales: "" });
      setNotice(`Categoría ${created.nombre} creada.`);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveItem(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const payload = {
      estado_id: Number(form.estado_id),
      fecha_garantia: form.fecha_garantia,
      fecha_vencimiento: form.fecha_vencimiento,
    };
    if (!editingId) {
      payload.ropatipo_id = Number(form.ropatipo_id);
      payload.cantidad = Number(form.cantidad);
    }
    try {
      const saved = await request(
        editingId ? `/api/clothing/items/${editingId}` : "/api/clothing/items/bulk",
        {
          method: editingId ? "PUT" : "POST",
          body: JSON.stringify(payload),
        },
      );
      const savedItems = editingId ? [saved] : saved;
      setItems((current) => editingId
        ? current.map((existing) => existing.ropa_id === saved.ropa_id ? saved : existing)
        : [...current, ...savedItems].sort((a, b) => a.categoria.localeCompare(b.categoria) || a.serial.localeCompare(b.serial, undefined, { numeric: true })));
      const notice = editingId
        ? `Prenda ${saved.serial} modificada.`
        : savedItems.length === 1
          ? `Prenda ${savedItems[0].serial} cargada al stock.`
          : `${savedItems.length} prendas cargadas, desde ${savedItems[0].serial} hasta ${savedItems[savedItems.length - 1].serial}.`;
      setNotice(notice);
      cancelItemForm();
      try {
        setHistory(await request("/api/clothing/history"));
      } catch (cause) {
        setError(`La prenda se guardó, pero no se pudo actualizar el historial: ${cause.message}`);
      }
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  async function deactivateItem(item) {
    if (!window.confirm(`¿Dar de baja la prenda ${item.serial}?`)) return;
    setError("");
    setNotice("");
    try {
      const updated = await request(
        `/api/clothing/items/${item.ropa_id}/deactivate`,
        { method: "PATCH" },
      );
      setItems((current) => current.map((existing) => existing.ropa_id === item.ropa_id ? updated : existing));
      setSelectedIds((current) => current.filter((id) => id !== item.ropa_id));
      setNotice(`Prenda ${item.serial} dada de baja.`);
      try {
        setHistory(await request("/api/clothing/history"));
      } catch (cause) {
        setError(`La baja se registró, pero no se pudo actualizar el historial: ${cause.message}`);
      }
    } catch (cause) {
      setError(cause.message);
    }
  }

  function toggleVisibleItems(checked) {
    const visibleIds = new Set(selectableFilteredItems.map((item) => item.ropa_id));
    setSelectedIds((current) => checked
      ? [...new Set([...current, ...visibleIds])]
      : current.filter((id) => !visibleIds.has(id)));
  }

  function toggleItemSelection(ropaId, checked) {
    setSelectedIds((current) => checked
      ? [...new Set([...current, ropaId])]
      : current.filter((id) => id !== ropaId));
  }

  async function printSelectedLabels() {
    if (!selectedItems.length) return;
    window.print();
    if (!window.confirm("¿Se completó la impresión o se guardó el PDF correctamente?")) return;
    setPrinting(true);
    setError("");
    setNotice("");
    try {
      const updatedItems = await request("/api/clothing/printed", {
        method: "POST",
        body: JSON.stringify({ ropa_ids: selectedItems.map((item) => item.ropa_id) }),
      });
      const updatesById = new Map(updatedItems.map((item) => [item.ropa_id, item]));
      setItems((current) => current.map((item) => updatesById.get(item.ropa_id) || item));
      setSelectedIds((current) => current.filter((id) => !updatesById.has(id)));
      setNotice(`${updatedItems.length} etiqueta${updatedItems.length === 1 ? "" : "s"} marcada${updatedItems.length === 1 ? "" : "s"} como impresa${updatedItems.length === 1 ? "" : "s"}.`);
      try {
        setHistory(await request("/api/clothing/history"));
      } catch (cause) {
        setError(`Se guardó el estado de impresión, pero no se pudo actualizar el historial: ${cause.message}`);
      }
    } catch (cause) {
      setError(cause.message);
    } finally {
      setPrinting(false);
    }
  }

  return (
    <div className="content-stack">
      {(error || notice) && (
        <div className={`feedback ${error ? "feedback-error" : "feedback-success"}`} role="status">
          {error || notice}
        </div>
      )}
      <section className="panel inventory-panel">
        <div className="section-heading inventory-heading">
          <div><p className="eyebrow">Inventario de ropa</p><h2>Stock de prendas</h2></div>
          <span className="count-badge">{items.filter((item) => !item.inactivo).length} prendas activas</span>
        </div>
        <div className="inventory-tabs" role="tablist" aria-label="Secciones de stock">
          <button type="button" className={tab === "items" ? "selected" : ""} onClick={() => setTab("items")}>Prendas</button>
          <button type="button" className={tab === "categories" ? "selected" : ""} onClick={() => setTab("categories")}>Categorías</button>
          <button type="button" className={tab === "labels" ? "selected" : ""} onClick={() => setTab("labels")}>Etiquetas</button>
          <button type="button" className={tab === "history" ? "selected" : ""} onClick={() => setTab("history")}>Historial</button>
        </div>

        {tab === "categories" && (
          <div className="inventory-section">
            <div className="section-heading"><div><p className="eyebrow">Clasificación</p><h2>Categorías de prendas</h2></div></div>
            <form className="category-form" onSubmit={saveCategory}>
              <label>Nombre<input value={categoryForm.nombre} onChange={(event) => setCategoryForm({ ...categoryForm, nombre: event.target.value })} placeholder="Ej.: Casco" required /></label>
              <label>Iniciales<input value={categoryForm.iniciales} onChange={(event) => setCategoryForm({ ...categoryForm, iniciales: event.target.value.toUpperCase() })} placeholder="Ej.: CA" maxLength="5" required /></label>
              <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Guardando…" : "Crear categoría"}</button>
            </form>
            <p className="permission-help">Las iniciales generan el serial secuencial de cada prenda, por ejemplo CA-1, CA-2.</p>
            {loading ? <p className="muted-state">Cargando categorías…</p> : (
              <div className="category-grid">
                {categories.map((category) => (
                  <article className="category-card" key={category.ropatipo_id}>
                    <span className="category-initials">{category.iniciales}</span>
                    <div><strong>{category.nombre}</strong><small>Prefijo de serial: {category.iniciales}</small></div>
                  </article>
                ))}
                {!categories.length && <p className="muted-state">Todavía no hay categorías.</p>}
              </div>
            )}
          </div>
        )}

        {tab === "items" && (
          <div className="inventory-section">
            <div className="section-heading"><div><p className="eyebrow">Existencias</p><h2>Prendas cargadas</h2></div>
              <button className="button button-primary" type="button" onClick={beginCreateItem} disabled={!categories.length || !states.length}>Nueva prenda</button>
            </div>
            {!categories.length && <p className="muted-state">Primero cree una categoría para cargar prendas.</p>}
            {showItemForm && (
              <form className="inventory-form" onSubmit={saveItem}>
                <label>Categoría
                  <select value={form.ropatipo_id} onChange={(event) => setForm({ ...form, ropatipo_id: event.target.value })} disabled={Boolean(editingId)} required>
                    {categories.map((category) => <option key={category.ropatipo_id} value={category.ropatipo_id}>{category.nombre} ({category.iniciales})</option>)}
                  </select>
                </label>
                <label>Estado
                  <select value={form.estado_id} onChange={(event) => setForm({ ...form, estado_id: event.target.value })} required>
                    {states.map((state) => <option key={state.estado_id} value={state.estado_id}>{state.nombre}</option>)}
                  </select>
                </label>
                <label>Fin de garantía<input type="date" value={form.fecha_garantia} onChange={(event) => setForm({ ...form, fecha_garantia: event.target.value })} /></label>
                <label>Vencimiento<input type="date" value={form.fecha_vencimiento} onChange={(event) => setForm({ ...form, fecha_vencimiento: event.target.value })} /></label>
                {!editingId && <label>Cantidad a cargar<input type="number" min="1" max="500" step="1" value={form.cantidad} onChange={(event) => setForm({ ...form, cantidad: event.target.value })} required /></label>}
                <div className="form-actions">
                  <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Guardando…" : editingId ? "Guardar cambios" : "Cargar prendas"}</button>
                  <button className="button button-quiet" type="button" onClick={cancelItemForm}>Cancelar</button>
                  {editingId && <span className="field-note">El serial y la categoría no se modifican.</span>}
                </div>
              </form>
            )}
            {showItemForm && !editingId && <p className="permission-help">El estado y las fechas seleccionadas se aplicarán a todas las prendas del lote. La carga máxima es de 500 por operación.</p>}
            <div className="inventory-filters" aria-label="Buscar y filtrar prendas">
              <label className="inventory-search">
                <span aria-hidden="true">⌕</span>
                <input
                  type="search"
                  placeholder="Buscar por serial, categoría o estado"
                  value={itemSearch}
                  onChange={(event) => setItemSearch(event.target.value)}
                  aria-label="Buscar prendas"
                />
              </label>
              <label>
                Categoría
                <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                  <option value="">Todas las categorías</option>
                  {categories.map((category) => <option key={category.ropatipo_id} value={category.ropatipo_id}>{category.nombre}</option>)}
                </select>
              </label>
              <label>
                Estado
                <select value={stateFilter} onChange={(event) => setStateFilter(event.target.value)}>
                  <option value="">Todos los estados</option>
                  {states.map((state) => <option key={state.estado_id} value={state.estado_id}>{state.nombre}</option>)}
                </select>
              </label>
              {hasActiveFilters && (
                <button className="button button-quiet clear-inventory-filters" type="button" onClick={() => { setItemSearch(""); setCategoryFilter(""); setStateFilter(""); }}>
                  Limpiar filtros
                </button>
              )}
            </div>
            <p className="inventory-result-count">Mostrando {filteredItems.length} de {items.length} prendas</p>
            <div className="table-scroll">
              <table>
                <thead><tr>
                  <th><input type="checkbox" aria-label="Seleccionar todas las prendas visibles" checked={allFilteredSelected} onChange={(event) => toggleVisibleItems(event.target.checked)} /></th>
                  <th>Serial</th><th>Categoría</th><th>Estado</th><th>Garantía</th><th>Vencimiento</th><th>Situación</th><th>Etiquetas</th><th><span className="sr-only">Acciones</span></th>
                </tr></thead>
                <tbody>
                  {filteredItems.map((item) => (
                    <tr key={item.ropa_id} className={item.inactivo ? "row-inactive" : ""}>
                      <td><input type="checkbox" aria-label={`Seleccionar etiqueta ${item.serial}`} checked={selectedIds.includes(item.ropa_id)} disabled={item.inactivo} onChange={(event) => toggleItemSelection(item.ropa_id, event.target.checked)} /></td>
                      <td className="legajo-cell">{item.serial}</td><td>{item.categoria}</td><td>{item.estado}</td>
                      <td>{item.fecha_garantia || "—"}</td><td>{item.fecha_vencimiento || "—"}</td>
                      <td><span className={`status-pill ${item.inactivo ? "status-inactive" : "status-active"}`}><span className="status-dot" />{item.inactivo ? "Baja" : "Activa"}</span></td>
                      <td className="stock-flags">
                        <span className={`stock-flag ${item.impreso ? "stock-flag-printed" : "stock-flag-pending"}`}>{item.impreso ? "Impresa" : "Sin imprimir"}</span>
                        {wasRecentlyLoaded(item) && <span className="stock-flag stock-flag-new" title={`Cargada: ${item.fecha_carga}`}>Nueva</span>}
                      </td>
                      <td className="actions-cell">{!item.inactivo && <><button className="text-button" type="button" onClick={() => beginEditItem(item)}>Modificar</button><button className="text-button text-danger" type="button" onClick={() => deactivateItem(item)}>Dar de baja</button></>}</td>
                    </tr>
                  ))}
                  {!loading && !filteredItems.length && <tr><td className="empty-state" colSpan="9">{items.length && hasActiveFilters ? "No hay prendas que coincidan con la búsqueda y los filtros." : "Todavía no hay prendas cargadas."}</td></tr>}
                  {loading && <tr><td className="empty-state" colSpan="9">Cargando stock…</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "labels" && (
          <div className="inventory-section label-section">
            <div className="section-heading">
              <div><p className="eyebrow">Planilla imprimible</p><h2>Etiquetas seleccionadas</h2></div>
              <div className="label-actions">
                <span className="count-badge">{selectedItems.length} seleccionadas</span>
                <button className="button button-primary" type="button" onClick={printSelectedLabels} disabled={!selectedItems.length || printing}>
                  {printing ? "Actualizando…" : "Imprimir / Guardar PDF"}
                </button>
              </div>
            </div>
            <p className="permission-help">Selecciona prendas con las casillas de la tabla. En el diálogo de impresión puedes elegir una impresora o “Guardar como PDF”. Al terminar, confirma para actualizar su estado.</p>
            {selectedItems.length ? (
              <div className="print-sheet">
                {selectedItems.map((item) => (
                  <article className="print-label" key={item.ropa_id}>
                    <strong className="print-label-code">{item.serial}</strong>
                    <span>Garantía: {item.fecha_garantia || "Sin fecha"}</span>
                    <span>Vencimiento: {item.fecha_vencimiento || "Sin fecha"}</span>
                  </article>
                ))}
              </div>
            ) : <p className="empty-state">No hay etiquetas seleccionadas. Ve a Prendas y marca las que quieras imprimir.</p>}
          </div>
        )}

        {tab === "history" && (
          <div className="inventory-section">
            <div className="section-heading"><div><p className="eyebrow">Auditoría</p><h2>Movimientos de stock</h2></div></div>
            <div className="table-scroll">
              <table className="history-table">
                <thead><tr><th>Fecha</th><th>Movimiento</th><th>Prenda</th><th>Realizado por</th><th>Detalle</th></tr></thead>
                <tbody>
                  {history.map((entry) => (
                    <tr key={entry.historial_id}>
                      <td>{entry.fecha}</td><td><span className={`movement-pill movement-${entry.accion}`}>{entry.accion}</span></td>
                      <td className="legajo-cell">{entry.serial}</td><td>{entry.actor_nombre}<small className="table-subtext">{entry.actor_legajo}</small></td>
                      <td><details className="history-details"><summary>Ver datos</summary><div className="history-snapshots">
                        {entry.datos_anteriores && <div><strong>Antes</strong><pre>{JSON.stringify(JSON.parse(entry.datos_anteriores), null, 2)}</pre></div>}
                        {entry.datos_nuevos && <div><strong>Después</strong><pre>{JSON.stringify(JSON.parse(entry.datos_nuevos), null, 2)}</pre></div>}
                      </div></details></td>
                    </tr>
                  ))}
                  {!loading && !history.length && <tr><td className="empty-state" colSpan="5">Todavía no hay movimientos registrados.</td></tr>}
                  {loading && <tr><td className="empty-state" colSpan="5">Cargando historial…</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export default function App() {
  const [path, setPath] = useState(window.location.pathname);
  const [session, setSession] = useState(
    window.location.pathname === "/" ? null : undefined,
  );
  const [activeSection, setActiveSection] = useState(
    window.location.pathname === "/permissions"
      ? "permissions"
      : window.location.pathname === "/inventory" ? "inventory"
        : window.location.pathname === "/history" ? "history" : "users",
  );
  const [mobileMenu, setMobileMenu] = useState(false);
  const [sessionError, setSessionError] = useState("");
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    function handlePopState() {
      const currentPath = window.location.pathname;
      setPath(currentPath);
      setSession(currentPath === "/" ? null : undefined);
      setActiveSection(currentPath === "/permissions" ? "permissions"
        : currentPath === "/inventory" ? "inventory"
          : currentPath === "/history" ? "history" : "users");
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (path === "/") {
      setSession(null);
      return;
    }
    if (path !== "/users" && path !== "/permissions" && path !== "/inventory" && path !== "/history") {
      window.history.replaceState({}, "", "/");
      setPath("/");
      setSession(null);
      return;
    }

    let active = true;
    request("/api/session")
      .then((user) => {
        if (active) {
          const canManageUsers = user.is_admin || user.permissions.includes("Gestionar usuarios");
          const canManagePermissions = user.is_admin || user.permissions.includes("Gestionar permisos");
          const canManageStock = user.is_admin || user.permissions.includes("Gestionar stock");
          const canViewHistory = canManageUsers || canManagePermissions;
          const routeAllowed = path === "/users"
            ? canManageUsers
            : path === "/permissions" ? canManagePermissions
              : path === "/inventory" ? canManageStock : canViewHistory;
          if (routeAllowed) {
            setSession(user);
          } else if (canManageUsers) {
            window.history.replaceState({}, "", "/users");
            setPath("/users");
            setActiveSection("users");
            setSession(user);
          } else if (canManagePermissions) {
            window.history.replaceState({}, "", "/permissions");
            setPath("/permissions");
            setActiveSection("permissions");
            setSession(user);
          } else if (canManageStock) {
            window.history.replaceState({}, "", "/inventory");
            setPath("/inventory");
            setActiveSection("inventory");
            setSession(user);
          } else {
            window.history.replaceState({}, "", "/");
            setPath("/");
            setSession(null);
          }
        }
      })
      .catch((cause) => {
        if (active) {
          setSession(null);
          if (cause.status !== 401) setSessionError(cause.message);
          window.history.replaceState({}, "", "/");
          setPath("/");
        }
      });
    return () => {
      active = false;
    };
  }, [path]);

  function navigateToSection(section) {
    const destination = section === "permissions"
      ? "/permissions"
      : section === "inventory" ? "/inventory"
        : section === "history" ? "/history" : "/users";
    window.history.pushState({}, "", destination);
    setPath(destination);
    setActiveSection(section);
    setMobileMenu(false);
  }

  function login(user) {
    const section = user.is_admin || user.permissions.includes("Gestionar usuarios")
      ? "users"
      : user.permissions.includes("Gestionar permisos")
        ? "permissions"
        : user.permissions.includes("Gestionar stock") ? "inventory" : null;
    if (!section) {
      setSessionError("Su cuenta no tiene permisos de acceso. Contacte a un administrador.");
      return "Su cuenta no tiene permisos de acceso. Contacte a un administrador.";
    }
    setSession(user);
    setSessionError("");
    setActiveSection(section);
    const destination = section === "permissions"
      ? "/permissions"
      : section === "inventory" ? "/inventory" : "/users";
    window.history.pushState({}, "", destination);
    setPath(destination);
    return null;
  }

  async function logout() {
    setLogoutError("");
    try {
      await request("/api/logout", { method: "POST" });
      setSession(null);
      setActiveSection("users");
      window.history.pushState({}, "", "/");
      setPath("/");
    } catch (cause) {
      setLogoutError(cause.message);
    }
  }

  if (session === undefined) {
    return <main className="login-shell"><p className="muted-state">Verificando sesión…</p></main>;
  }
  if (path === "/" || !session) {
    return <Login onLogin={login} initialError={sessionError} />;
  }

  const canManageUsers = session.is_admin || session.permissions.includes("Gestionar usuarios");
  const canManagePermissions = session.is_admin || session.permissions.includes("Gestionar permisos");
  const canManageStock = session.is_admin || session.permissions.includes("Gestionar stock");
  const canViewHistory = canManageUsers || canManagePermissions;
  const hasActiveSectionAccess = activeSection === "users"
    ? canManageUsers
    : activeSection === "permissions" ? canManagePermissions
      : activeSection === "inventory" ? canManageStock : canViewHistory;
  const sectionTitles = {
    users: "Gestión de usuarios",
    permissions: "Gestión de permisos",
    inventory: "Gestión de stock",
    history: "Historial de gestión",
  };

  return (
    <div className="app-layout">
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand"><div className="brand-mark brand-mark-small" aria-hidden="true">B</div><div><strong>Bomberos</strong><small>Administración</small></div></div>
        <nav className="side-nav" aria-label="Navegación principal">
          {canManageUsers && <button className={`nav-item ${activeSection === "users" ? "active" : ""}`} type="button" onClick={() => navigateToSection("users")}><span aria-hidden="true">P</span>Gestión de usuarios</button>}
          {canManagePermissions && <button className={`nav-item ${activeSection === "permissions" ? "active" : ""}`} type="button" onClick={() => navigateToSection("permissions")}><span aria-hidden="true">C</span>Gestión de permisos</button>}
          {canViewHistory && <button className={`nav-item ${activeSection === "history" ? "active" : ""}`} type="button" onClick={() => navigateToSection("history")}><span aria-hidden="true">H</span>Historial</button>}
          {canManageStock && <button className={`nav-item ${activeSection === "inventory" ? "active" : ""}`} type="button" onClick={() => navigateToSection("inventory")}><span aria-hidden="true">R</span>Gestión de stock</button>}
        </nav>
        <div className="sidebar-user"><div className="permission-avatar">{session.nombres.charAt(0)}{session.apellidos.charAt(0)}</div><div><strong>{session.nombres} {session.apellidos}</strong><small>{session.legajo}</small></div><button type="button" onClick={logout} title="Cerrar sesión">Salir</button></div>
      </aside>
      <main className="workspace">
        <header className="workspace-header">
          <button className="mobile-menu" type="button" onClick={() => setMobileMenu((current) => !current)} aria-label="Abrir menú">☰</button>
          <div><p className="eyebrow">Administración</p><h1>{sectionTitles[activeSection]}</h1></div>
        </header>
        {logoutError && <div className="feedback feedback-error" role="alert">{logoutError}</div>}
        {hasActiveSectionAccess
          ? activeSection === "users"
            ? <UsersSection />
            : activeSection === "permissions" ? <PermissionsSection />
              : activeSection === "inventory" ? <InventorySection /> : <UserHistorySection />
          : <section className="panel permission-editor"><h2>Sin permisos asignados</h2><p className="muted-state">Contacte a un administrador para solicitar acceso.</p></section>}
      </main>
    </div>
  );
}
