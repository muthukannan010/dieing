import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { api, patch, post, put, remove } from '../api';
import { DataTable, Field, Modal, PageHeader, Panel, StatusBadge } from '../components/Common';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const ORDER_STATUSES = ['Pending', 'Scheduled', 'Dyeing', 'Washing', 'Drying', 'Quality Check', 'Completed', 'Delivered'];
const ORDER_BLANK = { customer_id: '', fabric_type_id: '', color_name: '', quantity_kg: '', gsm: '', width_inches: '', length_meters: '', dye_type: 'Reactive Dye', status: 'Pending', delivery_date: '' };

export function OrdersPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState({ orders: [], customers: [], fabricTypes: [] });
  const [form, setForm] = useState(ORDER_BLANK);
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const canManage = ['Super Admin', 'Factory Manager'].includes(user?.role);
  const load = useCallback(() => api(`/api/orders?search=${encodeURIComponent(search)}&status=${encodeURIComponent(status)}`).then((response) => setData(response.data)), [search, status]);
  useEffect(() => { load().catch((error) => toast(error.message, 'danger')); }, [load, toast]);
  async function save(event) {
    event.preventDefault();
    try {
      const result = editing ? await put(`/api/orders/${editing}`, form) : await post('/api/orders', form);
      toast(result.message, 'success');
      setOpen(false);
      setEditing(null);
      await load();
    } catch (error) { toast(error.message, 'danger'); }
  }
  function edit(order) {
    setEditing(order.id);
    setForm({ ...ORDER_BLANK, ...order, customer_id: order.customer_id || '', fabric_type_id: order.fabric_type_id || '' });
    setOpen(true);
  }
  async function deleteOrder(order) {
    if (!window.confirm(`Delete order ${order.order_no}?`)) return;
    try { const result = await remove(`/api/orders/${order.id}`); toast(result.message, 'success'); await load(); }
    catch (error) { toast(error.message, 'danger'); }
  }
  const columns = [
    { key: 'order_no', label: 'Order No', render: (row) => <strong>{row.order_no}</strong> },
    { key: 'customer_name', label: 'Customer' },
    { key: 'fabric_type_name', label: 'Fabric Type' },
    { key: 'color_name', label: 'Color Shade' },
    { key: 'quantity_kg', label: 'Weight (KG)', render: (row) => `${Number(row.quantity_kg || 0).toLocaleString()} KG` },
    { key: 'metrics', label: 'Metrics', render: (row) => `GSM ${row.gsm} · W ${row.width_inches}m` },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
    { key: 'delivery_date', label: 'Due Date' },
    { key: 'tag', label: 'Labels', render: (row) => <button className="btn btn-secondary compact" onClick={() => setQr(row.order_no)}>QR Tag</button> },
    { key: 'actions', label: 'Actions', render: (row) => canManage ? <div className="button-row"><button className="action-btn" onClick={() => edit(row)} title="Edit">✎</button><button className="action-btn danger-text" onClick={() => deleteOrder(row)} title="Delete">⌫</button></div> : '—' },
  ];
  return <>
    <PageHeader title="Orders Ledger Control" description="Review dyeing contracts, inspect fabric details, and track status.">{canManage && <button className="btn btn-primary" onClick={() => { setForm(ORDER_BLANK); setEditing(null); setOpen(true); }}>+ Create Order</button>}</PageHeader>
    <Panel>
      <div className="table-controls search-filter-box"><input className="form-field" placeholder="Search orders…" value={search} onChange={(event) => setSearch(event.target.value)} /><select className="form-field" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All Statuses</option>{ORDER_STATUSES.map((value) => <option key={value}>{value}</option>)}</select></div>
      <DataTable columns={columns} rows={data.orders} emptyText="No orders found." />
    </Panel>
    {open && <Modal title={editing ? 'Edit Order Details' : 'Place Dyeing Order'} onClose={() => setOpen(false)} wide><form onSubmit={save}>
      <Field as="select" label="Select Customer" required value={form.customer_id} onChange={(event) => setForm({ ...form, customer_id: event.target.value })}><option value="">Choose Customer</option>{data.customers.map((customer) => <option value={customer.id} key={customer.id}>{customer.name}</option>)}</Field>
      <Field as="select" label="Fabric Type" required value={form.fabric_type_id} onChange={(event) => setForm({ ...form, fabric_type_id: event.target.value })}><option value="">Choose Fabric</option>{data.fabricTypes.map((fabric) => <option value={fabric.id} key={fabric.id}>{fabric.name}</option>)}</Field>
      <Field label="Target Color" required value={form.color_name} onChange={(event) => setForm({ ...form, color_name: event.target.value })} />
      <div className="form-row"><Field label="Batch Weight (KG)" type="number" min="1" required value={form.quantity_kg} onChange={(event) => setForm({ ...form, quantity_kg: event.target.value })} /><Field label="Fabric GSM" type="number" min="10" required value={form.gsm} onChange={(event) => setForm({ ...form, gsm: event.target.value })} /></div>
      <div className="form-row"><Field label="Width (Meters)" type="number" min="0.1" step="0.01" required value={form.width_inches} onChange={(event) => setForm({ ...form, width_inches: event.target.value })} /><Field label="Length (Meters)" type="number" min="1" required value={form.length_meters} onChange={(event) => setForm({ ...form, length_meters: event.target.value })} /></div>
      <div className="form-row"><Field as="select" label="Dye Class" value={form.dye_type} onChange={(event) => setForm({ ...form, dye_type: event.target.value })}>{['Reactive Dye', 'Disperse Dye', 'Acid Dye'].map((value) => <option key={value}>{value}</option>)}</Field>{editing && <Field as="select" label="Dye Status" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>{ORDER_STATUSES.map((value) => <option key={value}>{value}</option>)}</Field>}</div>
      <Field label="Delivery Deadline" type="date" required value={form.delivery_date || ''} onChange={(event) => setForm({ ...form, delivery_date: event.target.value })} />
      <button className="btn btn-primary full-width">{editing ? 'Save Order' : 'Register Order'}</button>
    </form></Modal>}
    {qr && <Modal title="Order Routing Tag" onClose={() => setQr('')}><div className="qr-panel"><QRCodeSVG value={`TEXCOLOR-ROUTING-TAG:${qr}`} size={180} /><p>Batch Routing Tag for order {qr}. Print and attach before pre-treatment.</p><button className="btn btn-secondary" onClick={() => window.print()}>Print Tag</button></div></Modal>}
  </>;
}

