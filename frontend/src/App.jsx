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
      onLogin(user);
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
          <span className="count-badge">{users.length} {users.length === 1 ? "registro" : "registros"}</span>
        </div>
        <label className="search-field">
          <span className="search-icon" aria-hidden="true">⌕</span>
          <input type="search" placeholder="Buscar por legajo, nombre, apellido o rango…" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar usuarios" />
          {query && <button className="clear-search" type="button" onClick={() => setQuery("")}>Limpiar</button>}
        </label>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Legajo</th><th>Nombre completo</th><th>Rango</th><th>Estado</th><th><span className="sr-only">Acciones</span></th></tr></thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.legajo} className={user.inactivo ? "row-inactive" : ""}>
                  <td className="legajo-cell">{user.legajo}</td>
                  <td><span className="person-name">{user.nombres} {user.apellidos}</span>{user.reserva && <span className="reserve-label">En reserva</span>}</td>
                  <td>{user.rango}</td>
                  <td><span className={`status-pill ${user.inactivo ? "status-inactive" : "status-active"}`}><span className="status-dot" />{user.inactivo ? "Baja" : "Activo"}</span></td>
                  <td className="actions-cell"><button className="text-button" type="button" onClick={() => beginEdit(user)}>Modificar</button>{!user.inactivo && <button className="text-button text-danger" type="button" onClick={() => deactivate(user)}>Dar de baja</button>}</td>
                </tr>
              ))}
              {!loading && users.length === 0 && <tr><td className="empty-state" colSpan="5">{query ? "No se encontraron usuarios para esta búsqueda." : "Todavía no hay usuarios registrados."}</td></tr>}
              {loading && <tr><td className="empty-state" colSpan="5">Cargando usuarios…</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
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

export default function App() {
  const [path, setPath] = useState(window.location.pathname);
  const [session, setSession] = useState(
    window.location.pathname === "/" ? null : undefined,
  );
  const [activeSection, setActiveSection] = useState(
    window.location.pathname === "/permissions" ? "permissions" : "users",
  );
  const [mobileMenu, setMobileMenu] = useState(false);
  const [sessionError, setSessionError] = useState("");
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    function handlePopState() {
      const currentPath = window.location.pathname;
      setPath(currentPath);
      setSession(currentPath === "/" ? null : undefined);
      setActiveSection(currentPath === "/permissions" ? "permissions" : "users");
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (path === "/") {
      setSession(null);
      return;
    }
    if (path !== "/users" && path !== "/permissions") {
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
          const routeAllowed = path === "/users" ? canManageUsers : canManagePermissions;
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
    const destination = section === "permissions" ? "/permissions" : "/users";
    window.history.pushState({}, "", destination);
    setPath(destination);
    setActiveSection(section);
    setMobileMenu(false);
  }

  function login(user) {
    setSession(user);
    setSessionError("");
    const section = user.is_admin || user.permissions.includes("Gestionar usuarios")
      ? "users"
      : "permissions";
    setActiveSection(section);
    const destination = section === "permissions" ? "/permissions" : "/users";
    window.history.pushState({}, "", destination);
    setPath(destination);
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
  const hasActiveSectionAccess = activeSection === "users" ? canManageUsers : canManagePermissions;

  return (
    <div className="app-layout">
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand"><div className="brand-mark brand-mark-small" aria-hidden="true">B</div><div><strong>Bomberos</strong><small>Administración</small></div></div>
        <nav className="side-nav" aria-label="Navegación principal">
          {canManageUsers && <button className={`nav-item ${activeSection === "users" ? "active" : ""}`} type="button" onClick={() => navigateToSection("users")}><span aria-hidden="true">P</span>Gestión de usuarios</button>}
          {canManagePermissions && <button className={`nav-item ${activeSection === "permissions" ? "active" : ""}`} type="button" onClick={() => navigateToSection("permissions")}><span aria-hidden="true">C</span>Gestión de permisos</button>}
        </nav>
        <div className="sidebar-user"><div className="permission-avatar">{session.nombres.charAt(0)}{session.apellidos.charAt(0)}</div><div><strong>{session.nombres} {session.apellidos}</strong><small>{session.legajo}</small></div><button type="button" onClick={logout} title="Cerrar sesión">Salir</button></div>
      </aside>
      <main className="workspace">
        <header className="workspace-header">
          <button className="mobile-menu" type="button" onClick={() => setMobileMenu((current) => !current)} aria-label="Abrir menú">☰</button>
          <div><p className="eyebrow">Administración</p><h1>{activeSection === "users" ? "Gestión de usuarios" : "Gestión de permisos"}</h1></div>
        </header>
        {logoutError && <div className="feedback feedback-error" role="alert">{logoutError}</div>}
        {hasActiveSectionAccess
          ? activeSection === "users" ? <UsersSection /> : <PermissionsSection />
          : <section className="panel permission-editor"><h2>Sin permisos asignados</h2><p className="muted-state">Contacte a un administrador para solicitar acceso.</p></section>}
      </main>
    </div>
  );
}
