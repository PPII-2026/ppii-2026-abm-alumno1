import { useState } from 'react'
import Dashboard from './pages/Dashboard'
import Ingresos from './pages/Ingresos'
import Stock from './pages/Stock'
import Asignaciones from './pages/Asignaciones'
import Catalogos from './pages/Catalogos'

const TABS = [
  { id: 'dashboard', label: 'Panel' },
  { id: 'catalogos', label: 'Catálogos' },
  { id: 'ingresos', label: 'Ingresos' },
  { id: 'stock', label: 'Stock' },
  { id: 'asignaciones', label: 'Asignaciones' },
]

export default function App() {
  const [tab, setTab] = useState('dashboard')
  const [refreshKey, setRefreshKey] = useState(0)
  const refresh = () => setRefreshKey((k) => k + 1)

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">C</div>
          <div>
            <h1>CuartelApp</h1>
            <p>Gestión de ropa, ingresos, stock y asignaciones</p>
          </div>
        </div>
        <div className="topbar-actions">
          <span className="kbd-hint">API: {import.meta.env.VITE_API_URL || 'http://localhost:5000'}</span>
          <button className="btn" onClick={refresh}>Actualizar</button>
        </div>
      </header>

      <nav className="nav">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      <main key={`${tab}-${refreshKey}`}>
        {tab === 'dashboard' && <Dashboard onNavigate={setTab} />}
        {tab === 'ingresos' && <Ingresos />}
        {tab === 'stock' && <Stock />}
        {tab === 'asignaciones' && <Asignaciones />}
        {tab === 'catalogos' && <Catalogos />}
      </main>
    </div>
  )
}
