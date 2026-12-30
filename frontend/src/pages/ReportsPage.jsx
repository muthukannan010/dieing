import { useState } from 'react';
import { jsPDF } from 'jspdf';
import { api } from '../api';
import { DataTable, PageHeader, Panel } from '../components/Common';
import { useToast } from '../context/ToastContext';

const types = [
  ['daily', 'Daily Operations'], ['weekly', 'Weekly Operations'], ['monthly', 'Monthly Operations'],
  ['chemical', 'Chemical Usage'], ['revenue', 'Revenue Report'], ['production', 'Machine Efficiency'], ['inventory', 'Warehouse Stock'],
];

export default function ReportsPage() {
  const [report, setReport] = useState(null);
  const [type, setType] = useState('');
  const toast = useToast();
  async function load(selected) {
    setType(selected);
    try {
      const response = await api(`/api/reports?type=${selected}`);
      setReport(response.data);
    } catch (error) { toast(error.message, 'danger'); }
  }
  const columns = report ? [
    { key: 'metric', label: reportHeaders(type)[0] },
    { key: 'details', label: reportHeaders(type)[1] },
    { key: 'volume', label: reportHeaders(type)[2] },
    { key: 'financial', label: reportHeaders(type)[3] },
  ] : [];

  function exportPdf() {
    if (!report) return;
    const pdf = new jsPDF();
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 14;
    const columnWidth = (pageWidth - margin * 2) / columns.length;
    let y = 40;
    pdf.setFontSize(16);
    pdf.text('TEXCOLOR ERP - Enterprise System', margin, 18);
    pdf.setFontSize(11);
    pdf.text(report.title, margin, 27);
    pdf.text(`Generated: ${new Date().toLocaleDateString()}`, margin, 34);

    function drawRow(values, header = false) {
      const wrapped = values.map((value) => pdf.splitTextToSize(String(value ?? ''), columnWidth - 4));
      const height = Math.max(8, ...wrapped.map((lines) => lines.length * 5 + 4));
      if (!header && y + height > pageHeight - margin) {
        pdf.addPage();
        y = margin;
        drawRow(columns.map((column) => column.label), true);
      }
      pdf.setFillColor(...(header ? [16, 185, 129] : [255, 255, 255]));
      pdf.setTextColor(...(header ? [255, 255, 255] : [30, 41, 59]));
      pdf.setFont('helvetica', header ? 'bold' : 'normal');
      values.forEach((_value, index) => {
        const x = margin + index * columnWidth;
        pdf.rect(x, y, columnWidth, height, 'FD');
        pdf.text(wrapped[index], x + 2, y + 5);
      });
      y += height;
    }

    drawRow(columns.map((column) => column.label), true);
    report.tableData.forEach((row) => drawRow(columns.map((column) => row[column.key])));
    pdf.save(`texcolor_report_${type}_${Date.now()}.pdf`);
    toast('PDF report downloaded.', 'success');
  }

  async function exportExcel() {
    if (!report) return;
    try {
      const response = await fetch('/api/reports/export', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, columns: columns.map(({ key, label }) => ({ key, label })), rows: report.tableData }),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.message || `Export failed (${response.status}).`);
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `texcolor_report_${type}_${Date.now()}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
      toast('Excel spreadsheet downloaded.', 'success');
    } catch (error) {
      toast(error.message, 'danger');
    }
  }

  return <>
    <PageHeader title="Reports & Export Control" description="Compile analytical reports, print details, and export to PDF or Excel." />
    <Panel title="Choose Report Category"><div className="report-type-list">{types.map(([value, label]) => <button className={`btn ${type === value ? 'btn-primary' : 'btn-secondary'}`} key={value} onClick={() => load(value)}>{label}</button>)}</div></Panel>
    {report && <Panel className="report-panel"><div className="report-head"><div><h2>{report.title}</h2><p>{report.summary}</p></div><div className="report-actions"><button className="btn btn-secondary" onClick={exportExcel}>Excel Export</button><button className="btn btn-secondary" onClick={exportPdf}>PDF Export</button><button className="btn btn-primary" onClick={() => window.print()}>Print</button></div></div><div className="kpi-wrapper-grid report-kpis"><Metric label="Orders Logged" value={report.totalOrders} /><Metric label="Completed Jobs" value={report.completedOrders} /><Metric label="Total Throughput" value={`${Number(report.totalFabricWeight || 0).toLocaleString()} KG`} /></div><DataTable columns={columns} rows={report.tableData} emptyText="No report rows for this category." /></Panel>}
  </>;
}

function Metric({ label, value }) {
  return <div className="kpi-metric-card"><div><div className="metric-title">{label}</div><div className="metric-val">{value}</div></div></div>;
}

function reportHeaders(type) {
  if (type === 'chemical') return ['Chemical', 'Process Application', 'Usage Volume', 'Estimated Expense'];
  if (type === 'revenue') return ['Fabric Category', 'Volume Processed', 'Gross Billings', 'Estimated Net Profit'];
  if (type === 'production') return ['Vessel Code', 'Chamber Name', 'Capacity Limit', 'Current State'];
  if (type === 'inventory') return ['Item Name', 'Category', 'Current Balance', 'Safety Alert'];
  return ['Job Status Phase', 'Active Batches', 'Load Weights (KG)', 'Tracking Type'];
}
