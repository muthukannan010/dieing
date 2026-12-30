import { useCallback, useEffect, useState } from 'react';
import { api, patch, post, put, remove } from '../api';
import { DataTable, Field, Modal, PageHeader, Panel, StatusBadge } from '../components/Common';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const blankRecipe = { name: '', color_name: '', dye_percentage: '', water_ratio: 10, temperature: 95, duration: 60, formula_details: '' };

export function RecipesPage() {
  const [recipes, setRecipes] = useState([]);
  const [form, setForm] = useState(blankRecipe);
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const load = useCallback(() => api('/api/recipes').then((response) => setRecipes(response.data)), []);
  useEffect(() => { load().catch((error) => toast(error.message, 'danger')); }, [load, toast]);
  async function save(event) {
    event.preventDefault();
    try {
      const response = editing ? await put(`/api/recipes/${editing}`, form) : await post('/api/recipes', form);
      toast(response.message, 'success');
      setOpen(false);
      await load();
    } catch (error) { toast(error.message, 'danger'); }
  }
  async function clone(id) {
    try { const response = await post(`/api/recipes/${id}/clone`, {}); toast(response.message, 'success'); await load(); }
    catch (error) { toast(error.message, 'danger'); }
  }
  async function removeRecipe(id) {
    if (!window.confirm('Delete this recipe?')) return;
    try { const response = await remove(`/api/recipes/${id}`); toast(response.message, 'success'); await load(); }
    catch (error) { toast(error.message, 'danger'); }
  }
  const columns = [
    { key: 'name', label: 'Recipe Name', render: (row) => <strong>{row.name}</strong> },
    { key: 'color_name', label: 'Color Target' },
    { key: 'dye_percentage', label: 'Dye Ratio (%)' },
    { key: 'water_ratio', label: 'Liquor Ratio', render: (row) => `1:${row.water_ratio}` },
    { key: 'temperature', label: 'Temperature' },
    { key: 'duration', label: 'Duration (Min)' },
    { key: 'version', label: 'Version', render: (row) => `V${row.version || 1}` },
    { key: 'actions', label: 'Actions', render: (row) => <div className="button-row"><button className="action-btn" title="Edit" onClick={() => { setEditing(row.id); setForm({ ...blankRecipe, ...row }); setOpen(true); }}>✎</button><button className="action-btn" title="Clone" onClick={() => clone(row.id)}>⧉</button><button className="action-btn danger-text" title="Delete" onClick={() => removeRecipe(row.id)}>⌫</button></div> },
  ];
  return <>
    <PageHeader title="Dye Recipe Management" description="Maintain laboratory formulations, dye ratios, and draft duplicates."><button className="btn btn-primary" onClick={() => { setEditing(null); setForm(blankRecipe); setOpen(true); }}>+ New Recipe</button></PageHeader>
    <Panel><DataTable columns={columns} rows={recipes} emptyText="No recipes found." /></Panel>
    {open && <Modal title={editing ? 'Edit Recipe Formulation' : 'Add Dye Formulation'} onClose={() => setOpen(false)}><form onSubmit={save}>
      <Field label="Recipe Name Code" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
      <Field label="Color Shade Name" required value={form.color_name} onChange={(event) => setForm({ ...form, color_name: event.target.value })} />
      <div className="form-row"><Field label="Dye Ratio (%)" type="number" min="0.01" step="0.01" required value={form.dye_percentage} onChange={(event) => setForm({ ...form, dye_percentage: event.target.value })} /><Field label="Liquor Ratio (1:X)" type="number" min="1" required value={form.water_ratio} onChange={(event) => setForm({ ...form, water_ratio: event.target.value })} /></div>
      <div className="form-row"><Field label="Dyeing Temp (°C)" type="number" min="30" max="140" required value={form.temperature} onChange={(event) => setForm({ ...form, temperature: event.target.value })} /><Field label="Duration (Minutes)" type="number" min="5" required value={form.duration} onChange={(event) => setForm({ ...form, duration: event.target.value })} /></div>
      <Field as="textarea" label="Chemical Formula & Ratios Details" value={form.formula_details} onChange={(event) => setForm({ ...form, formula_details: event.target.value })} />
      <button className="btn btn-primary full-width">Save Recipe</button>
    </form></Modal>}
  </>;
}

