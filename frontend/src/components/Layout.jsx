import { useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const links = [
  { path: '/dashboard', label: 'ERP Dashboard', icon: 'fa-chart-line', roles: ['Super Admin', 'Factory Manager', 'Production Supervisor', 'Inventory Manager', 'Machine Operator'] },
  { path: '/customer-portal', label: 'Customer Desk', icon: 'fa-user', roles: ['Customer'] },
  { path: '/orders', label: 'Orders Ledger', icon: 'fa-receipt', roles: ['Super Admin', 'Factory Manager', 'Customer'] },
  { path: '/production', label: 'Floor Scheduler', icon: 'fa-helmet-safety', roles: ['Super Admin', 'Factory Manager', 'Production Supervisor', 'Machine Operator'] },
  { path: '/machines', label: 'Machine Monitor', icon: 'fa-server', roles: ['Super Admin', 'Factory Manager', 'Production Supervisor', 'Machine Operator'] },
  { path: '/factory-map', label: 'Factory Floor Map', icon: 'fa-map-location-dot', roles: ['Super Admin', 'Factory Manager', 'Production Supervisor', 'Machine Operator'] },
  { path: '/calc-weight', label: 'Weight Calculator', icon: 'fa-calculator', roles: ['Super Admin', 'Factory Manager', 'Production Supervisor', 'Inventory Manager'] },
  { path: '/calc-chemical', label: 'Chemical Doser', icon: 'fa-flask-vial', roles: ['Super Admin', 'Factory Manager', 'Production Supervisor', 'Inventory Manager'] },
  { path: '/colors', label: 'Color Matching', icon: 'fa-palette', roles: ['Super Admin', 'Factory Manager', 'Production Supervisor'] },
  { path: '/recipes', label: 'Dye Recipes', icon: 'fa-book-open', roles: ['Super Admin', 'Factory Manager', 'Production Supervisor'] },
  { path: '/inventory', label: 'Warehouse Stock', icon: 'fa-warehouse', roles: ['Super Admin', 'Factory Manager', 'Inventory Manager'] },
  { path: '/reports', label: 'Analytics Reports', icon: 'fa-file-export', roles: ['Super Admin', 'Factory Manager', 'Production Supervisor', 'Inventory Manager'] },
];

export default function Layout() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [dark, setDark] = useState(localStorage.getItem('darkMode') === 'true');
  const visibleLinks = links.filter((link) => link.roles.includes(user?.role));
  const commands = useMemo(() => visibleLinks.filter((link) => link.label.toLowerCase().includes(query.toLowerCase())), [query, visibleLinks]);

  useEffect(() => {
    document.body.classList.toggle('dark-mode', dark);
    localStorage.setItem('darkMode', dark);
  }, [dark]);

  useEffect(() => {
    function onKeyDown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(true);
      }
      if (event.key === 'Escape') {
        setPaletteOpen(false);
        setNotificationsOpen(false);
        setMenuOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  async function openNotifications() {
    setNotificationsOpen(true);
    try {
      const response = await api('/api/dashboard/stats');
      setNotifications(response.data.notifications || []);
    } catch (error) {
      toast(error.message, 'danger');
    }
  }

  async function logout() {
    try {
      await api('/api/auth/logout');
      setUser(null);
      navigate('/login');
    } catch (error) {
      toast(error.message, 'danger');
    }
  }

  return (
    <div className="erp-container">
      {menuOpen && <button className="sidebar-scrim" type="button" onClick={() => setMenuOpen(false)} aria-label="Close menu" />}
      <aside className={`floating-sidebar ${menuOpen ? 'sidebar-mobile-open' : ''}`} aria-label="Main navigation">
        <div className="sidebar-logo">
          <Link to="/dashboard" className="logo-brand"><i className="fa-solid fa-industry" /> <span>TEXCOLOR ERP</span></Link>
          <button className="mobile-sidebar-close" onClick={() => setMenuOpen(false)} aria-label="Close menu"><i className="fa-solid fa-xmark" /></button>
        </div>
        <nav className="sidebar-nav-list">
          {visibleLinks.map((link) => (
            <Link key={link.path} className={`sidebar-nav-link ${location.pathname === link.path ? 'active' : ''}`} to={link.path} onClick={() => setMenuOpen(false)}>
              <i className={`fa-solid ${link.icon}`} /><span>{link.label}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-profile">
          <div className="profile-user">
            <span className="avatar">{user?.username?.[0]?.toUpperCase()}</span>
            <span><strong>{user?.username}</strong><small>{user?.role}</small></span>
          </div>
          <div className="profile-actions">
            <button className="btn btn-secondary" onClick={() => setDark((value) => !value)} title="Toggle theme"><i className="fa-regular fa-moon" /></button>
            <button className="btn btn-secondary logout-button" onClick={logout}><i className="fa-solid fa-right-from-bracket" /> Exit</button>
          </div>
        </div>
      </aside>
      <main className="erp-main">
        <div className="app-mobile-header">
          <button className="mobile-menu-toggle" onClick={() => setMenuOpen(true)} aria-label="Open menu" aria-expanded={menuOpen}><i className="fa-solid fa-bars" /></button>
          <span className="logo-brand">TEXCOLOR ERP</span>
        </div>
        <div className="global-actions">
          <button className="btn btn-secondary notification-button" onClick={openNotifications} aria-label="Notifications"><i className="fa-regular fa-bell" /></button>
          <button className="btn btn-primary" onClick={() => setPaletteOpen(true)}><i className="fa-solid fa-terminal" /> Command Palette <span className="shortcut-hint">Ctrl+K</span></button>
        </div>
        <Outlet />
      </main>
      {notificationsOpen && (
        <div className="notif-drawer open">
          <div className="drawer-heading"><h3>Notifications</h3><button onClick={() => setNotificationsOpen(false)} aria-label="Close notifications">&times;</button></div>
          {notifications.length ? notifications.map((item) => <p className="notification-item" key={item.id}>{item.message}</p>) : <p>No new notifications.</p>}
        </div>
      )}
      {paletteOpen && (
        <div className="palette-overlay palette-open" onMouseDown={(event) => event.target === event.currentTarget && setPaletteOpen(false)}>
          <div className="palette-card">
            <input autoFocus className="palette-input" placeholder="Search pages..." value={query} onChange={(event) => setQuery(event.target.value)} />
            <ul className="palette-results">
              {commands.map((link) => <li key={link.path}><button onClick={() => { navigate(link.path); setPaletteOpen(false); setQuery(''); }}><i className={`fa-solid ${link.icon}`} /> {link.label}</button></li>)}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
