import { useState } from 'react';

export function PageHeader({ title, description, children }) {
  return (
    <header className="top-actions-bar page-actions">
      <div className="top-bar-title">
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </header>
  );
}

export function Panel({ title, children, className = '' }) {
  return (
    <section className={`glass-card ${className}`}>
      {title && <h3 className="panel-title">{title}</h3>}
      {children}
    </section>
  );
}

export function DataTable({ columns, rows, emptyText = 'No records found.' }) {
  return (
    <div className="table-responsive">
      <table className="erp-data-table">
        <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0
            ? <tr><td colSpan={columns.length} className="empty-cell">{emptyText}</td></tr>
            : rows.map((row, index) => (
              <tr key={row.id ?? index}>
                {columns.map((column) => <td key={column.key} data-label={column.label}>{column.render ? column.render(row) : row[column.key]}</td>)}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

export function Modal({ title, onClose, children, wide = false }) {
  return (
    <div className="modal-backdrop modal-open" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className={`modal-card ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <button className="modal-x" type="button" onClick={onClose} aria-label="Close">&times;</button>
        <h2>{title}</h2>
        {children}
      </section>
    </div>
  );
}

export function Field({ label, as: Tag = 'input', children, ...props }) {
  const id = props.id || label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return (
    <div className="form-group">
      <label htmlFor={id}>{label}</label>
      <Tag id={id} className="form-field" {...props}>{children}</Tag>
    </div>
  );
}

export function useModal(initial = false) {
  const [open, setOpen] = useState(initial);
  return { open, show: () => setOpen(true), hide: () => setOpen(false) };
}

export function StatusBadge({ status }) {
  const classes = {
    Pending: 'pending',
    Scheduled: 'process',
    Dyeing: 'dyeing',
    Washing: 'process',
    Drying: 'process',
    'Quality Check': 'qc',
    Completed: 'completed',
    Delivered: 'delivered',
    'In Process': 'process',
  };
  return <span className={`status-badge status-${classes[status] || 'process'}`}>{status || 'Unknown'}</span>;
}