const blankItem = { item_name: '', item_type: 'Chemical', quantity: '', unit: 'KG', threshold: '', supplier_id: '' };
const blankSupplier = { name: '', contact_person: '', phone: '', email: '' };

export function InventoryPage() {
  const [data, setData] = useState({ items: [], suppliers: [] });
  const [form, setForm] = useState(blankItem);
  const [supplierForm, setSupplierForm] = useState(blankSupplier);
  const [modal, setModal] = useState('');
  const toast = useToast();
  const load = useCallback(() => api('/api/inventory').then((response) => setData(response.data)), []);
  useEffect(() => { load().catch((error) => toast(error.message, 'danger')); }, [load, toast]);
  async function addItem(event) {
    event.preventDefault();
    try { const response = await post('/api/inventory', form); toast(response.message, 'success'); setModal(''); setForm(blankItem); await load(); }
    catch (error) { toast(error.message, 'danger'); }
  }
  async function addSupplier(event) {
    event.preventDefault();
    try { const response = await post('/api/suppliers', supplierForm); toast(response.message, 'success'); setModal(''); setSupplierForm(blankSupplier); await load(); }
    catch (error) { toast(error.message, 'danger'); }
  }
  async function adjust(item, adjustment_type) {
    const raw = window.prompt(`Enter ${adjustment_type} quantity for ${item.item_name}:`);
    if (raw === null) return;
    try { const response = await patch(`/api/inventory/${item.id}/adjust`, { adjustment_type, quantity: raw }); toast(response.message, 'success'); await load(); }
    catch (error) { toast(error.message, 'danger'); }
  }
  async function deleteItem(item) {
    if (!window.confirm(`Remove ${item.item_name} from inventory?`)) return;
    try { const response = await remove(`/api/inventory/${item.id}`); toast(response.message, 'success'); await load(); }
    catch (error) { toast(error.message, 'danger'); }
  }
  const columns = [
    { key: 'item_name', label: 'Item Name' },
    { key: 'item_type', label: 'Category' },
    { key: 'quantity', label: 'Current Balance', render: (row) => <strong className={row.quantity <= row.threshold ? 'danger-text' : ''}>{row.quantity} {row.unit}</strong> },
    { key: 'threshold', label: 'Min Threshold', render: (row) => `${row.threshold} ${row.unit}` },
    { key: 'supplier_name', label: 'Supplier' },
    { key: 'adjust', label: 'Stock Adjustment', render: (row) => <div className="button-row"><button className="btn btn-secondary compact" onClick={() => adjust(row, 'inward')}>+ Inward</button><button className="btn btn-secondary compact warning-button" onClick={() => adjust(row, 'outward')}>− Outward</button></div> },
    { key: 'actions', label: 'Actions', render: (row) => <button className="action-btn danger-text" onClick={() => deleteItem(row)} aria-label="Delete item">⌫</button> },
  ];
  return <>
    <PageHeader title="Warehouse Stock & Suppliers" description="Manage inventory, log purchases, and monitor low balances."><div className="button-row"><button className="btn btn-secondary" onClick={() => setModal('supplier')}>Register Supplier</button><button className="btn btn-primary" onClick={() => setModal('item')}>+ Add Stock Item</button></div></PageHeader>
    <Panel title="Inventory Balance Sheets"><DataTable columns={columns} rows={data.items} /></Panel>
    {modal === 'item' && <Modal title="Add Stock Item" onClose={() => setModal('')}><form onSubmit={addItem}><Field label="Item Name" required value={form.item_name} onChange={(event) => setForm({ ...form, item_name: event.target.value })} /><Field as="select" label="Category" value={form.item_type} onChange={(event) => setForm({ ...form, item_type: event.target.value })}>{['Chemical', 'Dye', 'Fabric', 'Spare Parts'].map((type) => <option key={type}>{type}</option>)}</Field><div className="form-row"><Field label="Initial Qty" type="number" min="0" required value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} /><Field label="Unit" required value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} /></div><div className="form-row"><Field label="Alert Threshold" type="number" min="0" required value={form.threshold} onChange={(event) => setForm({ ...form, threshold: event.target.value })} /><Field as="select" label="Supplier" value={form.supplier_id} onChange={(event) => setForm({ ...form, supplier_id: event.target.value })}><option value="">Choose Supplier</option>{data.suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</Field></div><button className="btn btn-primary full-width">Save Stock Item</button></form></Modal>}
    {modal === 'supplier' && <Modal title="Register Supplier" onClose={() => setModal('')}><form onSubmit={addSupplier}><Field label="Supplier Name" required value={supplierForm.name} onChange={(event) => setSupplierForm({ ...supplierForm, name: event.target.value })} /><Field label="Contact Person" value={supplierForm.contact_person} onChange={(event) => setSupplierForm({ ...supplierForm, contact_person: event.target.value })} /><div className="form-row"><Field label="Contact Phone" value={supplierForm.phone} onChange={(event) => setSupplierForm({ ...supplierForm, phone: event.target.value })} /><Field label="Contact Email" type="email" value={supplierForm.email} onChange={(event) => setSupplierForm({ ...supplierForm, email: event.target.value })} /></div><button className="btn btn-primary full-width">Register Supplier</button></form></Modal>}
  </>;
}