const BATCH_BLANK = { order_id: '', machine_id: '', recipe_id: '', operator_name: '' };

export function ProductionPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState({ batches: [], orders: [], machines: [], recipes: [] });
  const [form, setForm] = useState(BATCH_BLANK);
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState('');
  const canSchedule = ['Super Admin', 'Factory Manager', 'Production Supervisor'].includes(user?.role);
  const canDelete = canSchedule;
  const load = useCallback(() => api('/api/batches').then((response) => setData(response.data)), []);
  useEffect(() => { load().catch((error) => toast(error.message, 'danger')); }, [load, toast]);
  async function schedule(event) {
    event.preventDefault();
    try { const response = await post('/api/batches', form); toast(response.message, 'success'); setOpen(false); setForm(BATCH_BLANK); await load(); }
    catch (error) { toast(error.message, 'danger'); }
  }
  async function changeStatus(batch, nextStatus) {
    try { const response = await patch(`/api/batches/${batch.id}/status`, { status: nextStatus }); toast(response.message, 'success'); await load(); }
    catch (error) { toast(error.message, 'danger'); }
  }
  async function deleteBatch(batch) {
    if (!window.confirm(`Stop tracking ${batch.batch_no}?`)) return;
    try { const response = await remove(`/api/batches/${batch.id}`); toast(response.message, 'success'); await load(); }
    catch (error) { toast(error.message, 'danger'); }
  }
  const columns = [
    { key: 'batch_no', label: 'Batch ID' }, { key: 'order_no', label: 'Order Code' }, { key: 'machine_name', label: 'Vessel' },
    { key: 'operator_name', label: 'Operator' }, { key: 'recipe_name', label: 'Recipe' }, { key: 'started_at', label: 'Cycle Started' },
    { key: 'completed_at', label: 'Cycle Finished' }, { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
    { key: 'actions', label: 'Actions', render: (row) => <div className="button-row"><button className="btn btn-secondary compact" onClick={() => setQr(row.batch_no)}>QR Tag</button><select className="form-field compact-select" value={row.status} onChange={(event) => changeStatus(row, event.target.value)}><option>In Process</option><option>Dyeing</option><option>Completed</option></select>{canDelete && <button className="action-btn danger-text" onClick={() => deleteBatch(row)} title="Delete">⌫</button>}</div> },
  ];
  return <>
    <PageHeader title="Floor Scheduler" description="Schedule batches, allocate vessels, and trace dyeing operations.">{canSchedule && <button className="btn btn-primary" onClick={() => setOpen(true)}>Schedule Batch</button>}</PageHeader>
    <Panel><DataTable columns={columns} rows={data.batches} emptyText="No production batches have been recorded." /></Panel>
    {open && <Modal title="Schedule Dye Batch" onClose={() => setOpen(false)}><form onSubmit={schedule}>
      <Field as="select" label="Target Order" required value={form.order_id} onChange={(event) => setForm({ ...form, order_id: event.target.value })}><option value="">Choose Order</option>{data.orders.map((order) => <option key={order.id} value={order.id}>{order.order_no} ({order.quantity_kg} KG)</option>)}</Field>
      <Field as="select" label="Assign Vessel" required value={form.machine_id} onChange={(event) => setForm({ ...form, machine_id: event.target.value })}><option value="">Choose Vessel</option>{data.machines.map((machine) => <option key={machine.id} value={machine.id}>{machine.name} ({machine.capacity} KG)</option>)}</Field>
      <Field as="select" label="Recipe" required value={form.recipe_id} onChange={(event) => setForm({ ...form, recipe_id: event.target.value })}><option value="">Choose Recipe</option>{data.recipes.map((recipe) => <option key={recipe.id} value={recipe.id}>{recipe.name}</option>)}</Field>
      <Field label="Floor Operator Name" required value={form.operator_name} onChange={(event) => setForm({ ...form, operator_name: event.target.value })} />
      <button className="btn btn-primary full-width">Launch Batch Cycle</button>
    </form></Modal>}
    {qr && <Modal title="Production Batch Tag" onClose={() => setQr('')}><div className="qr-panel"><QRCodeSVG value={`TEXCOLOR-BATCH-TAG:${qr}`} size={180} /><p>Scan to verify machine loading for {qr}.</p><button className="btn btn-secondary" onClick={() => window.print()}>Print Tag</button></div></Modal>}
  </>;
}

