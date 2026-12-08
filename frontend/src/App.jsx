import { useEffect, useRef, useState } from "react";

const emptyForm = {
  legajo: "",
  nombres: "",
  apellidos: "",
  rango_id: "",
  password: "",
  reserva: false,
};

const RECENTLY_LOADED_DAYS = 7;
const MAX_PROVIDER_FILE_BYTES = 50 * 1024 * 1024;
const PAGE_SIZE_OPTIONS = [10, 25, 50];

function usePagination(records, resetKey = "") {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[0]);
  const pageCount = Math.max(1, Math.ceil(records.length / pageSize));
  const currentPage = Math.min(page, pageCount);

  useEffect(() => {
    setPage(1);
  }, [resetKey]);

  useEffect(() => {
    setPage((current) => Math.min(current, pageCount));
  }, [pageCount]);

  function changePageSize(event) {
    setPageSize(Number(event.target.value));
    setPage(1);
  }

  return {
    pageItems: records.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    controls: {
      page: currentPage,
      pageCount,
      pageSize,
      total: records.length,
      setPage,
      changePageSize,
    },
  };
}

function PaginationControls({ pagination }) {
  const { page, pageCount, pageSize, total, setPage, changePageSize } = pagination;
  if (total <= PAGE_SIZE_OPTIONS[0]) return null;
  const firstItem = (page - 1) * pageSize + 1;
  const lastItem = Math.min(page * pageSize, total);

  return (
    <nav className="pagination-controls" aria-label="Paginación de resultados">
      <span className="pagination-summary">Mostrando {firstItem}–{lastItem} de {total}</span>
      <label className="pagination-size">
        Por página
        <select value={pageSize} onChange={changePageSize}>
          {PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}</option>)}
        </select>
      </label>
      <div className="pagination-navigation">
        <button className="button button-quiet" type="button" onClick={() => setPage(page - 1)} disabled={page === 1}>Anterior</button>
        <span aria-live="polite">Página {page} de {pageCount}</span>
        <button className="button button-quiet" type="button" onClick={() => setPage(page + 1)} disabled={page === pageCount}>Siguiente</button>
      </div>
    </nav>
  );
}

function CatalogVersionHistory({ group, onViewCatalog }) {
  const pagination = usePagination(group.versiones);

  return (
    <details className="catalog-versions">
      <summary>Historial de versiones ({group.versiones.length})</summary>
      <div className="catalog-version-list">
        {pagination.pageItems.map((catalog) => (
          <div className="catalog-version" key={catalog.catalogo_id}>
            <span><strong>Versión {catalog.version}</strong>{catalog.vigente && <small className="catalog-current">Vigente</small>}<small>{catalog.nombre_archivo} · {catalog.fecha_carga} · {catalog.actor_nombre}</small></span>
            <button className="text-button" type="button" onClick={() => onViewCatalog(catalog)}>Visualizar</button>
          </div>
        ))}
      </div>
      <PaginationControls pagination={pagination.controls} />
    </details>
  );
}

function ClothingCommentsList({ comments }) {
  const pagination = usePagination(comments);

  return (
    <>
      {pagination.pageItems.map((comment) => (
        <article className="clothing-comment" key={`${comment.legajo}-${comment.com_id}`}>
          <p>{comment.comentario}</p>
          <small>{comment.fecha}</small>
          <span className={`request-state ${comment.estado_solicitado ? (comment.confirmado ? "request-approved" : "request-pending") : ""}`}>
            {comment.estado_solicitado
              ? comment.confirmado
                ? `Cambio aprobado: ${comment.estado_solicitado}`
                : `Pendiente: ${comment.estado_solicitado}`
              : "Comentario"}
          </span>
        </article>
      ))}
      <PaginationControls pagination={pagination.controls} />
    </>
  );
}

function toLocalDateString(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function findUpcomingItems(items, dateField, noDateField, daysAhead) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + daysAhead);
  const startDate = toLocalDateString(start);
  const endDate = toLocalDateString(end);

  return items.filter((item) => (
    !item.inactivo
    && !item[noDateField]
    && item[dateField]
    && item[dateField] >= startDate
    && item[dateField] <= endDate
  )).sort((left, right) => (
    left[dateField].localeCompare(right[dateField])
    || left.serial.localeCompare(right.serial, undefined, { numeric: true })
  ));
}

function formatAlertDate(value) {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" }).format(date);
}

function AlertToasts({ session, canAccessStock, canReviewRequests }) {
  const [stockItems, setStockItems] = useState([]);
  const [comments, setComments] = useState([]);
  const [loadErrors, setLoadErrors] = useState({});
  const [dismissedIds, setDismissedIds] = useState([]);

  useEffect(() => {
    let active = true;
    setStockItems([]);
    setComments([]);
    setLoadErrors({});
    setDismissedIds([]);

    if (canAccessStock) {
      request("/api/clothing/items")
        .then((result) => {
          if (active) setStockItems(result);
        })
        .catch((cause) => {
          if (active) setLoadErrors((current) => ({ ...current, stock: cause.message }));
        });
    }

    if (canReviewRequests) {
      request("/api/clothing/comments")
        .then((result) => {
          if (active) setComments(result);
        })
        .catch((cause) => {
          if (active) setLoadErrors((current) => ({ ...current, comments: cause.message }));
        });
    }

    return () => {
      active = false;
    };
  }, [session.legajo, canAccessStock, canReviewRequests]);

  const expiringItems = canAccessStock
    ? findUpcomingItems(stockItems, "fecha_vencimiento", "sin_vencimiento", 7)
    : [];
  const warrantyItems = canAccessStock
    ? findUpcomingItems(stockItems, "fecha_garantia", "sin_garantia", 14)
    : [];
  const dismissed = new Set(dismissedIds);
  const visibleExpiringItems = expiringItems.filter(
    (item) => !dismissed.has(`expiry:${item.ropa_id}:${item.fecha_vencimiento}`),
  );
  const visibleWarrantyItems = warrantyItems.filter(
    (item) => !dismissed.has(`warranty:${item.ropa_id}:${item.fecha_garantia}`),
  );
  const visibleComments = canReviewRequests
    ? comments
      .filter((comment) => (
        !comment.confirmado
        && !dismissed.has(`comment:${comment.legajo}:${comment.com_id}`)
      ))
      .sort((left, right) => right.fecha.localeCompare(left.fecha))
    : [];
  const alerts = [];

  if (visibleExpiringItems.length) {
    alerts.push({
      id: "expiry",
      title: "Vencimientos en los próximos 7 días",
      summary: `${visibleExpiringItems.length} prenda${visibleExpiringItems.length === 1 ? "" : "s"} próxima${visibleExpiringItems.length === 1 ? "" : "s"} a vencer`,
      items: visibleExpiringItems.slice(0, 4).map((item) => ({
        id: item.ropa_id,
        label: item.serial,
        detail: formatAlertDate(item.fecha_vencimiento),
      })),
      remaining: visibleExpiringItems.length - 4,
      dismissIds: visibleExpiringItems.map(
        (item) => `expiry:${item.ropa_id}:${item.fecha_vencimiento}`,
      ),
      kind: "expiry",
    });
  }

  if (visibleWarrantyItems.length) {
    alerts.push({
      id: "warranty",
      title: "Garantías por vencer en los próximos 14 días",
      summary: `${visibleWarrantyItems.length} prenda${visibleWarrantyItems.length === 1 ? "" : "s"} próxima${visibleWarrantyItems.length === 1 ? "" : "s"} a terminar su garantía`,
      items: visibleWarrantyItems.slice(0, 4).map((item) => ({
        id: item.ropa_id,
        label: item.serial,
        detail: formatAlertDate(item.fecha_garantia),
      })),
      remaining: visibleWarrantyItems.length - 4,
      dismissIds: visibleWarrantyItems.map(
        (item) => `warranty:${item.ropa_id}:${item.fecha_garantia}`,
      ),
      kind: "warranty",
    });
  }

  if (visibleComments.length) {
    alerts.push({
      id: "comments",
      title: "Comentarios de usuarios sobre prendas",
      summary: `${visibleComments.length} comentario${visibleComments.length === 1 ? "" : "s"} de usuarios`,
      items: visibleComments.slice(0, 4).map((comment) => ({
        id: `${comment.legajo}:${comment.com_id}`,
        label: `${comment.serial} · ${comment.autor}`,
        detail: comment.comentario,
      })),
      remaining: visibleComments.length - 4,
      dismissIds: visibleComments.map(
        (comment) => `comment:${comment.legajo}:${comment.com_id}`,
      ),
      kind: "comments",
    });
  }

  const visibleErrors = Object.entries(loadErrors)
    .filter(([key]) => !dismissedIds.includes(`error:${key}`));

  if (!alerts.length && !visibleErrors.length) return null;

  function dismiss(ids) {
    setDismissedIds((current) => [...new Set([...current, ...ids])]);
  }

  return (
    <aside className="alert-toast-stack" aria-label="Alertas del sistema" aria-live="polite">
      {visibleErrors.map(([key, message]) => (
        <article className="alert-toast alert-toast-error" role="status" key={`error:${key}`}>
          <button className="alert-toast-close" type="button" aria-label="Cerrar alerta" onClick={() => dismiss([`error:${key}`])}>×</button>
          <strong>No se pudieron cargar las alertas</strong>
          <p>{message}</p>
        </article>
      ))}
      {alerts.map((alert) => (
        <article className={`alert-toast alert-toast-${alert.kind}`} role="status" key={alert.id}>
          <button className="alert-toast-close" type="button" aria-label={`Cerrar alerta: ${alert.title}`} onClick={() => dismiss(alert.dismissIds)}>×</button>
          <strong>{alert.title}</strong>
          <p>{alert.summary}</p>
          <ul>
            {alert.items.map((item) => (
              <li key={item.id}><span>{item.label}</span><small>{item.detail}</small></li>
            ))}
          </ul>
          {alert.remaining > 0 && <small className="alert-toast-more">Y {alert.remaining} más.</small>}
        </article>
      ))}
    </aside>
  );
}

function wasRecentlyLoaded(item) {
  if (!item.fecha_carga) return false;
  const timestamp = Date.parse(`${item.fecha_carga.replace(" ", "T")}Z`);
  const age = Date.now() - timestamp;
  return Number.isFinite(timestamp) && age >= 0 && age <= RECENTLY_LOADED_DAYS * 24 * 60 * 60 * 1000;
}

function sortRecords(records, sort) {
  return [...records].sort((a, b) => {
    const left = a[sort.key];
    const right = b[sort.key];
    if (left == null || left === "") return right == null || right === "" ? 0 : 1;
    if (right == null || right === "") return -1;
    const comparison = typeof left === "number" && typeof right === "number"
      ? left - right
      : String(left).localeCompare(String(right), undefined, {
        numeric: true,
        sensitivity: "base",
      });
    return comparison * sort.direction;
  });
}

function SortableHeader({ label, sortKey, sort, onSort }) {
  const active = sort.key === sortKey;
  return (
    <th aria-sort={active ? (sort.direction === 1 ? "ascending" : "descending") : "none"}>
      <button className="inventory-sort-button" type="button" onClick={() => onSort(sortKey)}>
        {label}
        <span aria-hidden="true">{active ? (sort.direction === 1 ? " ▲" : " ▼") : " ↕"}</span>
      </button>
    </th>
  );
}

