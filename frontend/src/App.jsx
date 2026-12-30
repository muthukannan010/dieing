import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import Layout from './components/Layout';
import DashboardPage from './pages/DashboardPage';
import { ChemicalCalculatorPage, WeightCalculatorPage } from './pages/CalculatorPages';
import { InventoryPage, MachinesPage, RecipesPage } from './pages/CatalogPages';
import ColorsPage from './pages/ColorsPage';
import { CustomerPortalPage, FactoryMapPage, OrdersPage, ProductionPage } from './pages/ProductionPages';
import ReportsPage from './pages/ReportsPage';
import { ForgotPasswordPage, LandingPage, LoginPage, RegisterPage } from './pages/PublicPages';

function Protected({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="loading-state">Loading your workspace…</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={user.role === 'Customer' ? '/customer-portal' : '/dashboard'} replace />;
  return children || <Layout />;
}

function DashboardRedirect() {
  const { user } = useAuth();
  return <Navigate to={user?.role === 'Customer' ? '/customer-portal' : '/dashboard/home'} replace />;
}

function AppRoutes() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={user ? <DashboardRedirect /> : <LoginPage />} />
      <Route path="/register" element={user ? <DashboardRedirect /> : <RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/dashboard" element={<Protected><DashboardRedirect /></Protected>} />
      <Route element={<Protected><Layout /></Protected>}>
        <Route path="/dashboard/home" element={<DashboardPage />} />
        <Route path="/dashboard/admin" element={<RolePage roles={['Super Admin']}><DashboardPage /></RolePage>} />
        <Route path="/dashboard/factory" element={<RolePage roles={['Factory Manager', 'Super Admin']}><DashboardPage /></RolePage>} />
        <Route path="/dashboard/production" element={<RolePage roles={['Production Supervisor', 'Super Admin']}><DashboardPage /></RolePage>} />
        <Route path="/dashboard/inventory" element={<RolePage roles={['Inventory Manager', 'Super Admin']}><DashboardPage /></RolePage>} />
        <Route path="/dashboard/operator" element={<RolePage roles={['Machine Operator', 'Super Admin']}><DashboardPage /></RolePage>} />
        <Route path="/orders" element={<RolePage roles={['Super Admin', 'Factory Manager', 'Customer']}><OrdersPage /></RolePage>} />
        <Route path="/production" element={<RolePage roles={['Super Admin', 'Factory Manager', 'Production Supervisor', 'Machine Operator']}><ProductionPage /></RolePage>} />
        <Route path="/machines" element={<RolePage roles={['Super Admin', 'Factory Manager', 'Production Supervisor', 'Machine Operator']}><MachinesPage /></RolePage>} />
        <Route path="/factory-map" element={<RolePage roles={['Super Admin', 'Factory Manager', 'Production Supervisor', 'Machine Operator']}><FactoryMapPage /></RolePage>} />
        <Route path="/calc-weight" element={<RolePage roles={['Super Admin', 'Factory Manager', 'Production Supervisor', 'Inventory Manager']}><WeightCalculatorPage /></RolePage>} />
        <Route path="/calc-chemical" element={<RolePage roles={['Super Admin', 'Factory Manager', 'Production Supervisor', 'Inventory Manager']}><ChemicalCalculatorPage /></RolePage>} />
        <Route path="/colors" element={<RolePage roles={['Super Admin', 'Factory Manager', 'Production Supervisor']}><ColorsPage /></RolePage>} />
        <Route path="/recipes" element={<RolePage roles={['Super Admin', 'Factory Manager', 'Production Supervisor']}><RecipesPage /></RolePage>} />
        <Route path="/inventory" element={<RolePage roles={['Super Admin', 'Factory Manager', 'Inventory Manager']}><InventoryPage /></RolePage>} />
        <Route path="/reports" element={<RolePage roles={['Super Admin', 'Factory Manager', 'Production Supervisor', 'Inventory Manager']}><ReportsPage /></RolePage>} />
        <Route path="/customer-portal" element={<RolePage roles={['Customer', 'Super Admin']}><CustomerPortalPage /></RolePage>} />
      </Route>
      <Route path="*" element={<Navigate to={user ? '/dashboard' : '/'} replace />} />
    </Routes>
  );
}

function RolePage({ roles, children }) {
  return <Protected roles={roles}>{children}</Protected>;
}

export default function App() {
  return <ToastProvider><AuthProvider><AppRoutes /></AuthProvider></ToastProvider>;
}