export function CustomerPortalPage() {
  const toast = useToast();
  const [data, setData] = useState({ orders: [], fabricTypes: [] });
  const [form, setForm] = useState({ fabric_type_id: '', color_name: '', quantity_kg: '', gsm: '', width_inches: '', length_meters: '', dye_type: 'Reactive Dye', delivery_date: '' });
  const [qr, setQr] = useState('');
  const load = useCallback(() => api('/api/orders').then((response) => setData(response.data)), []);
  useEffect(() => { load().catch((error) => toast(error.message, 'danger')); }, [load, toast]);
  async function submit(event) {
    event.preventDefault();
    try { const response = await post('/api/orders', form); toast(response.message, 'success'); setForm({ ...form, color_name: '', quantity_kg: '', gsm: '', width_inches: '', length_meters: '', delivery_date: '' }); await load(); }
    catch (error) { toast(error.message, 'danger'); }
  }
  const columns = [
    { key: 'order_no', label: 'Order No' }, { key: 'fabric_type_name', label: 'Fabric' }, { key: 'color_name', label: 'Color' },
    { key: 'quantity_kg', label: 'Weight (KG)' }, { key: 'delivery_date', label: 'Due Date' }, { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
    { key: 'tag', label: 'Labels', render: (row) => <button className="btn btn-secondary compact" onClick={() => setQr(row.order_no)}>QR Tag</button> },
  ];
  return <>
    <PageHeader title="Customer Desk" description="Request dyeing jobs and track your production progress." />
    <div className="calculator-grid">
      <form className="form-card" onSubmit={submit}><h3 className="panel-title">Request Dyeing Job</h3>
        <Field as="select" label="Fabric Category" required value={form.fabric_type_id} onChange={(event) => setForm({ ...form, fabric_type_id: event.target.value })}><option value="">Choose Fabric</option>{data.fabricTypes.map((fabric) => <option value={fabric.id} key={fabric.id}>{fabric.name}</option>)}</Field>
        <Field label="Target Shade / Color" required value={form.color_name} onChange={(event) => setForm({ ...form, color_name: event.target.value })} />
        <div className="form-row"><Field label="Order Qty (KG)" type="number" min="1" required value={form.quantity_kg} onChange={(event) => setForm({ ...form, quantity_kg: event.target.value })} /><Field label="Fabric GSM" type="number" min="10" required value={form.gsm} onChange={(event) => setForm({ ...form, gsm: event.target.value })} /></div>
        <div className="form-row"><Field label="Width (Meters)" type="number" min="0.1" step="0.01" required value={form.width_inches} onChange={(event) => setForm({ ...form, width_inches: event.target.value })} /><Field label="Length (Meters)" type="number" min="1" required value={form.length_meters} onChange={(event) => setForm({ ...form, length_meters: event.target.value })} /></div>
        <div className="form-row"><Field as="select" label="Dye Class" value={form.dye_type} onChange={(event) => setForm({ ...form, dye_type: event.target.value })}>{['Reactive Dye', 'Disperse Dye', 'Acid Dye'].map((type) => <option key={type}>{type}</option>)}</Field><Field label="Required Delivery" type="date" required value={form.delivery_date} onChange={(event) => setForm({ ...form, delivery_date: event.target.value })} /></div>
        <button className="btn btn-primary full-width">Place Dyeing Order</button>
      </form>
      <Panel title="Help & Tech Support"><p>Contact your factory administrator for assistance with fabric swatches, fastness values, or production batches.</p></Panel>
    </div>
    <Panel title="Your Dyeing Order Logs"><DataTable columns={columns} rows={data.orders} emptyText="No orders logged yet. Place one above!" /></Panel>
    {qr && <Modal title="Order Routing Tag" onClose={() => setQr('')}><div className="qr-panel"><QRCodeSVG value={`TEXCOLOR-ROUTING-TAG:${qr}`} size={180} /><p>Batch routing tag for {qr}.</p><button className="btn btn-secondary" onClick={() => window.print()}>Print Tag</button></div></Modal>}
  </>;
}

export function FactoryMapPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [machines, setMachines] = useState([]);
  const [items, setItems] = useState([]);
  const load = useCallback(async () => {
    const [machineResponse, inventoryResponse] = await Promise.all([api('/api/machines'), api('/api/inventory')]);
    setMachines(machineResponse.data);
    setItems(inventoryResponse.data.items);
  }, []);
  useEffect(() => {
    load().catch((error) => toast(error.message, 'danger'));
    const timer = window.setInterval(() => load().catch((error) => toast(error.message, 'danger')), 5000);
    return () => window.clearInterval(timer);
  }, [load, toast]);
  async function updateStatus(machine, status) {
    try { await patch(`/api/machines/${machine.id}/status`, { status }); await load(); }
    catch (error) { toast(error.message, 'danger'); }
  }
  const managers = ['Super Admin', 'Factory Manager', 'Production Supervisor'].includes(user?.role);
  return <>
    <PageHeader title="Factory Floor Map" description="Live monitoring of production zones, vessel telemetry, and warehouse stock." />
    <div className="map-layout-container">
      <div className="factory-map-card"><div className="factory-floor">
        <div className="floor-zone zone-dyeing"><div className="zone-header">Dyeing Vessels</div><div className="vessels-row">{machines.map((machine) => <div key={machine.id} className={`map-node ${String(machine.status).toLowerCase()}`} title={`${machine.name} · ${machine.capacity} KG`}><i className="fa-solid fa-server" /><span className="map-node-label">{machine.machine_code}</span>{managers ? <select className="form-field" value={machine.status} onChange={(event) => updateStatus(machine, event.target.value)}>{['Available', 'Running', 'Maintenance', 'Offline'].map((status) => <option key={status}>{status}</option>)}</select> : <small>{machine.status}</small>}</div>)}</div></div>
        <div className="floor-zone zone-inventory"><div className="zone-header">Raw Materials Rack</div><div className="warehouse-rack">{[...items].sort((a, b) => Number(a.quantity > a.threshold) - Number(b.quantity > b.threshold)).slice(0, 4).map((item) => <div className={`rack-row ${item.quantity <= item.threshold ? 'low' : ''}`} key={item.id}><span>{item.item_name}<small>{item.quantity} {item.unit}</small></span><b>{item.quantity <= item.threshold ? 'LOW STOCK' : 'OK'}</b></div>)}</div></div>
        <div className="floor-zone zone-finishing"><div className="zone-header">Finishing Line</div><div className="horizontal-flow"><span className="flow-step">Hydroextractor</span><b>→</b><span className="flow-step">Stenter Dryer</span><b>→</b><span className="flow-step">Compactor</span></div></div>
        <div className="floor-zone zone-inspection"><div className="zone-header">Inspection & QA</div><div className="warehouse-rack"><div className="rack-row">Color Fastness Bench <b>Standard</b></div><div className="rack-row">Fabric Weight QA <b>Passed</b></div><div className="rack-row">Commercial Packing <b>Active</b></div></div></div>
      </div></div>
      <Panel title="Vessel Status Legend">{['Available', 'Running', 'Maintenance', 'Offline'].map((status) => <div className="map-legend-item" key={status}><i className={`legend-dot ${status.toLowerCase()}`} />{status}</div>)}<h3 className="panel-title map-warning-title">Low Stock Warnings</h3><p>{items.filter((item) => item.quantity <= item.threshold).length} items are currently below safety limits.</p></Panel>
    </div>
  </>;
}