function formatLoadedAt(value) {
  if (!value) return "—";
  const parsed = new Date(`${value.replace(" ", "T")}Z`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(parsed);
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

async function uploadRequest(path, file) {
  const extension = file.name.split(".").pop()?.toLocaleLowerCase();
  const fallbackTypes = {
    pdf: "application/pdf",
    gif: "image/gif",
    jpeg: "image/jpeg",
    jpg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
  };
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": file.type || fallbackTypes[extension] || "application/octet-stream" },
    body: file,
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || "No se pudo cargar el archivo.");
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
  const userPagination = usePagination(
    filteredUsers,
    `${query}|${statusFilter}|${reserveFilter}|${rankFilter}`,
  );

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
              {userPagination.pageItems.map((user) => (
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
        <PaginationControls pagination={userPagination.controls} />
      </section>
    </div>
  );
}

function UserHistorySection() {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const historyPagination = usePagination(history);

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
            {historyPagination.pageItems.map((entry) => (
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
      <PaginationControls pagination={historyPagination.controls} />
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
  const userPagination = usePagination(users);
  const permissionPagination = usePagination(permissions, selectedLegajo);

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
            {userPagination.pageItems.map((user) => (
              <button className={`permission-user ${selectedLegajo === user.legajo ? "selected" : ""}`} type="button" key={user.legajo} onClick={() => selectUser(user)}>
                <span className="permission-avatar">{user.nombres.charAt(0)}{user.apellidos.charAt(0)}</span>
                <span><strong>{user.nombres} {user.apellidos}</strong><small>{user.legajo} · {user.rango}</small></span>
                <span className="permission-count">{user.permissions.length}</span>
              </button>
            ))}
          </div>
        )}
        {!loading && <PaginationControls pagination={userPagination.controls} />}
      </section>
      <section className="panel permission-editor">
        <div className="section-heading"><div><p className="eyebrow">Permisos predefinidos</p><h2>{selectedUser ? `${selectedUser.nombres} ${selectedUser.apellidos}` : "Seleccione un usuario"}</h2></div></div>
        {selectedUser ? (
          <>
            <p className="permission-help">Marque los permisos que estarán disponibles para este usuario.</p>
            <div className="permission-cards">
              {permissionPagination.pageItems.map((permission) => (
                <label className="permission-card" key={permission.perm_id}>
                  <input type="checkbox" checked={selectedIds.includes(permission.perm_id)} onChange={() => togglePermission(permission.perm_id)} />
                  <span><strong>{permission.nombre}</strong><small>{permission.descripcion || "Sin descripción."}</small></span>
                </label>
              ))}
            </div>
            <PaginationControls pagination={permissionPagination.controls} />
            <button className="button button-primary" type="button" onClick={savePermissions} disabled={saving}>{saving ? "Guardando…" : "Guardar permisos"}</button>
          </>
        ) : <p className="muted-state">No hay usuarios disponibles.</p>}
      </section>
    </div>
  );
}

function ProvidersSection() {
  const fileInputRef = useRef(null);
  const catalogNameInputRef = useRef(null);
  const [providers, setProviders] = useState([]);
  const [catalogs, setCatalogs] = useState([]);
  const [providerForm, setProviderForm] = useState({ nombre: "", telefono: "" });
  const [catalogName, setCatalogName] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedProviderId, setSelectedProviderId] = useState(null);
  const [editingProviderId, setEditingProviderId] = useState(null);
  const [viewingCatalog, setViewingCatalog] = useState(null);
  const [catalogRefresh, setCatalogRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    request("/api/providers")
      .then((result) => {
        if (active) {
          setProviders(result);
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

  useEffect(() => {
    if (!selectedProviderId) {
      setCatalogs([]);
      return undefined;
    }
    let active = true;
    setCatalogLoading(true);
    request(`/api/providers/${selectedProviderId}/catalogs`)
      .then((result) => {
        if (active) {
          setCatalogs(result);
          setError("");
        }
      })
      .catch((cause) => {
        if (active) setError(cause.message);
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedProviderId, catalogRefresh]);

  useEffect(() => {
    if (!viewingCatalog) return undefined;
    function closeOnEscape(event) {
      if (event.key === "Escape") setViewingCatalog(null);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [viewingCatalog]);

  const selectedProvider = providers.find(
    (provider) => provider.proveedor_id === selectedProviderId,
  );
  const catalogGroups = catalogs.reduce((groups, catalog) => {
    const group = groups.find(
      (entry) => entry.nombre.toLocaleLowerCase() === catalog.nombre.toLocaleLowerCase(),
    );
    if (group) group.versiones.push(catalog);
    else groups.push({ nombre: catalog.nombre, versiones: [catalog] });
    return groups;
  }, []);
  const providerPagination = usePagination(providers);
  const catalogGroupPagination = usePagination(catalogGroups, selectedProviderId);

  function beginCreateProvider() {
    setEditingProviderId(null);
    setProviderForm({ nombre: "", telefono: "" });
    setError("");
    setNotice("");
  }

  function beginEditProvider(provider) {
    setEditingProviderId(provider.proveedor_id);
    setProviderForm({
      nombre: provider.nombre,
      telefono: provider.telefono || "",
    });
    setError("");
    setNotice("");
  }

  function cancelProviderEdit() {
    setEditingProviderId(null);
    setProviderForm({ nombre: "", telefono: "" });
  }

  async function saveProvider(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved = await request(
        editingProviderId ? `/api/providers/${editingProviderId}` : "/api/providers",
        {
          method: editingProviderId ? "PUT" : "POST",
          body: JSON.stringify(providerForm),
        },
      );
      setProviders((current) => {
        const updated = editingProviderId
          ? current.map((provider) => provider.proveedor_id === saved.proveedor_id ? saved : provider)
          : [...current, saved];
        return updated.sort((a, b) => a.nombre.localeCompare(b.nombre));
      });
      setNotice(editingProviderId
        ? `Proveedor ${saved.nombre} modificado.`
        : `Proveedor ${saved.nombre} creado.`);
      cancelProviderEdit();
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  async function deactivateProvider(provider) {
    if (!window.confirm(`¿Dar de baja al proveedor ${provider.nombre}?`)) return;
    setError("");
    setNotice("");
    try {
      const updated = await request(
        `/api/providers/${provider.proveedor_id}/deactivate`,
        { method: "PATCH" },
      );
      setProviders((current) => current.map((existing) => existing.proveedor_id === updated.proveedor_id ? updated : existing));
      setNotice(`Proveedor ${provider.nombre} dado de baja.`);
      if (editingProviderId === provider.proveedor_id) cancelProviderEdit();
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function uploadCatalog(event) {
    event.preventDefault();
    if (!selectedProvider || !selectedFile) {
      setError("Seleccione un proveedor y un archivo para continuar.");
      return;
    }
    if (selectedFile.size > MAX_PROVIDER_FILE_BYTES) {
      setError("El tamaño máximo por archivo es 50 MB.");
      return;
    }
    const query = new URLSearchParams({
      nombre: catalogName,
      filename: selectedFile.name,
    });
    setUploading(true);
    setError("");
    setNotice("");
    try {
      const saved = await uploadRequest(
        `/api/providers/${selectedProvider.proveedor_id}/catalogs?${query}`,
        selectedFile,
      );
      setCatalogName(saved.nombre);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setViewingCatalog(null);
      setCatalogRefresh((current) => current + 1);
      setNotice(`Catálogo ${saved.nombre} guardado como versión ${saved.version}.`);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setUploading(false);
    }
  }

  function viewCatalog(catalog) {
    setViewingCatalog(catalog);
  }

  function prepareCatalogVersion(name) {
    setCatalogName(name);
    catalogNameInputRef.current?.focus();
  }

  return (
    <div className="content-stack">
      {(error || notice) && (
        <div className={`feedback ${error ? "feedback-error" : "feedback-success"}`} role={error ? "alert" : "status"}>
          {error || notice}
        </div>
      )}
      <section className="panel inventory-panel">
        <div className="section-heading inventory-heading">
          <div><p className="eyebrow">Directorio</p><h2>Proveedores</h2></div>
          <span className="count-badge">{providers.filter((provider) => !provider.inactivo).length} activos</span>
        </div>
        <form className="provider-form" onSubmit={saveProvider}>
          <label>Nombre<input value={providerForm.nombre} onChange={(event) => setProviderForm({ ...providerForm, nombre: event.target.value })} placeholder="Ej.: Proveedor de uniformes" required /></label>
          <label><span>Teléfono <span className="field-note">(opcional)</span></span><input type="tel" value={providerForm.telefono} onChange={(event) => setProviderForm({ ...providerForm, telefono: event.target.value })} placeholder="Teléfono de contacto" /></label>
          <div className="provider-form-actions">
            <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Guardando…" : editingProviderId ? "Guardar cambios" : "Crear proveedor"}</button>
            {editingProviderId && <button className="button button-quiet" type="button" onClick={cancelProviderEdit}>Cancelar</button>}
          </div>
        </form>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Proveedor</th><th>Teléfono</th><th>Estado</th><th>Catálogos</th><th><span className="sr-only">Acciones</span></th></tr></thead>
            <tbody>
              {providerPagination.pageItems.map((provider) => (
                <tr key={provider.proveedor_id} className={provider.inactivo ? "row-inactive" : ""}>
                  <td className="person-name">{provider.nombre}</td>
                  <td>{provider.telefono || "—"}</td>
                  <td><span className={`status-pill ${provider.inactivo ? "status-inactive" : "status-active"}`}><span className="status-dot" />{provider.inactivo ? "Baja" : "Activo"}</span></td>
                  <td><button className="text-button" type="button" onClick={() => { setSelectedProviderId(provider.proveedor_id); setViewingCatalog(null); }}>Ver catálogos</button></td>
                  <td className="actions-cell">{!provider.inactivo && <><button className="text-button" type="button" onClick={() => beginEditProvider(provider)}>Modificar</button><button className="text-button text-danger" type="button" onClick={() => deactivateProvider(provider)}>Dar de baja</button></>}</td>
                </tr>
              ))}
              {!loading && !providers.length && <tr><td className="empty-state" colSpan="5">Todavía no hay proveedores registrados.</td></tr>}
              {loading && <tr><td className="empty-state" colSpan="5">Cargando proveedores…</td></tr>}
            </tbody>
          </table>
        </div>
        <PaginationControls pagination={providerPagination.controls} />
      </section>

      {selectedProvider && (
        <section className="panel inventory-panel provider-catalog-panel">
          <div className="section-heading inventory-heading">
            <div><p className="eyebrow">Catálogos del proveedor</p><h2>{selectedProvider.nombre}</h2></div>
            <span className={`status-pill ${selectedProvider.inactivo ? "status-inactive" : "status-active"}`}><span className="status-dot" />{selectedProvider.inactivo ? "Proveedor dado de baja" : "Proveedor activo"}</span>
          </div>
          <form className="catalog-upload-form" onSubmit={uploadCatalog}>
            <label>Nombre del catálogo<input ref={catalogNameInputRef} value={catalogName} onChange={(event) => setCatalogName(event.target.value)} maxLength="150" placeholder="Ej.: Catálogo general 2026" required /></label>
            <label>Archivo PDF o imagen<input ref={fileInputRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,application/pdf,image/png,image/jpeg,image/gif,image/webp" onChange={(event) => setSelectedFile(event.target.files?.[0] || null)} required /></label>
            <button className="button button-primary" type="submit" disabled={uploading || selectedProvider.inactivo}>{uploading ? "Subiendo…" : "Subir nueva versión"}</button>
          </form>
          <p className="permission-help">Máximo 50 MB. Cada carga con el mismo nombre genera una versión nueva; las versiones anteriores se conservan. Se admiten PDF, PNG, JPEG, GIF y WebP.</p>
          {selectedProvider.inactivo && <p className="muted-state">Este proveedor está dado de baja. Se pueden consultar sus catálogos anteriores, pero no cargar nuevas versiones.</p>}

          {catalogLoading ? <p className="muted-state">Cargando catálogos…</p> : (
            <div className="catalog-groups">
              {catalogGroupPagination.pageItems.map((group) => (
                <article className="catalog-group" key={group.nombre}>
                  <div className="catalog-group-heading">
                    <div><h3>{group.nombre}</h3><span className="catalog-current">Versión vigente: {group.versiones[0].version}</span></div>
                    <div className="catalog-group-actions">
                      {!selectedProvider.inactivo && <button className="button button-quiet" type="button" onClick={() => prepareCatalogVersion(group.nombre)}>Subir nueva versión</button>}
                      <button className="button button-quiet" type="button" onClick={() => viewCatalog(group.versiones[0])}>Visualizar vigente</button>
                    </div>
                  </div>
                  <p className="catalog-meta">{group.versiones[0].nombre_archivo} · {Math.ceil(group.versiones[0].tamano_bytes / 1024)} KB · {group.versiones[0].fecha_carga} · Cargado por {group.versiones[0].actor_nombre}</p>
                  {group.versiones.length > 1 && (
                    <CatalogVersionHistory group={group} onViewCatalog={viewCatalog} />
                  )}
                </article>
              ))}
              {!catalogs.length && <p className="empty-state">Todavía no hay catálogos cargados para este proveedor.</p>}
            </div>
          )}
          {!catalogLoading && <PaginationControls pagination={catalogGroupPagination.controls} />}

          {viewingCatalog && (
            <div className="catalog-viewer-backdrop" role="presentation">
              <section className="catalog-viewer-dialog" role="dialog" aria-modal="true" aria-labelledby="catalog-viewer-title">
                <header className="catalog-viewer-toolbar">
                  <div className="catalog-viewer-heading">
                    <strong id="catalog-viewer-title">{viewingCatalog.nombre}</strong>
                    <small>Versión {viewingCatalog.version} · {viewingCatalog.nombre_archivo}</small>
                  </div>
                  <div className="catalog-viewer-controls">
                    <a className="text-button" href={`/api/providers/${selectedProvider.proveedor_id}/catalogs/${viewingCatalog.catalogo_id}/file`} target="_blank" rel="noreferrer">Abrir en otra pestaña</a>
                    <button className="button button-quiet" type="button" onClick={() => setViewingCatalog(null)}>Cerrar</button>
                  </div>
                </header>
                <div className="catalog-viewer-content">
                  {viewingCatalog.content_type.startsWith("image/") ? (
                    <img
                      className="catalog-image-preview"
                      src={`/api/providers/${selectedProvider.proveedor_id}/catalogs/${viewingCatalog.catalogo_id}/file`}
                      alt={`${viewingCatalog.nombre}, versión ${viewingCatalog.version}`}
                    />
                  ) : (
                    <iframe
                      className="catalog-pdf-preview"
                      title={`Catálogo ${viewingCatalog.nombre}, versión ${viewingCatalog.version}`}
                      src={`/api/providers/${selectedProvider.proveedor_id}/catalogs/${viewingCatalog.catalogo_id}/file#view=FitH`}
                    />
                  )}
                </div>
              </section>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function DeliveryFormsSection() {
  const [options, setOptions] = useState({ bomberos: [], tipos_ropa: [] });
  const [forms, setForms] = useState([]);
  const [formItems, setFormItems] = useState([]);
  const [selectedFormId, setSelectedFormId] = useState("");
  const [personLegajo, setPersonLegajo] = useState("");
  const [casillero, setCasillero] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [controlDate, setControlDate] = useState(toLocalDateString(new Date()));
  const [observations, setObservations] = useState("");
  const [proofFile, setProofFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const formsPagination = usePagination(forms);
  const selectedForm = forms.find(
    (form) => String(form.planilla_id) === String(selectedFormId),
  );

  async function loadData() {
    setLoading(true);
    setError("");
    try {
      const [loadedOptions, loadedForms] = await Promise.all([
        request("/api/delivery-forms/options"),
        request("/api/delivery-forms"),
      ]);
      setOptions(loadedOptions);
      setForms(loadedForms);
      setFormItems(loadedOptions.tipos_ropa.map((type) => ({
        ropatipo_id: type.ropatipo_id,
        numero_control: "",
        talla: "",
        observaciones: "",
        propio: false,
        del_cuartel: false,
      })));
    } catch (cause) {
      setError(cause.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  function updateFormItem(typeId, field, value) {
    setFormItems((current) => current.map((item) => (
      item.ropatipo_id === typeId ? { ...item, [field]: value } : item
    )));
  }

  async function createForm(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const created = await request("/api/delivery-forms", {
        method: "POST",
        body: JSON.stringify({
          legajo: personLegajo,
          casillero,
          anio: year,
          fecha_control: controlDate,
          observaciones: observations,
          items: formItems,
        }),
      });
      setForms((current) => [created, ...current]);
      setSelectedFormId(String(created.planilla_id));
      setProofFile(null);
      setSuccess(`Se creó la planilla #${created.planilla_id}.`);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  async function uploadProof(event) {
    event.preventDefault();
    if (!selectedForm || !proofFile) return;
    setUploading(true);
    setError("");
    setSuccess("");
    try {
      const query = new URLSearchParams({ filename: proofFile.name });
      const updated = await uploadRequest(
        `/api/delivery-forms/${selectedForm.planilla_id}/proof?${query}`,
        proofFile,
      );
      setForms((current) => current.map((form) => (
        form.planilla_id === updated.planilla_id ? updated : form
      )));
      setProofFile(null);
      setSuccess("La imagen firmada quedó archivada con esta planilla.");
    } catch (cause) {
      setError(cause.message);
    } finally {
      setUploading(false);
    }
  }

  const sortedForms = formsPagination.pageItems;

  return (
    <div className="delivery-forms-layout">
      {error && <div className="feedback feedback-error" role="alert">{error}</div>}
      {success && <div className="feedback feedback-success" role="status">{success}</div>}
      <section className="panel inventory-panel">
        <div className="section-heading inventory-heading">
          <div>
            <h2>Nueva planilla de entrega</h2>
            <p className="subtitle">Los renglones se generan con los tipos de ropa registrados en el sistema.</p>
          </div>
        </div>
        {loading ? <p className="muted-state">Cargando bomberos y tipos de ropa…</p> : (
          <form className="delivery-form" onSubmit={createForm}>
            <div className="delivery-form-fields">
              <label>
                Bombero
                <select value={personLegajo} onChange={(event) => setPersonLegajo(event.target.value)} required>
                  <option value="">Seleccione un bombero</option>
                  {options.bomberos.map((person) => (
                    <option key={person.legajo} value={person.legajo}>
                      {person.apellidos}, {person.nombres} · {person.rango} · Legajo {person.legajo}
                    </option>
                  ))}
                </select>
              </label>
              <label>Casillero<input value={casillero} maxLength="40" onChange={(event) => setCasillero(event.target.value)} /></label>
              <label>Año<input type="number" min="1900" max="9999" value={year} onChange={(event) => setYear(event.target.value)} required /></label>
              <label>Fecha de control<input type="date" value={controlDate} onChange={(event) => setControlDate(event.target.value)} required /></label>
            </div>
            <div className="table-scroll delivery-items-scroll">
              <table className="delivery-items-table">
                <thead><tr><th>Descripción</th><th>N.º de control</th><th>Talle</th><th>Observaciones</th><th>Propio</th><th>Del cuartel</th></tr></thead>
                <tbody>
                  {options.tipos_ropa.map((type) => {
                    const item = formItems.find((row) => row.ropatipo_id === type.ropatipo_id);
                    return (
                      <tr key={type.ropatipo_id}>
                        <th scope="row">{type.nombre}</th>
                        <td><input aria-label={`Número de control: ${type.nombre}`} maxLength="80" value={item?.numero_control || ""} onChange={(event) => updateFormItem(type.ropatipo_id, "numero_control", event.target.value)} /></td>
                        <td><input aria-label={`Talle: ${type.nombre}`} maxLength="30" value={item?.talla || ""} onChange={(event) => updateFormItem(type.ropatipo_id, "talla", event.target.value)} /></td>
                        <td><input aria-label={`Observaciones: ${type.nombre}`} maxLength="500" value={item?.observaciones || ""} onChange={(event) => updateFormItem(type.ropatipo_id, "observaciones", event.target.value)} /></td>
                        <td><input aria-label={`Propio: ${type.nombre}`} type="checkbox" checked={Boolean(item?.propio)} onChange={(event) => updateFormItem(type.ropatipo_id, "propio", event.target.checked)} /></td>
                        <td><input aria-label={`Del cuartel: ${type.nombre}`} type="checkbox" checked={Boolean(item?.del_cuartel)} onChange={(event) => updateFormItem(type.ropatipo_id, "del_cuartel", event.target.checked)} /></td>
                      </tr>
                    );
                  })}
                  {!options.tipos_ropa.length && <tr><td className="empty-state" colSpan="6">Agregue tipos de ropa desde Gestión de stock para crear planillas.</td></tr>}
                </tbody>
              </table>
            </div>
            <label className="delivery-general-observations">
              Observaciones generales
              <textarea maxLength="2000" value={observations} onChange={(event) => setObservations(event.target.value)} />
            </label>
            <div className="form-actions">
              <button className="button button-primary" type="submit" disabled={saving || !options.bomberos.length || !options.tipos_ropa.length}>
                {saving ? "Guardando…" : "Crear planilla"}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="panel inventory-panel">
        <div className="section-heading inventory-heading">
          <div><h2>Planillas guardadas</h2><p className="subtitle">Abrí una planilla para imprimirla o consultar su comprobante firmado.</p></div>
          <span className="count-badge">{forms.length} planillas</span>
        </div>
        <div className="table-scroll">
          <table>
            <thead><tr><th>ID</th><th>Bombero</th><th>Legajo</th><th>Creación</th><th>Comprobante</th><th></th></tr></thead>
            <tbody>
              {sortedForms.map((form) => (
                <tr key={form.planilla_id}>
                  <td>#{form.planilla_id}</td>
                  <td>{form.bombero_nombre}<small className="table-subtext">{form.bombero_rango}</small></td>
                  <td>{form.legajo}</td>
                  <td>{formatLoadedAt(form.fecha_creacion)}</td>
                  <td>{form.tiene_comprobante ? "Imagen archivada" : "Pendiente"}</td>
                  <td><button className="text-button" type="button" onClick={() => setSelectedFormId(String(form.planilla_id))}>Ver planilla</button></td>
                </tr>
              ))}
              {!loading && !forms.length && <tr><td className="empty-state" colSpan="6">Todavía no hay planillas guardadas.</td></tr>}
              {loading && <tr><td className="empty-state" colSpan="6">Cargando planillas…</td></tr>}
            </tbody>
          </table>
        </div>
        <PaginationControls pagination={formsPagination.controls} />
      </section>

      {selectedForm && (
        <section className="panel inventory-panel delivery-preview-panel">
          <div className="section-heading inventory-heading delivery-preview-toolbar">
            <div><h2>Planilla #{selectedForm.planilla_id}</h2><p className="subtitle">Creada el {formatLoadedAt(selectedForm.fecha_creacion)} por {selectedForm.creado_por_nombre}.</p></div>
            <div className="delivery-toolbar-actions">
              <button className="button button-primary" type="button" onClick={() => window.print()}>Imprimir / Guardar PDF</button>
              <button className="button button-quiet" type="button" onClick={() => setSelectedFormId("")}>Cerrar</button>
            </div>
          </div>
          <article className="delivery-printable">
            <header className="delivery-document-heading">
              <img src="/bomberos-logo.png" alt="" />
              <div className="delivery-institution">
                <h2>Asociación Bomberos Voluntarios de Carlos Casares</h2>
                <p>Hipólito Yrigoyen 460 - Tel. (02395) 454198 - Emergencias 100</p>
                <p>(6530) Carlos Casares - Buenos Aires - República Argentina</p>
              </div>
              <div className="delivery-document-title">
                <strong>CONTROL DE ROPA</strong>
                <span>Planilla N.º {selectedForm.planilla_id}</span>
              </div>
            </header>
            <div className="delivery-person-details">
              <table>
                <tbody>
                  <tr>
                    <td colSpan="2"><strong>CASILLERO N°:</strong> {selectedForm.casillero || "—"}</td>
                    <td colSpan="2"><strong>AÑO:</strong> {selectedForm.anio}</td>
                    <td colSpan="2"><strong>LEGAJO N°:</strong> {selectedForm.legajo}</td>
                  </tr>
                  <tr>
                    <td colSpan="4"><strong>NOMBRE Y APELLIDO:</strong> {selectedForm.bombero_nombre}</td>
                    <td colSpan="2"><strong>GRADO:</strong> {selectedForm.bombero_rango}</td>
                  </tr>
                  <tr>
                    <td colSpan="6" className="delivery-control-date"><strong>FECHA DE CONTROL:</strong> {selectedForm.fecha_control}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="table-scroll delivery-print-table">
              <table>
                <thead><tr><th>Descripción</th><th>Control N°</th><th>Talles</th><th>Observaciones</th><th>Propio</th><th>Del cuartel</th></tr></thead>
                <tbody>{selectedForm.items.map((item) => (
                  <tr key={item.ropatipo_id}>
                    <th scope="row">{item.tipo_nombre}</th>
                    <td>{item.numero_control || " "}</td><td>{item.talla || " "}</td>
                    <td>{item.observaciones || " "}</td>
                    <td>{item.propio ? "X" : ""}</td><td>{item.del_cuartel ? "X" : ""}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <section className="delivery-document-observations"><strong>OBSERVACIONES:</strong><p>{selectedForm.observaciones || " "}</p></section>
            <footer className="delivery-signatures">
              <div className="delivery-signature-box"><strong>FIRMA DEL SUB OFICIAL ENCARGADO</strong></div>
              <div className="delivery-signature-fields">
                <div><strong>FIRMA EN CONFORMIDAD</strong></div>
                <div><strong>ACLARACIÓN</strong></div>
              </div>
            </footer>
            <div className="delivery-document-footer">
              <strong>ASOCIACIÓN BOMBEROS VOLUNTARIOS DE CARLOS CASARES</strong>
              <span>FUNDADA EL 19 DE AGOSTO DE 1957 - PERSONERÍA JURÍDICA N° 2663 DEL 5 DE MAYO DE 1958</span>
            </div>
          </article>
          <div className="delivery-proof-section">
            <div>
              <h3>Foto de confirmación firmada</h3>
              {selectedForm.tiene_comprobante
                ? <p className="muted-state">{selectedForm.comprobante_nombre} · cargada por {selectedForm.comprobante_subido_por} el {formatLoadedAt(selectedForm.comprobante_fecha_carga)}</p>
                : <p className="muted-state">Todavía no hay una imagen archivada para esta planilla.</p>}
            </div>
            {selectedForm.tiene_comprobante ? (
              <a className="text-button" href={`/api/delivery-forms/${selectedForm.planilla_id}/proof`} target="_blank" rel="noreferrer">Abrir imagen completa</a>
            ) : (
              <form className="delivery-proof-upload" onSubmit={uploadProof}>
                <label>Adjuntar imagen (PNG, JPEG o WebP; máximo 15 MB)
                  <input type="file" accept="image/png,image/jpeg,image/webp" capture="environment" required onChange={(event) => setProofFile(event.target.files?.[0] || null)} />
                </label>
                <button className="button button-primary" type="submit" disabled={!proofFile || uploading}>
                  {uploading ? "Archivando…" : "Guardar imagen firmada"}
                </button>
              </form>
            )}
          </div>
          {selectedForm.tiene_comprobante && (
            <img className="delivery-proof-image" src={`/api/delivery-forms/${selectedForm.planilla_id}/proof`} alt={`Comprobante firmado de la planilla ${selectedForm.planilla_id}`} />
          )}
        </section>
      )}
    </div>
  );
}

function MyClothingSection({ canReviewRequests }) {
  const [tab, setTab] = useState("mine");
  const [items, setItems] = useState([]);
  const [comments, setComments] = useState([]);
  const [requestStates, setRequestStates] = useState([]);
  const [reviewComments, setReviewComments] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingRopaId, setSavingRopaId] = useState(null);
  const [confirmingCommentId, setConfirmingCommentId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    async function loadClothing() {
      try {
        const requests = [
          request("/api/my/clothing/items"),
          request("/api/my/clothing/comments"),
          request("/api/my/clothing/request-states"),
        ];
        if (canReviewRequests) requests.push(request("/api/clothing/comments"));
        const [myItems, myComments, states, allComments = []] = await Promise.all(requests);
        setItems(myItems);
        setComments(myComments);
        setRequestStates(states);
        setReviewComments(allComments);
      } catch (cause) {
        setError(cause.message);
      } finally {
        setLoading(false);
      }
    }
    loadClothing();
  }, [canReviewRequests]);

  const pendingRequestCount = reviewComments.filter(
    (comment) => comment.estado_solicitado && !comment.confirmado,
  ).length;
  const myItemsPagination = usePagination(items, tab);
  const reviewPagination = usePagination(reviewComments, tab);

  function updateDraft(ropaId, field, value) {
    setDrafts((current) => ({
      ...current,
      [ropaId]: {
        comentario: "",
        estado_id: "",
        ...current[ropaId],
        [field]: value,
      },
    }));
  }

  async function saveComment(event, item) {
    event.preventDefault();
    const draft = drafts[item.ropa_id] || { comentario: "", estado_id: "" };
    setSavingRopaId(item.ropa_id);
    setError("");
    setNotice("");
    try {
      const created = await request(
        `/api/my/clothing/items/${item.ropa_id}/comments`,
        {
          method: "POST",
          body: JSON.stringify({
            comentario: draft.comentario,
            estado_id: draft.estado_id ? Number(draft.estado_id) : null,
          }),
        },
      );
      setComments((current) => [created, ...current]);
      setDrafts((current) => ({
        ...current,
        [item.ropa_id]: { comentario: "", estado_id: "" },
      }));
      setNotice(
        created.estado_solicitado
          ? "Comentario y solicitud enviados para revisión."
          : "Comentario guardado.",
      );
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSavingRopaId(null);
    }
  }

  async function confirmRequest(comment) {
    const confirmationKey = `${comment.legajo}:${comment.com_id}`;
    if (!window.confirm(`¿Confirmar el cambio de estado de ${comment.serial} a ${comment.estado_solicitado}?`)) return;
    setConfirmingCommentId(confirmationKey);
    setError("");
    setNotice("");
    try {
      const confirmed = await request(
        `/api/clothing/comments/${encodeURIComponent(comment.legajo)}/${comment.com_id}/confirm`,
        { method: "PATCH" },
      );
      const matchesComment = (entry) => (
        entry.legajo === confirmed.legajo && entry.com_id === confirmed.com_id
      );
      setReviewComments((current) => current.map((entry) => matchesComment(entry) ? confirmed : entry));
      setComments((current) => current.map((entry) => matchesComment(entry) ? confirmed : entry));
      setItems((current) => current.map((item) => item.ropa_id === confirmed.ropa_id
        ? { ...item, estado: confirmed.estado_actual }
        : item));
      setNotice(`Se confirmó el cambio de estado de ${confirmed.serial}.`);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setConfirmingCommentId("");
    }
  }

  return (
    <div className="content-stack">
      {(error || notice) && (
        <div className={`feedback ${error ? "feedback-error" : "feedback-success"}`} role="status">
          {error || notice}
        </div>
      )}
      <section className="panel inventory-panel my-clothing-panel">
        <div className="section-heading inventory-heading">
          <div><p className="eyebrow">Ropa asignada</p><h2>Mis prendas</h2></div>
          <span className="count-badge">{items.length} prendas</span>
        </div>
        {canReviewRequests && (
          <div className="inventory-tabs" role="tablist" aria-label="Prendas y solicitudes">
            <button type="button" role="tab" aria-selected={tab === "mine"} className={tab === "mine" ? "selected" : ""} onClick={() => setTab("mine")}>Mis prendas</button>
            <button type="button" role="tab" aria-selected={tab === "review"} className={tab === "review" ? "selected" : ""} onClick={() => setTab("review")}>Comentarios y solicitudes ({pendingRequestCount})</button>
          </div>
        )}

        {(!canReviewRequests || tab === "mine") && (
          <div className="my-clothing-list">
            <p className="permission-help">Solo se muestran las prendas que tiene asignadas actualmente. Puede dejar un comentario y, si corresponde, pedir un cambio de estado para revisión del administrador.</p>
            {myItemsPagination.pageItems.map((item) => {
              const itemComments = comments.filter((comment) => comment.ropa_id === item.ropa_id);
              const draft = drafts[item.ropa_id] || { comentario: "", estado_id: "" };
              return (
                <article className="my-clothing-item" key={item.ropa_id}>
                  <div className="my-clothing-heading">
                    <div><strong>{item.serial}</strong><span>{item.categoria}</span></div>
                    <span className="clothing-state-pill">{item.estado}</span>
                  </div>
                  <div className="my-clothing-dates">
                    <span>Talla: {item.sin_talla ? "Sin talla" : item.talla || "—"}</span>
                    <span>Garantía: {item.sin_garantia ? "Sin garantía" : item.fecha_garantia || "—"}</span>
                    <span>Vencimiento: {item.sin_vencimiento ? "Sin vencimiento" : item.fecha_vencimiento || "—"}</span>
                  </div>
                  <details className="my-clothing-details">
                    <summary>Comentarios y solicitudes ({itemComments.length})</summary>
                    <div className="my-clothing-comments">
                      <ClothingCommentsList comments={itemComments} />
                      {!itemComments.length && <p className="muted-state">Todavía no hay comentarios para esta prenda.</p>}
                      <form className="clothing-comment-form" onSubmit={(event) => saveComment(event, item)}>
                        <label>
                          Comentario
                          <textarea
                            value={draft.comentario}
                            onChange={(event) => updateDraft(item.ropa_id, "comentario", event.target.value)}
                            maxLength="2000"
                            required
                          />
                        </label>
                        <label>
                          Solicitar estado
                          <select value={draft.estado_id} onChange={(event) => updateDraft(item.ropa_id, "estado_id", event.target.value)}>
                            <option value="">Solo agregar comentario</option>
                            {requestStates.map((state) => <option key={state.estado_id} value={state.estado_id}>{state.nombre}</option>)}
                          </select>
                          <small>Los cambios solicitados requieren aprobación del administrador.</small>
                        </label>
                        <button className="button button-primary" type="submit" disabled={savingRopaId === item.ropa_id}>
                          {savingRopaId === item.ropa_id ? "Enviando…" : "Enviar comentario"}
                        </button>
                      </form>
                    </div>
                  </details>
                </article>
              );
            })}
            <PaginationControls pagination={myItemsPagination.controls} />
            {!loading && !items.length && <p className="empty-state">No tiene prendas asignadas actualmente.</p>}
            {loading && <p className="empty-state">Cargando sus prendas…</p>}
          </div>
        )}

        {canReviewRequests && tab === "review" && (
          <div className="my-clothing-list">
            <p className="permission-help">Revise los comentarios y solicitudes del personal. Confirmar una solicitud aplica el estado pedido a la prenda.</p>
            {reviewPagination.pageItems.map((comment) => {
              const hasRequest = Boolean(comment.estado_solicitado);
              const isPending = hasRequest && !comment.confirmado;
              const confirmationKey = `${comment.legajo}:${comment.com_id}`;
              return (
                <article className="clothing-comment-review" key={confirmationKey}>
                  <div className="my-clothing-heading">
                    <div><strong>{comment.serial} · {comment.categoria}</strong><span>{comment.autor} ({comment.legajo}) · {comment.fecha}</span></div>
                    <span className={`request-state ${isPending ? "request-pending" : comment.confirmado ? "request-approved" : ""}`}>
                      {isPending ? "Pendiente" : hasRequest ? "Confirmada" : "Comentario"}
                    </span>
                  </div>
                  <p className="clothing-comment-text">{comment.comentario}</p>
                  {hasRequest && (
                    <div className="request-state-details">
                      <span>Estado actual: <strong>{comment.estado_actual}</strong></span>
                      <span>Estado solicitado: <strong>{comment.estado_solicitado}</strong></span>
                    </div>
                  )}
                  {comment.confirmado && <small className="field-note">Confirmado por {comment.confirmado_por_nombre || comment.confirmado_por} · {comment.fecha_confirmacion}</small>}
                  {isPending && (
                    <button className="button button-primary" type="button" onClick={() => confirmRequest(comment)} disabled={confirmingCommentId === confirmationKey}>
                      {confirmingCommentId === confirmationKey ? "Confirmando…" : `Confirmar cambio a ${comment.estado_solicitado}`}
                    </button>
                  )}
                </article>
              );
            })}
            <PaginationControls pagination={reviewPagination.controls} />
            {!loading && !reviewComments.length && <p className="empty-state">No hay comentarios ni solicitudes.</p>}
            {loading && <p className="empty-state">Cargando comentarios y solicitudes…</p>}
          </div>
        )}
      </section>
    </div>
  );
}

function ClothingAssignmentsSection() {
  const [assignmentTab, setAssignmentTab] = useState("assign");
  const [assignees, setAssignees] = useState([]);
  const [items, setItems] = useState([]);
  const [assignmentSearch, setAssignmentSearch] = useState("");
  const [assignmentLegajo, setAssignmentLegajo] = useState("");
  const [assignmentIds, setAssignmentIds] = useState([]);
  const [returnIds, setReturnIds] = useState([]);
  const [assignmentSort, setAssignmentSort] = useState({ key: "serial", direction: 1 });
  const [returnSort, setReturnSort] = useState({ key: "serial", direction: 1 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    async function loadAssignments() {
      try {
        const [assigneeList, itemList] = await Promise.all([
          request("/api/clothing/assignees"),
          request("/api/clothing/items"),
        ]);
        setAssignees(assigneeList);
        setItems(itemList);
      } catch (cause) {
        setError(cause.message);
      } finally {
        setLoading(false);
      }
    }
    loadAssignments();
  }, []);

  const assignmentQuery = assignmentSearch.trim().toLocaleLowerCase();
  const matchesAssignmentSearch = (item) => !assignmentQuery
    || item.serial.toLocaleLowerCase().includes(assignmentQuery)
    || item.categoria.toLocaleLowerCase().includes(assignmentQuery)
    || (item.asignado_a || "").toLocaleLowerCase().includes(assignmentQuery);
  const assignableItems = items.filter((item) => (
    !item.inactivo
    && !item.asignado_legajo
    && item.estado.toLocaleLowerCase() === "disponible"
    && matchesAssignmentSearch(item)
  ));
  const assignedItems = items.filter((item) => (
    !item.inactivo && Boolean(item.asignado_legajo) && matchesAssignmentSearch(item)
  ));
  const sortedAssignableItems = sortRecords(assignableItems, assignmentSort);
  const sortedAssignedItems = sortRecords(assignedItems, returnSort);
  const assignablePagination = usePagination(
    sortedAssignableItems,
    `${assignmentSearch}|${assignmentSort.key}|${assignmentSort.direction}`,
  );
  const assignedPagination = usePagination(
    sortedAssignedItems,
    `${assignmentSearch}|${returnSort.key}|${returnSort.direction}`,
  );
  const allAssignableSelected = assignablePagination.pageItems.length > 0
    && assignablePagination.pageItems.every((item) => assignmentIds.includes(item.ropa_id));
  const allAssignedSelected = assignedPagination.pageItems.length > 0
    && assignedPagination.pageItems.every((item) => returnIds.includes(item.ropa_id));

  function sortAssignmentBy(key) {
    setAssignmentSort((current) => ({
      key,
      direction: current.key === key ? -current.direction : 1,
    }));
  }

  function sortReturnBy(key) {
    setReturnSort((current) => ({
      key,
      direction: current.key === key ? -current.direction : 1,
    }));
  }

  async function assignSelectedItems() {
    if (!assignmentLegajo || !assignmentIds.length) return;
    const assignee = assignees.find((user) => user.legajo === assignmentLegajo);
    if (!assignee) {
      setError("Seleccione un usuario activo para asignar las prendas.");
      return;
    }
    const assigneeName = `${assignee.nombres} ${assignee.apellidos}`;
    if (!window.confirm(`¿Asignar ${assignmentIds.length} prenda(s) a ${assigneeName}?`)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const updatedItems = await request("/api/clothing/assignments", {
        method: "POST",
        body: JSON.stringify({ legajo: assignmentLegajo, ropa_ids: assignmentIds }),
      });
      const updatesById = new Map(updatedItems.map((item) => [item.ropa_id, item]));
      setItems((current) => current.map((item) => updatesById.get(item.ropa_id) || item));
      setAssignmentIds([]);
      setNotice(`${updatedItems.length} prenda${updatedItems.length === 1 ? "" : "s"} asignada${updatedItems.length === 1 ? "" : "s"} a ${assigneeName}.`);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  async function returnSelectedItems() {
    if (!returnIds.length) return;
    if (!window.confirm(`¿Devolver ${returnIds.length} prenda(s) al stock disponible?`)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const updatedItems = await request("/api/clothing/returns", {
        method: "POST",
        body: JSON.stringify({ ropa_ids: returnIds }),
      });
      const updatesById = new Map(updatedItems.map((item) => [item.ropa_id, item]));
      setItems((current) => current.map((item) => updatesById.get(item.ropa_id) || item));
      setReturnIds([]);
      setNotice(`${updatedItems.length} prenda${updatedItems.length === 1 ? "" : "s"} devuelta${updatedItems.length === 1 ? "" : "s"} al stock.`);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  function toggleVisibleAssignmentItems(checked) {
    const visibleIds = new Set(assignablePagination.pageItems.map((item) => item.ropa_id));
    setAssignmentIds((current) => checked
      ? [...new Set([...current, ...visibleIds])]
      : current.filter((id) => !visibleIds.has(id)));
  }

  function toggleAssignmentItem(ropaId, checked) {
    setAssignmentIds((current) => checked
      ? [...new Set([...current, ropaId])]
      : current.filter((id) => id !== ropaId));
  }

  function toggleVisibleReturnItems(checked) {
    const visibleIds = new Set(assignedPagination.pageItems.map((item) => item.ropa_id));
    setReturnIds((current) => checked
      ? [...new Set([...current, ...visibleIds])]
      : current.filter((id) => !visibleIds.has(id)));
  }

  function toggleReturnItem(ropaId, checked) {
    setReturnIds((current) => checked
      ? [...new Set([...current, ropaId])]
      : current.filter((id) => id !== ropaId));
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
          <div><p className="eyebrow">Prendas y personal</p><h2>Asignación de prendas</h2></div>
          <span className="count-badge">{items.filter((item) => item.asignado_legajo && !item.inactivo).length} asignadas</span>
        </div>
        <p className="permission-help">Asigne prendas disponibles a un usuario o gestione la devolución de las que ya están en uso.</p>
        <div className="inventory-tabs assignment-tabs" role="tablist" aria-label="Operaciones de asignación">
          <button id="assignment-tab-assign" type="button" role="tab" aria-selected={assignmentTab === "assign"} aria-controls="assignment-panel-assign" className={assignmentTab === "assign" ? "selected" : ""} onClick={() => setAssignmentTab("assign")}>Asignar prendas</button>
          <button id="assignment-tab-return" type="button" role="tab" aria-selected={assignmentTab === "return"} aria-controls="assignment-panel-return" className={assignmentTab === "return" ? "selected" : ""} onClick={() => setAssignmentTab("return")}>Devolver al stock</button>
        </div>

        {assignmentTab === "assign" && (
          <section id="assignment-panel-assign" className="assignment-subsection" role="tabpanel" aria-labelledby="assignment-tab-assign">
            <div className="section-heading assignment-subheading">
              <div><h3>Asignar stock disponible</h3><span className="field-note">{assignableItems.length} prendas disponibles</span></div>
              <button className="button button-primary" type="button" onClick={assignSelectedItems} disabled={saving || !assignmentLegajo || !assignmentIds.length}>
                {saving ? "Procesando…" : `Asignar seleccionadas (${assignmentIds.length})`}
              </button>
            </div>
            <p className="permission-help">Seleccione un usuario y marque hasta 500 prendas para asociarlas en una operación. Las prendas asignadas pasan al estado “En uso”.</p>
            <label className="assignment-user-select">
              Usuario destinatario
              <select value={assignmentLegajo} onChange={(event) => setAssignmentLegajo(event.target.value)} disabled={saving}>
                <option value="">Seleccione un usuario activo</option>
                {assignees.map((user) => (
                  <option key={user.legajo} value={user.legajo}>{user.apellidos}, {user.nombres} ({user.legajo})</option>
                ))}
              </select>
            </label>
            <label className="assignment-search">
              Buscar prendas
              <input
                type="search"
                placeholder="Buscar por serial o categoría"
                value={assignmentSearch}
                onChange={(event) => setAssignmentSearch(event.target.value)}
              />
            </label>
            {!assignees.length && !loading && <p className="muted-state">No hay usuarios activos para asignar prendas.</p>}
            <div className="table-scroll">
              <table className="assignment-table">
                <thead><tr>
                  <th><input type="checkbox" aria-label="Seleccionar todas las prendas disponibles de esta página" checked={allAssignableSelected} disabled={saving || !assignablePagination.pageItems.length} onChange={(event) => toggleVisibleAssignmentItems(event.target.checked)} /></th>
                  <SortableHeader label="Serial" sortKey="serial" sort={assignmentSort} onSort={sortAssignmentBy} />
                  <SortableHeader label="Categoría" sortKey="categoria" sort={assignmentSort} onSort={sortAssignmentBy} />
                  <SortableHeader label="Talla" sortKey="talla" sort={assignmentSort} onSort={sortAssignmentBy} />
                  <SortableHeader label="Estado" sortKey="estado" sort={assignmentSort} onSort={sortAssignmentBy} />
                  <SortableHeader label="Cargado al stock" sortKey="fecha_carga" sort={assignmentSort} onSort={sortAssignmentBy} />
                </tr></thead>
                <tbody>
                  {assignablePagination.pageItems.map((item) => (
                    <tr key={item.ropa_id}>
                      <td><input type="checkbox" aria-label={`Seleccionar ${item.serial} para asignar`} checked={assignmentIds.includes(item.ropa_id)} disabled={saving} onChange={(event) => toggleAssignmentItem(item.ropa_id, event.target.checked)} /></td>
                      <td className="legajo-cell">{item.serial}</td><td>{item.categoria}</td><td>{item.sin_talla ? "Sin talla" : item.talla || "—"}</td><td>{item.estado}</td><td>{formatLoadedAt(item.fecha_carga)}</td>
                    </tr>
                  ))}
                  {!loading && !assignableItems.length && <tr><td className="empty-state" colSpan="6">No hay prendas disponibles que coincidan con la búsqueda.</td></tr>}
                  {loading && <tr><td className="empty-state" colSpan="6">Cargando prendas…</td></tr>}
                </tbody>
              </table>
            </div>
            <PaginationControls pagination={assignablePagination.controls} />
          </section>
        )}

        {assignmentTab === "return" && (
          <section id="assignment-panel-return" className="assignment-subsection" role="tabpanel" aria-labelledby="assignment-tab-return">
            <div className="section-heading assignment-subheading">
              <div><h3>Prendas asignadas</h3><span className="field-note">{assignedItems.length} prendas en uso</span></div>
              <button className="button button-quiet" type="button" onClick={returnSelectedItems} disabled={saving || !returnIds.length}>
                {saving ? "Procesando…" : `Devolver seleccionadas (${returnIds.length})`}
              </button>
            </div>
            <p className="permission-help">Seleccione las prendas que recibe para cerrar su asignación y devolverlas al estado “Disponible”.</p>
            <label className="assignment-search">
              Buscar prendas o usuario
              <input
                type="search"
                placeholder="Buscar por serial, categoría o usuario"
                value={assignmentSearch}
                onChange={(event) => setAssignmentSearch(event.target.value)}
              />
            </label>
            <div className="table-scroll">
              <table className="assignment-table">
                <thead><tr>
                  <th><input type="checkbox" aria-label="Seleccionar todas las prendas asignadas de esta página" checked={allAssignedSelected} disabled={saving || !assignedPagination.pageItems.length} onChange={(event) => toggleVisibleReturnItems(event.target.checked)} /></th>
                  <SortableHeader label="Serial" sortKey="serial" sort={returnSort} onSort={sortReturnBy} />
                  <SortableHeader label="Categoría" sortKey="categoria" sort={returnSort} onSort={sortReturnBy} />
                  <SortableHeader label="Talla" sortKey="talla" sort={returnSort} onSort={sortReturnBy} />
                  <SortableHeader label="Usuario" sortKey="asignado_a" sort={returnSort} onSort={sortReturnBy} />
                  <SortableHeader label="Legajo" sortKey="asignado_legajo" sort={returnSort} onSort={sortReturnBy} />
                  <SortableHeader label="Cargado al stock" sortKey="fecha_carga" sort={returnSort} onSort={sortReturnBy} />
                </tr></thead>
                <tbody>
                  {assignedPagination.pageItems.map((item) => (
                    <tr key={item.ropa_id}>
                      <td><input type="checkbox" aria-label={`Seleccionar ${item.serial} para devolver`} checked={returnIds.includes(item.ropa_id)} disabled={saving} onChange={(event) => toggleReturnItem(item.ropa_id, event.target.checked)} /></td>
                      <td className="legajo-cell">{item.serial}</td><td>{item.categoria}</td><td>{item.sin_talla ? "Sin talla" : item.talla || "—"}</td><td>{item.asignado_a}</td><td>{item.asignado_legajo}</td><td>{formatLoadedAt(item.fecha_carga)}</td>
                    </tr>
                  ))}
                  {!loading && !assignedItems.length && <tr><td className="empty-state" colSpan="7">No hay prendas asignadas que coincidan con la búsqueda.</td></tr>}
                  {loading && <tr><td className="empty-state" colSpan="7">Cargando asignaciones…</td></tr>}
                </tbody>
              </table>
            </div>
            <PaginationControls pagination={assignedPagination.controls} />
          </section>
        )}
      </section>
    </div>
  );
}

function InventorySection({ canManageStock }) {
  const [tab, setTab] = useState("items");
  const [categories, setCategories] = useState([]);
  const [providers, setProviders] = useState([]);
  const [states, setStates] = useState([]);
  const [items, setItems] = useState([]);
  const [history, setHistory] = useState([]);
  const [itemSearch, setItemSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [warrantyFrom, setWarrantyFrom] = useState("");
  const [warrantyTo, setWarrantyTo] = useState("");
  const [expiryFrom, setExpiryFrom] = useState("");
  const [expiryTo, setExpiryTo] = useState("");
  const [sort, setSort] = useState({ key: "serial", direction: 1 });
  const [categoryForm, setCategoryForm] = useState({ nombre: "", iniciales: "" });
  const [form, setForm] = useState({
    ropatipo_id: "",
    proveedor_id: "",
    estado_id: "",
    talla: "",
    sin_talla: false,
    fecha_garantia: "",
    fecha_vencimiento: "",
    sin_garantia: false,
    sin_vencimiento: false,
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
      || item.estado.toLocaleLowerCase().includes(search)
      || (item.proveedor || "").toLocaleLowerCase().includes(search);
    const matchesCategory = !categoryFilter
      || item.ropatipo_id === Number(categoryFilter);
    const matchesState = !stateFilter
      || item.estado_id === Number(stateFilter);
    const matchesWarrantyFrom = !warrantyFrom
      || Boolean(item.fecha_garantia && item.fecha_garantia >= warrantyFrom);
    const matchesWarrantyTo = !warrantyTo
      || Boolean(item.fecha_garantia && item.fecha_garantia <= warrantyTo);
    const matchesExpiryFrom = !expiryFrom
      || Boolean(item.fecha_vencimiento && item.fecha_vencimiento >= expiryFrom);
    const matchesExpiryTo = !expiryTo
      || Boolean(item.fecha_vencimiento && item.fecha_vencimiento <= expiryTo);
    return matchesSearch
      && matchesCategory
      && matchesState
      && matchesWarrantyFrom
      && matchesWarrantyTo
      && matchesExpiryFrom
      && matchesExpiryTo;
  });
  const sortedItems = [...filteredItems].sort((a, b) => {
    const left = a[sort.key];
    const right = b[sort.key];
    if (left == null || left === "") return right == null || right === "" ? 0 : 1;
    if (right == null || right === "") return -1;
    const comparison = typeof left === "number" && typeof right === "number"
      ? left - right
      : String(left).localeCompare(String(right), undefined, {
        numeric: true,
        sensitivity: "base",
      });
    return comparison * sort.direction;
  });
  const categoryPagination = usePagination(categories, tab);
  const itemPagination = usePagination(
    sortedItems,
    `${itemSearch}|${categoryFilter}|${stateFilter}|${warrantyFrom}|${warrantyTo}|${expiryFrom}|${expiryTo}|${sort.key}|${sort.direction}`,
  );
  const historyPagination = usePagination(history, tab);
  const hasActiveFilters = Boolean(
    itemSearch || categoryFilter || stateFilter
      || warrantyFrom || warrantyTo || expiryFrom || expiryTo,
  );
  const selectedItems = items.filter(
    (item) => selectedIds.includes(item.ropa_id) && !item.inactivo,
  );
  const labelsPagination = usePagination(selectedItems, tab);
  const selectablePageItems = itemPagination.pageItems.filter((item) => !item.inactivo);
  const allPageItemsSelected = selectablePageItems.length > 0
    && selectablePageItems.every((item) => selectedIds.includes(item.ropa_id));
  const editingItem = items.find((item) => item.ropa_id === editingId);
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  function dateStatusClass(value) {
    if (!value) return "inventory-date";
    return value < todayIso
      ? "inventory-date inventory-date-expired"
      : "inventory-date inventory-date-valid";
  }

  function sortableHeader(label, key) {
    const active = sort.key === key;
    const ariaSort = active
      ? sort.direction === 1 ? "ascending" : "descending"
      : "none";
    return (
      <th aria-sort={ariaSort} key={key}>
        <button
          className="inventory-sort-button"
          type="button"
          onClick={() => setSort((current) => ({
            key,
            direction: current.key === key ? -current.direction : 1,
          }))}
        >
          {label}
          <span aria-hidden="true">{active ? (sort.direction === 1 ? " ▲" : " ▼") : " ↕"}</span>
        </button>
      </th>
    );
  }

  async function loadInventory() {
    setLoading(true);
    try {
      const providerListRequest = canManageStock
        ? request("/api/providers")
        : Promise.resolve([]);
      const [categoryList, providerList, stateList, itemList, historyList] = await Promise.all([
        request("/api/clothing/categories"),
        providerListRequest,
        request("/api/clothing/states"),
        request("/api/clothing/items"),
        request("/api/clothing/history"),
      ]);
      setCategories(categoryList);
      setProviders(providerList);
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
      proveedor_id: "",
      estado_id: availableState?.estado_id ?? states[0]?.estado_id ?? "",
      talla: "",
      sin_talla: false,
      fecha_garantia: "",
      fecha_vencimiento: "",
      sin_garantia: false,
      sin_vencimiento: false,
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
      proveedor_id: item.proveedor_id ?? "",
      estado_id: item.estado_id,
      talla: item.talla || "",
      sin_talla: item.sin_talla,
      fecha_garantia: item.fecha_garantia || "",
      fecha_vencimiento: item.fecha_vencimiento || "",
      sin_garantia: item.sin_garantia,
      sin_vencimiento: item.sin_vencimiento,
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
      proveedor_id: form.proveedor_id ? Number(form.proveedor_id) : null,
      talla: form.sin_talla ? "" : form.talla,
      sin_talla: form.sin_talla,
      fecha_garantia: form.sin_garantia ? "" : form.fecha_garantia,
      fecha_vencimiento: form.sin_vencimiento ? "" : form.fecha_vencimiento,
      sin_garantia: form.sin_garantia,
      sin_vencimiento: form.sin_vencimiento,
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
    const visibleIds = new Set(selectablePageItems.map((item) => item.ropa_id));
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
          {canManageStock && <button type="button" className={tab === "categories" ? "selected" : ""} onClick={() => setTab("categories")}>Categorías</button>}
          {canManageStock && <button type="button" className={tab === "labels" ? "selected" : ""} onClick={() => setTab("labels")}>Etiquetas</button>}
          <button type="button" className={tab === "history" ? "selected" : ""} onClick={() => setTab("history")}>Historial</button>
        </div>

        {canManageStock && tab === "categories" && (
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
                {categoryPagination.pageItems.map((category) => (
                  <article className="category-card" key={category.ropatipo_id}>
                    <span className="category-initials">{category.iniciales}</span>
                    <div><strong>{category.nombre}</strong><small>Prefijo de serial: {category.iniciales}</small></div>
                  </article>
                ))}
                {!categories.length && <p className="muted-state">Todavía no hay categorías.</p>}
              </div>
            )}
            {!loading && <PaginationControls pagination={categoryPagination.controls} />}
          </div>
        )}

        {tab === "items" && (
          <div className="inventory-section">
            <div className="section-heading"><div><p className="eyebrow">Existencias</p><h2>Prendas cargadas</h2></div>
              {canManageStock && <button className="button button-primary" type="button" onClick={beginCreateItem} disabled={!categories.length || !states.length}>Nueva prenda</button>}
            </div>
            {canManageStock && !categories.length && <p className="muted-state">Primero cree una categoría para cargar prendas.</p>}
            {canManageStock && showItemForm && (
              <form className="inventory-form" onSubmit={saveItem}>
                <label>Categoría
                  <select value={form.ropatipo_id} onChange={(event) => setForm({ ...form, ropatipo_id: event.target.value })} disabled={Boolean(editingId)} required>
                    {categories.map((category) => <option key={category.ropatipo_id} value={category.ropatipo_id}>{category.nombre} ({category.iniciales})</option>)}
                  </select>
                </label>
                <label>Proveedor
                  <select value={form.proveedor_id} onChange={(event) => setForm({ ...form, proveedor_id: event.target.value })}>
                    <option value="">Sin proveedor</option>
                    {providers.filter((provider) => !provider.inactivo || provider.proveedor_id === Number(form.proveedor_id)).map((provider) => (
                      <option key={provider.proveedor_id} value={provider.proveedor_id} disabled={provider.inactivo}>
                        {provider.nombre}{provider.inactivo ? " (dado de baja)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label>Estado
                  <select value={form.estado_id} onChange={(event) => setForm({ ...form, estado_id: event.target.value })} disabled={Boolean(editingItem?.asignado_legajo)} required>
                    {states.map((state) => <option key={state.estado_id} value={state.estado_id}>{state.nombre}</option>)}
                  </select>
                  {editingItem?.asignado_legajo && <small className="field-note">Devuelva la prenda al stock para cambiar su estado.</small>}
                </label>
                <label>Talla<input type="text" value={form.talla} onChange={(event) => setForm({ ...form, talla: event.target.value })} maxLength="30" placeholder="Ej.: M, 42 o 10" disabled={form.sin_talla} /></label>
                <label className="inventory-option-checkbox"><input type="checkbox" checked={form.sin_talla} onChange={(event) => setForm({ ...form, sin_talla: event.target.checked, talla: event.target.checked ? "" : form.talla })} />Sin talla</label>
                <label>Fin de garantía<input type="date" value={form.fecha_garantia} onChange={(event) => setForm({ ...form, fecha_garantia: event.target.value })} disabled={form.sin_garantia} /></label>
                <label className="inventory-option-checkbox"><input type="checkbox" checked={form.sin_garantia} onChange={(event) => setForm({ ...form, sin_garantia: event.target.checked, fecha_garantia: event.target.checked ? "" : form.fecha_garantia })} />Sin garantía</label>
                <label>Vencimiento<input type="date" value={form.fecha_vencimiento} onChange={(event) => setForm({ ...form, fecha_vencimiento: event.target.value })} disabled={form.sin_vencimiento} /></label>
                <label className="inventory-option-checkbox"><input type="checkbox" checked={form.sin_vencimiento} onChange={(event) => setForm({ ...form, sin_vencimiento: event.target.checked, fecha_vencimiento: event.target.checked ? "" : form.fecha_vencimiento })} />Sin vencimiento</label>
                {!editingId && <label>Cantidad a cargar<input type="number" min="1" max="500" step="1" value={form.cantidad} onChange={(event) => setForm({ ...form, cantidad: event.target.value })} required /></label>}
                <div className="form-actions">
                  <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Guardando…" : editingId ? "Guardar cambios" : "Cargar prendas"}</button>
                  <button className="button button-quiet" type="button" onClick={cancelItemForm}>Cancelar</button>
                  {editingId && <span className="field-note">El serial y la categoría no se modifican.</span>}
                </div>
              </form>
            )}
            {showItemForm && !editingId && <p className="permission-help">La talla, el estado y las fechas seleccionadas se aplicarán a todas las prendas del lote. La carga máxima es de 500 por operación.</p>}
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
                <button className="button button-quiet clear-inventory-filters" type="button" onClick={() => {
                  setItemSearch("");
                  setCategoryFilter("");
                  setStateFilter("");
                  setWarrantyFrom("");
                  setWarrantyTo("");
                  setExpiryFrom("");
                  setExpiryTo("");
                }}>
                  Limpiar filtros
                </button>
              )}
            </div>
            <div className="inventory-date-filters" aria-label="Filtrar por garantía y vencimiento">
              <label>Garantía desde<input type="date" value={warrantyFrom} onChange={(event) => setWarrantyFrom(event.target.value)} /></label>
              <label>Garantía hasta<input type="date" value={warrantyTo} onChange={(event) => setWarrantyTo(event.target.value)} /></label>
              <label>Vencimiento desde<input type="date" value={expiryFrom} onChange={(event) => setExpiryFrom(event.target.value)} /></label>
              <label>Vencimiento hasta<input type="date" value={expiryTo} onChange={(event) => setExpiryTo(event.target.value)} /></label>
            </div>
            <p className="inventory-result-count">Mostrando {filteredItems.length} de {items.length} prendas</p>
            <div className="table-scroll">
              <table>
                <thead><tr>
                  {canManageStock && <th><input type="checkbox" aria-label="Seleccionar todas las prendas de esta página" checked={allPageItemsSelected} disabled={!selectablePageItems.length} onChange={(event) => toggleVisibleItems(event.target.checked)} /></th>}
                  {sortableHeader("Serial", "serial")}
                  {sortableHeader("Categoría", "categoria")}
                  {sortableHeader("Proveedor", "proveedor")}
                  {sortableHeader("Estado", "estado")}
                  {sortableHeader("Asignado a", "asignado_a")}
                  {sortableHeader("Talla", "talla")}
                  {sortableHeader("Garantía", "fecha_garantia")}
                  {sortableHeader("Vencimiento", "fecha_vencimiento")}
                  {sortableHeader("Cargado al stock", "fecha_carga")}
                  {sortableHeader("Situación", "inactivo")}
                  {sortableHeader("Etiquetas", "impreso")}
                  {canManageStock && <th><span className="sr-only">Acciones</span></th>}
                </tr></thead>
                <tbody>
                  {itemPagination.pageItems.map((item) => (
                    <tr key={item.ropa_id} className={item.inactivo ? "row-inactive" : ""}>
                      {canManageStock && <td><input type="checkbox" aria-label={`Seleccionar etiqueta ${item.serial}`} checked={selectedIds.includes(item.ropa_id)} disabled={item.inactivo} onChange={(event) => toggleItemSelection(item.ropa_id, event.target.checked)} /></td>}
                      <td className="legajo-cell">{item.serial}</td><td>{item.categoria}</td><td>{item.proveedor || "—"}{item.proveedor_inactivo && <small className="table-subtext">Proveedor dado de baja</small>}</td><td>{item.estado}</td><td>{item.asignado_a || "—"}{item.asignado_legajo && <small className="table-subtext">{item.asignado_legajo}</small>}</td>
                      <td>{item.sin_talla ? "Sin talla" : item.talla || "—"}</td>
                      <td className={dateStatusClass(item.fecha_garantia)}>{item.sin_garantia ? "Sin garantía" : item.fecha_garantia || "—"}</td><td className={dateStatusClass(item.fecha_vencimiento)}>{item.sin_vencimiento ? "Sin vencimiento" : item.fecha_vencimiento || "—"}</td>
                      <td>{formatLoadedAt(item.fecha_carga)}</td>
                      <td><span className={`status-pill ${item.inactivo ? "status-inactive" : "status-active"}`}><span className="status-dot" />{item.inactivo ? "Baja" : "Activa"}</span></td>
                      <td className="stock-flags">
                        <span className={`stock-flag ${item.impreso ? "stock-flag-printed" : "stock-flag-pending"}`}>{item.impreso ? "Impresa" : "Sin imprimir"}</span>
                        {wasRecentlyLoaded(item) && <span className="stock-flag stock-flag-new" title={`Cargada: ${item.fecha_carga}`}>Nueva</span>}
                      </td>
                      {canManageStock && <td className="actions-cell">{!item.inactivo && <><button className="text-button" type="button" onClick={() => beginEditItem(item)}>Modificar</button><button className="text-button text-danger" type="button" onClick={() => deactivateItem(item)}>Dar de baja</button></>}</td>}
                    </tr>
                  ))}
                  {!loading && !filteredItems.length && <tr><td className="empty-state" colSpan={canManageStock ? 13 : 11}>{items.length && hasActiveFilters ? "No hay prendas que coincidan con la búsqueda y los filtros." : "Todavía no hay prendas cargadas."}</td></tr>}
                  {loading && <tr><td className="empty-state" colSpan={canManageStock ? 13 : 11}>Cargando stock…</td></tr>}
                </tbody>
              </table>
            </div>
            <PaginationControls pagination={itemPagination.controls} />
          </div>
        )}

        {canManageStock && tab === "labels" && (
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
              <>
                <div className="print-sheet print-sheet-visible">
                  {labelsPagination.pageItems.map((item) => (
                    <article className="print-label" key={item.ropa_id}>
                      <strong className="print-label-code">{item.serial}</strong>
                      <span>Talla: {item.sin_talla ? "Sin talla" : item.talla || "—"}</span>
                      <span>Garantía: {item.sin_garantia ? "Sin garantía" : item.fecha_garantia || "Sin fecha"}</span>
                      <span>Vencimiento: {item.sin_vencimiento ? "Sin vencimiento" : item.fecha_vencimiento || "Sin fecha"}</span>
                    </article>
                  ))}
                </div>
                <PaginationControls pagination={labelsPagination.controls} />
                <div className="print-sheet print-sheet-all" aria-hidden="true">
                  {selectedItems.map((item) => (
                    <article className="print-label" key={item.ropa_id}>
                    <strong className="print-label-code">{item.serial}</strong>
                    <span>Talla: {item.sin_talla ? "Sin talla" : item.talla || "—"}</span>
                    <span>Garantía: {item.sin_garantia ? "Sin garantía" : item.fecha_garantia || "Sin fecha"}</span>
                    <span>Vencimiento: {item.sin_vencimiento ? "Sin vencimiento" : item.fecha_vencimiento || "Sin fecha"}</span>
                    </article>
                  ))}
                </div>
              </>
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
                  {historyPagination.pageItems.map((entry) => (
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
            <PaginationControls pagination={historyPagination.controls} />
          </div>
        )}
      </section>
    </div>
  );
}

const SECTION_ROUTES = {
  users: "/users",
  permissions: "/permissions",
  history: "/history",
  inventory: "/inventory",
  assignments: "/assignments",
  providers: "/providers",
  "delivery-forms": "/delivery-forms",
  "my-clothing": "/my-clothing",
};

function getUserCapabilities(user) {
  const permissions = new Set(user.permissions);
  const canManageStock = user.is_admin || permissions.has("Gestionar stock");
  const canManageUsers = user.is_admin || permissions.has("Gestionar usuarios");
  const canManagePermissions = user.is_admin || permissions.has("Gestionar permisos");
  return {
    canManageUsers,
    canManagePermissions,
    canManageStock,
    canAccessStock: canManageStock || permissions.has("Consultar stock sin modificarlo"),
    canManageProviders: canManageStock || permissions.has("Gestionar proveedores y catálogos"),
    canManageAssignments: canManageStock || permissions.has("Gestionar asignaciones y devoluciones"),
    canManageDeliveryForms: user.is_admin || permissions.has("Gestionar planillas de entrega"),
    canReviewRequests: canManageStock || permissions.has("Revisar solicitudes de prendas"),
    canViewHistory: canManageUsers
      || canManagePermissions
      || permissions.has("Ver historial de usuarios y permisos"),
  };
}

function getDefaultSection(user) {
  const capabilities = getUserCapabilities(user);
  if (capabilities.canManageUsers) return "users";
  if (capabilities.canManagePermissions) return "permissions";
  if (capabilities.canAccessStock) return "inventory";
  if (capabilities.canManageProviders) return "providers";
  if (capabilities.canManageAssignments) return "assignments";
  if (capabilities.canManageDeliveryForms) return "delivery-forms";
  if (capabilities.canViewHistory) return "history";
  return "my-clothing";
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
        : window.location.pathname === "/history" ? "history"
          : window.location.pathname === "/providers" ? "providers"
            : window.location.pathname === "/assignments" ? "assignments"
              : window.location.pathname === "/delivery-forms" ? "delivery-forms"
                : window.location.pathname === "/my-clothing" ? "my-clothing" : "users",
  );
  const [mobileMenu, setMobileMenu] = useState(false);
  const [sessionError, setSessionError] = useState("");
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    if (!mobileMenu) return undefined;
    function closeOnEscape(event) {
      if (event.key === "Escape") setMobileMenu(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileMenu]);

  useEffect(() => {
    function handlePopState() {
      const currentPath = window.location.pathname;
      setPath(currentPath);
      setSession(currentPath === "/" ? null : undefined);
      setActiveSection(currentPath === "/permissions" ? "permissions"
        : currentPath === "/inventory" ? "inventory"
          : currentPath === "/history" ? "history"
            : currentPath === "/providers" ? "providers"
              : currentPath === "/assignments" ? "assignments"
                : currentPath === "/delivery-forms" ? "delivery-forms"
                  : currentPath === "/my-clothing" ? "my-clothing" : "users");
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (path === "/") {
      setSession(null);
      return;
    }
    if (path !== "/users" && path !== "/permissions" && path !== "/inventory" && path !== "/history" && path !== "/providers" && path !== "/assignments" && path !== "/delivery-forms" && path !== "/my-clothing") {
      window.history.replaceState({}, "", "/");
      setPath("/");
      setSession(null);
      return;
    }

    let active = true;
    request("/api/session")
      .then((user) => {
        if (active) {
          const {
            canManageUsers,
            canManagePermissions,
            canAccessStock,
            canManageProviders,
            canManageAssignments,
            canManageDeliveryForms,
            canViewHistory,
          } = getUserCapabilities(user);
          const routeAllowed = path === "/my-clothing"
            || (path === "/users" && canManageUsers)
            || (path === "/permissions" && canManagePermissions)
            || (path === "/inventory" && canAccessStock)
            || (path === "/providers" && canManageProviders)
            || (path === "/assignments" && canManageAssignments)
            || (path === "/delivery-forms" && canManageDeliveryForms)
            || (path === "/history" && canViewHistory);
          if (routeAllowed) {
            setSession(user);
          } else {
            const defaultSection = getDefaultSection(user);
            const destination = SECTION_ROUTES[defaultSection];
            window.history.replaceState({}, "", destination);
            setPath(destination);
            setActiveSection(defaultSection);
            setSession(user);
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
    const destination = SECTION_ROUTES[section] || SECTION_ROUTES.users;
    window.history.pushState({}, "", destination);
    setPath(destination);
    setActiveSection(section);
    setMobileMenu(false);
  }

  function login(user) {
    const section = getDefaultSection(user);
    setSession(user);
    setSessionError("");
    setActiveSection(section);
    const destination = SECTION_ROUTES[section];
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

  const {
    canManageUsers,
    canManagePermissions,
    canManageStock,
    canAccessStock,
    canManageProviders,
    canManageAssignments,
    canManageDeliveryForms,
    canReviewRequests,
    canViewHistory,
  } = getUserCapabilities(session);
  const hasActiveSectionAccess = activeSection === "users"
    ? canManageUsers
    : activeSection === "permissions" ? canManagePermissions
      : activeSection === "history" ? canViewHistory
        : activeSection === "inventory" ? canAccessStock
          : activeSection === "assignments" ? canManageAssignments
            : activeSection === "providers" ? canManageProviders
              : activeSection === "delivery-forms" ? canManageDeliveryForms
                : activeSection === "my-clothing" ? true : false;
  const sectionTitles = {
    users: "Gestión de usuarios",
    permissions: "Gestión de permisos",
    inventory: canManageStock ? "Gestión de stock" : "Consulta de stock",
    assignments: "Asignación de prendas",
    "my-clothing": "Mis prendas",
    history: "Historial de gestión",
    providers: "Gestión de proveedores",
    "delivery-forms": "Planillas de entrega",
  };

  return (
    <div className="app-layout">
      {mobileMenu && <button className="sidebar-backdrop" type="button" aria-label="Cerrar menú" onClick={() => setMobileMenu(false)} />}
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand"><div className="brand-mark brand-mark-small" aria-hidden="true">B</div><div><strong>Bomberos</strong><small>Administración</small></div></div>
        <nav id="primary-navigation" className="side-nav" aria-label="Navegación principal">
          <button className={`nav-item ${activeSection === "my-clothing" ? "active" : ""}`} type="button" onClick={() => navigateToSection("my-clothing")}><span aria-hidden="true">M</span>Mis prendas</button>
          {canManageUsers && <button className={`nav-item ${activeSection === "users" ? "active" : ""}`} type="button" onClick={() => navigateToSection("users")}><span aria-hidden="true">P</span>Gestión de usuarios</button>}
          {canManagePermissions && <button className={`nav-item ${activeSection === "permissions" ? "active" : ""}`} type="button" onClick={() => navigateToSection("permissions")}><span aria-hidden="true">C</span>Gestión de permisos</button>}
          {canViewHistory && <button className={`nav-item ${activeSection === "history" ? "active" : ""}`} type="button" onClick={() => navigateToSection("history")}><span aria-hidden="true">H</span>Historial</button>}
          {canAccessStock && <button className={`nav-item ${activeSection === "inventory" ? "active" : ""}`} type="button" onClick={() => navigateToSection("inventory")}><span aria-hidden="true">R</span>{canManageStock ? "Gestión de stock" : "Consulta de stock"}</button>}
          {canManageAssignments && <button className={`nav-item ${activeSection === "assignments" ? "active" : ""}`} type="button" onClick={() => navigateToSection("assignments")}><span aria-hidden="true">A</span>Asignación de prendas</button>}
          {canManageProviders && <button className={`nav-item ${activeSection === "providers" ? "active" : ""}`} type="button" onClick={() => navigateToSection("providers")}><span aria-hidden="true">V</span>Proveedores</button>}
          {canManageDeliveryForms && <button className={`nav-item ${activeSection === "delivery-forms" ? "active" : ""}`} type="button" onClick={() => navigateToSection("delivery-forms")}><span aria-hidden="true">E</span>Planillas de entrega</button>}
        </nav>
        <div className="sidebar-user"><div className="permission-avatar">{session.nombres.charAt(0)}{session.apellidos.charAt(0)}</div><div><strong>{session.nombres} {session.apellidos}</strong><small>{session.legajo}</small></div><button type="button" onClick={logout} title="Cerrar sesión">Salir</button></div>
      </aside>
      <AlertToasts
        session={session}
        canAccessStock={canAccessStock}
        canReviewRequests={canReviewRequests}
      />
      <main className="workspace">
        <header className="workspace-header">
          <button className="mobile-menu" type="button" onClick={() => setMobileMenu((current) => !current)} aria-label={mobileMenu ? "Cerrar menú" : "Abrir menú"} aria-expanded={mobileMenu} aria-controls="primary-navigation">☰</button>
          <div><p className="eyebrow">Administración</p><h1>{sectionTitles[activeSection]}</h1></div>
        </header>
        {logoutError && <div className="feedback feedback-error" role="alert">{logoutError}</div>}
        {hasActiveSectionAccess
          ? activeSection === "users"
            ? <UsersSection />
            : activeSection === "permissions" ? <PermissionsSection />
              : activeSection === "inventory" ? <InventorySection canManageStock={canManageStock} />
                : activeSection === "assignments" ? <ClothingAssignmentsSection />
                  : activeSection === "my-clothing" ? <MyClothingSection canReviewRequests={canReviewRequests} />
                    : activeSection === "providers" ? <ProvidersSection />
                      : activeSection === "delivery-forms" ? <DeliveryFormsSection /> : <UserHistorySection />
          : <section className="panel permission-editor"><h2>Sin permisos asignados</h2><p className="muted-state">Contacte a un administrador para solicitar acceso.</p></section>}
      </main>
    </div>
  );
}