const blankMachine = { name: '', machine_code: '', capacity: '', status: 'Available', maintenance_schedule: '' };
const MACHINE_STATUSES = ['Available', 'Running', 'Maintenance', 'Offline'];

export function MachinesPage() {
  const [machines, setMachines] = useState([]);
  const [form, setForm] = useState(blankMachine);
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const load = useCallback(() => api('/api/machines').then((response) => setMachines(response.data)), []);
  useEffect(() => { load().catch((error) => toast(error.message, 'danger')); }, [load, toast]);
  async function changeStatus(id, status) {
    try { const response = await patch(`/api/machines/${id}/status`, { status }); toast(response.message, 'success'); await load(); }
    catch (error) { toast(error.message, 'danger'); }
  }
  async function create(event) {
    event.preventDefault();
    try { const response = await post('/api/machines', form); toast(response.message, 'success'); setOpen(false); setForm(blankMachine); await load(); }
    catch (error) { toast(error.message, 'danger'); }
  }
  async function deleteMachine(machine) {
    if (!window.confirm(`Remove ${machine.machine_code}?`)) return;
    try { const response = await remove(`/api/machines/${machine.id}`); toast(response.message, 'success'); await load(); }
    catch (error) { toast(error.message, 'danger'); }
  }
  const { user } = useAuth();
  return <>
    <PageHeader title="Vessel Management Dashboard" description="Monitor dyeing chambers, machine status, and maintenance targets.">{['Super Admin', 'Factory Manager'].includes(user?.role) && <button className="btn btn-primary" onClick={() => setOpen(true)}>+ Register Machine</button>}</PageHeader>
    <div className="machine-visual-grid">{machines.map((machine) => <Panel key={machine.id} className={`machine-card ${String(machine.status).toLowerCase()}`}><h3>{machine.machine_code}</h3><p>{machine.name}</p><div className="result-item"><span>Capacity Limit</span><strong>{machine.capacity} KG</strong></div><div className="result-item"><span>Current State</span><StatusBadge status={machine.status} /></div><div className="machine-actions"><select className="form-field" value={machine.status} onChange={(event) => changeStatus(machine.id, event.target.value)}>{MACHINE_STATUSES.map((status) => <option key={status}>{status}</option>)}</select>{['Super Admin', 'Factory Manager'].includes(user?.role) && <button className="action-btn danger-text" onClick={() => deleteMachine(machine)}>⌫</button>}</div></Panel>)}</div>
    {open && <Modal title="Register Dyeing Vessel" onClose={() => setOpen(false)}><form onSubmit={create}><Field label="Machine Name Description" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /><Field label="Machine Code ID" required value={form.machine_code} onChange={(event) => setForm({ ...form, machine_code: event.target.value })} /><div className="form-row"><Field label="Capacity (KG)" type="number" min="1" required value={form.capacity} onChange={(event) => setForm({ ...form, capacity: event.target.value })} /><Field as="select" label="Status" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>{MACHINE_STATUSES.map((status) => <option key={status}>{status}</option>)}</Field></div><Field label="Next Maintenance Deadline" type="date" value={form.maintenance_schedule} onChange={(event) => setForm({ ...form, maintenance_schedule: event.target.value })} /><button className="btn btn-primary full-width">Register Machine</button></form></Modal>}
  </>;
}

