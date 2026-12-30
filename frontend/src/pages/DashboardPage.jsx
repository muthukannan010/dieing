import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { PageHeader, Panel, DataTable, StatusBadge } from '../components/Common';

const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN')}`;

export default function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/api/dashboard/stats').then((response) => setData(response.data)).catch((reason) => setError(reason.message));
  }, []);

  if (error) return <div className="error-state">{error}</div>;
  const isCustomer = user?.role === 'Customer';
  const values = data?.fabricStats || [];
  const maxValue = Math.max(1, ...values.map((item) => Number(item.value) || 0));
  const columns = [
    { key: 'order_no', label: 'Order No', render: (row) => <strong>{row.order_no}</strong> },
    ...(!isCustomer ? [{ key: 'customer_name', label: 'Customer' }] : []),
    { key: 'fabric_type_name', label: 'Fabric' },
    { key: 'color_name', label: 'Color' },
    { key: 'quantity_kg', label: 'Qty (KG)', render: (row) => `${Number(row.quantity_kg || 0).toLocaleString()} KG` },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
  ];
  return (
    <>
      <PageHeader title={isCustomer ? 'Customer Dashboard' : `${user?.role || 'ERP'} Console`} description={isCustomer ? 'Track your orders and production progress.' : 'Enterprise resource planning and production control desk.'} />
      <div className="kpi-wrapper-grid animate-fade">
        <Metric title={isCustomer ? 'My Orders' : 'Monthly Orders'} value={data?.totalOrders ?? '…'} icon="fa-receipt" />
        <Metric title="Active Batches" value={data?.activeBatches ?? '…'} icon="fa-hourglass-half" />
        {!isCustomer && <Metric title="Monthly Revenue" value={data ? money(data.totalRevenue) : '…'} icon="fa-indian-rupee-sign" />}
        <Metric title="Shade Matching Precision" value={`${data?.productionEfficiency ?? 99.4}%`} icon="fa-gauge-high" />
      </div>
      {!isCustomer && (
        <div className="charts-grid-layout">
          <Panel title="Fabric Throughput by Category (KG)">
            <div className="chart-bars">
              {values.map((item) => <div className="chart-bar-column" key={item.label}><div className="chart-bar" style={{ height: `${Math.max(6, Number(item.value || 0) / maxValue * 155)}px` }} /><small>{item.label}</small></div>)}
              {!values.length && <p className="loading-state">No throughput data is available.</p>}
            </div>
          </Panel>
          <Panel title="Machine Allocation">
            <div className="chart-legend">
              {(data?.machineList || []).map((item) => <span className="legend-chip" key={item.status}><i />{item.status}: {item.count}</span>)}
            </div>
            <div className="machine-status-summary">{(data?.machineList || []).map((item) => <div key={item.status}><strong>{item.count}</strong><span>{item.status}</span></div>)}</div>
          </Panel>
        </div>
      )}
      <div className="details-grid-layout">
        <Panel title={isCustomer ? 'My Recent Orders' : 'Recent Orders'} className="table-panel">
          <DataTable columns={columns} rows={data?.recentOrders || []} emptyText="No orders have been recorded." />
        </Panel>
        {!isCustomer && <Panel title="Warehouse Alerts">
          {data?.lowStockAlerts ? <div className="alert-box"><strong>Low stock warning</strong><p>{data.lowStockAlerts} items are below safety limits.</p></div> : <p>All stock quantities balance above thresholds.</p>}
        </Panel>}
      </div>
    </>
  );
}

function Metric({ title, value, icon }) {
  return <div className="kpi-metric-card"><div><div className="metric-title">{title}</div><div className="metric-val">{value}</div></div><div className="metric-icon-box"><i className={`fa-solid ${icon}`} /></div></div>;
}
