import { useEffect, useState } from 'react';
import { api } from '../api';
import { PageHeader, Panel } from '../components/Common';
import { useToast } from '../context/ToastContext';

export default function ColorsPage() {
  const [hex, setHex] = useState('#4CAF50');
  const [matches, setMatches] = useState(null);
  const [presets, setPresets] = useState([]);
  const toast = useToast();
  useEffect(() => {
    api('/api/colors').then((response) => setPresets(response.data)).catch((error) => toast(error.message, 'danger'));
  }, [toast]);
  useEffect(() => {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return;
    api(`/api/colors/match?hex=${encodeURIComponent(hex)}`).then((response) => setMatches(response.data)).catch((error) => toast(error.message, 'danger'));
  }, [hex, toast]);
  return <>
    <PageHeader title="Color Matching System" description="Shade matching, tone selectors, and complementary recipes." />
    <div className="calculator-grid">
      <Panel title="Select Color Tone">
        <div className="color-picker-row"><input type="color" aria-label="Choose color" value={hex} onChange={(event) => setHex(event.target.value.toUpperCase())} /><label className="form-group">Hex Code Value<input className="form-field" value={hex} onChange={(event) => setHex(event.target.value.toUpperCase())} /></label></div>
        <h4>Preset Shades</h4><div className="preset-shades">{presets.map((color) => <button className="btn btn-secondary" key={color.id} style={{ background: color.hex_code, color: contrast(color.hex_code) }} onClick={() => setHex(color.hex_code)}>{color.name}</button>)}</div>
      </Panel>
      <Panel title="Live Shade Preview">
        <div className="live-color-preview" style={{ backgroundColor: hex }}>{hex}</div>
        <h4>Generated Harmonies</h4>
        <ColorResult label="Complementary" value={matches?.complementary} />
        <ColorResult label="Analogous +30°" value={matches?.analogous?.[0]} />
        <ColorResult label="Analogous −30°" value={matches?.analogous?.[1]} />
        <div className="shade-grid">{Object.entries(matches?.shades || {}).map(([name, value]) => <div key={name}><div className="shade-swatch" style={{ backgroundColor: value }} /><strong>{value}</strong><small>{name}</small></div>)}</div>
      </Panel>
    </div>
  </>;
}

function ColorResult({ label, value }) {
  return <div className="result-item"><span>{label}</span><span className="color-value"><i className="color-swatch-circle" style={{ backgroundColor: value || 'transparent' }} />{value || '—'}</span></div>;
}

function contrast(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return '#1b1b1b';
  const [r, g, b] = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 >= 128 ? '#111' : '#fff';
}
