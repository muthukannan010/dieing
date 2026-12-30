import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, post } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function LandingPage() {
  const { user } = useAuth();
  return (
    <>
      <nav className="sticky-nav">
        <Link to="/" className="logo-brand"><img src="/images/logo.svg" alt="TexColor ERP" /></Link>
        <div className="nav-links"><a href="#about">Overview</a><a href="#services">Core Modules</a><a href="#workflow">Workflow</a><a href="#contact">Contact</a></div>
        <div className="action-buttons">{user ? <Link className="btn btn-primary" to="/dashboard">Enter ERP Dashboard</Link> : <><Link className="btn btn-secondary" to="/login">Log In</Link><Link className="btn btn-primary" to="/register">Join Platform</Link></>}</div>
      </nav>
      <section className="hero-sec">
        <div className="hero-content"><h1 className="hero-title">Intelligent Dyeing.<br /><span>Smarter Production.</span></h1><p className="hero-desc">The modern ERP built for textile dyeing plants. Manage orders, recipes, vessels, inventory, and production from one workspace.</p><div className="action-buttons"><Link className="btn btn-primary" to={user ? '/dashboard' : '/login'}>Access ERP Console</Link><a className="btn btn-secondary" href="#services">Explore Modules</a></div></div>
        <div className="hero-illustration"><div className="illustrator-card"><img src="/images/logo-icon.svg" alt="" /></div></div>
      </section>
      <section className="counters-grid">{[['1,254+', 'Orders Processed / Mo'], ['89', 'Active Floor Batches'], ['₹2.8M', 'Monthly Revenue Managed'], ['99.4%', 'Shade Matching Accuracy']].map(([value, label]) => <div className="counter-card" key={label}><div className="counter-num">{value}</div><strong>{label}</strong></div>)}</section>
      <section id="about" className="landing-section"><h2>Precision Textile Engineering</h2><p>Bridge laboratory recipe formulation and factory-floor production with color matching, chemical calculators, inventory, and analytics.</p></section>
      <section id="services" className="landing-section landing-modules"><h2>Integrated ERP Modules</h2><div className="module-grid">{['Automated Fabric Calculator', 'Color Matching Engine', 'Interactive Factory Map', 'Production Scheduling', 'Warehouse Inventory', 'Operations Reporting'].map((title) => <article className="glass-card" key={title}><h3>{title}</h3><p>Coordinate textile operations with live records, consistent workflows, and production-focused tools.</p></article>)}</div></section>
      <section id="workflow" className="landing-section"><h2>Fabric-to-Finish Workflow</h2><div className="workflow-timeline">{['Order Booking', 'Recipe Formulation', 'Vessel Allocation', 'Quality Control'].map((step, index) => <div className="workflow-step" key={step}><div className="step-icon">{index + 1}</div><h3>{step}</h3></div>)}</div></section>
      <section id="contact" className="landing-section"><h2>Request Platform Demo</h2><p>Contact your administrator to arrange a platform demonstration.</p><Link to="/register" className="btn btn-primary">Create an account</Link></section>
      <footer className="landing-footer">© 2026 TexColor ERP Systems Inc.</footer>
    </>
  );
}

function AuthShell({ title, subtitle, children, footer }) {
  return <div className="auth-wrapper"><Link to="/" className="btn btn-secondary back-home-btn">← Home</Link><section className="auth-box glass-card"><div className="auth-brand"><img src="/images/logo.svg" alt="TexColor ERP" /><p>{subtitle}</p></div><h2>{title}</h2>{children}{footer}</section></div>;
}

export function LoginPage() {
  const [form, setForm] = useState({ username: '', password: '' });
  const [busy, setBusy] = useState(false);
  const { refreshUser } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await post('/api/auth/login', form);
      await refreshUser();
      toast(result.message, 'success');
      navigate(result.role === 'Customer' ? '/customer-portal' : '/dashboard');
    } catch (error) {
      toast(error.message, 'danger');
    } finally {
      setBusy(false);
    }
  }
  return <AuthShell title="Login to ERP Node" subtitle="Smart Textile Dyeing & Production" footer={<p className="auth-footer">New operator profile? <Link to="/register">Sign Up</Link></p>}>
    <form onSubmit={submit}><label className="form-group">Username<input className="form-field" required autoComplete="username" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} /></label><label className="form-group">Password<input className="form-field" type="password" required autoComplete="current-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label><div className="auth-links"><label><input type="checkbox" /> Keep me logged in</label><Link to="/forgot-password">Recovery Key?</Link></div><button className="btn btn-primary full-width" disabled={busy}>{busy ? 'Signing in…' : 'Login to ERP Node'}</button></form>
  </AuthShell>;
}

export function RegisterPage() {
  const [form, setForm] = useState({ username: '', email: '', password: '' });
  const toast = useToast();
  const navigate = useNavigate();
  async function submit(event) {
    event.preventDefault();
    try {
      const result = await post('/api/auth/register', form);
      toast(result.message, 'success');
      navigate('/login');
    } catch (error) {
      toast(error.message, 'danger');
    }
  }
  return <AuthShell title="Register Profile" subtitle="Set up your enterprise profile role" footer={<p className="auth-footer">Already have a profile? <Link to="/login">Log In</Link></p>}>
    <form onSubmit={submit}><label className="form-group">Username<input className="form-field" required value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} /></label><label className="form-group">Corporate Email<input className="form-field" type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label><label className="form-group">Password<input className="form-field" type="password" required minLength={8} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label><p className="form-feedback">New registrations are created as customer accounts. Staff roles are assigned by an administrator.</p><button className="btn btn-primary full-width">Register Account</button></form>
  </AuthShell>;
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const toast = useToast();
  async function submit(event) {
    event.preventDefault();
    try {
      const result = await post('/api/auth/forgot-password', { email });
      setMessage(result.message);
      toast(result.message, 'success');
    } catch (error) {
      toast(error.message, 'danger');
    }
  }
  return <AuthShell title="Reset Password" subtitle="Request a security recovery code" footer={<p className="auth-footer"><Link to="/login">Back to Login</Link></p>}><form onSubmit={submit}><label className="form-group">Corporate Email<input className="form-field" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label><button className="btn btn-primary full-width">Send Recovery Key</button>{message && <p className="form-feedback">{message}</p>}</form></AuthShell>;
}

export function GuestRedirect() {
  const { user } = useAuth();
  const navigate = useNavigate();
  if (user) navigate(user.role === 'Customer' ? '/customer-portal' : '/dashboard', { replace: true });
  return null;
}

export async function refreshSession() {
  return api('/api/auth/me');
}
