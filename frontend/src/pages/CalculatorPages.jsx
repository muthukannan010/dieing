import { useState } from 'react';
import { post } from '../api';
import { Field, PageHeader, Panel } from '../components/Common';
import { useToast } from '../context/ToastContext';

const field = (label, value, setter, props = {}) => <Field key={label} label={label} value={value} onChange={(event) => setter(event.target.value)} required type="number" {...props} />;

export function WeightCalculatorPage() {
  const toast = useToast();
  const [form, setForm] = useState({ gsm: '', width: '', length: '' });
  const [result, setResult] = useState(null);
  async function submit(event) {
    event.preventDefault();
    try {
      const response = await post('/api/calculate/fabric', form);
      setResult(response.data);
      toast('Weight dimensions calculated.', 'success');
    } catch (error) {
      toast(error.message, 'danger');
    }
  }
  return <>
    <PageHeader title="Weight Calculator" description="Pre-production sizing calculator for fabric rolls." />
    <div className="calculator-grid">
      <form className="form-card" onSubmit={submit}><h3 className="panel-title">Sizing parameters</h3>{field('GSM (Grams per Square Meter)', form.gsm, (gsm) => setForm({ ...form, gsm }), { min: 10 })}{field('Fabric Width (Meters)', form.width, (width) => setForm({ ...form, width }), { min: 0.1, step: '0.01' })}{field('Fabric Length (Meters)', form.length, (length) => setForm({ ...form, length }), { min: 1 })}<button className="btn btn-primary full-width">Process Dimensions</button></form>
      <Panel title="Calculated Outputs">
        <Result label="Target Fabric Weight" value={`${result?.weight ?? '0.00'} KG`} />
        <Result label="Estimated Water (1:10 Liquor Ratio)" value={`${result?.waterRequirement ?? 0} Liters`} />
        <Result label="Estimated Dye Pigments (2% shade)" value={`${result?.dyeRequirement ?? '0.00'} KG`} />
        <Result label="Processing Cost Estimate" value={`$${Number(result?.processingCost || 0).toFixed(2)}`} />
      </Panel>
    </div>
  </>;
}

export function ChemicalCalculatorPage() {
  const toast = useToast();
  const [form, setForm] = useState({ weight: '', chemicalType: 'Wetting Agent' });
  const [result, setResult] = useState(null);
  const [prediction, setPrediction] = useState(null);
  const [aiForm, setAiForm] = useState({ fabric_type: '', color_name: '' });
  async function submit(event) {
    event.preventDefault();
    try {
      const response = await post('/api/calculate/chemical', form);
      setResult(response.data);
      toast('Chemical dosage calculated.', 'success');
    } catch (error) {
      toast(error.message, 'danger');
    }
  }
  async function predict(event) {
    event.preventDefault();
    try {
      const response = await post('/api/predict-color', aiForm);
      setPrediction(response.recipe);
    } catch (error) {
      toast(error.message, 'danger');
    }
  }
  return <>
    <PageHeader title="Chemical Doser" description="Estimate recipe weights for alkali, salts, and neutralizing chemicals." />
    <div className="calculator-grid">
      <form className="form-card" onSubmit={submit}><h3 className="panel-title">Dosing parameters</h3>{field('Total Load Weight (KG)', form.weight, (weight) => setForm({ ...form, weight }), { min: 1 })}<Field as="select" label="Chemical Type" value={form.chemicalType} onChange={(event) => setForm({ ...form, chemicalType: event.target.value })}>{['Wetting Agent', 'Salt', 'Soda Ash', 'Acetic Acid', 'Hydrogen Peroxide'].map((name) => <option key={name}>{name}</option>)}</Field><button className="btn btn-primary full-width">Run Dosing Calculations</button></form>
      <Panel title="Chemical Recommendation"><Result label="Required Quantity" value={`${result?.quantity?.toFixed(2) || '0.00'} KG`} /><Result label="Estimated Chemical Cost" value={`$${Number(result?.cost || 0).toFixed(2)}`} /><div className="instruction-box"><strong>Dosing instructions</strong><p>{result?.instructions || 'No calculations processed yet.'}</p></div></Panel>
    </div>
    <form className="form-card prediction-card" onSubmit={predict}><h3 className="panel-title">AI Color Recipe Prediction</h3><p className="kpi-subtitle">Generate a rule-based dye recommendation for a fabric and target shade.</p><div className="form-row"><Field label="Fabric Type" value={aiForm.fabric_type} onChange={(event) => setAiForm({ ...aiForm, fabric_type: event.target.value })} required placeholder="e.g. Cotton" /><Field label="Target Color" value={aiForm.color_name} onChange={(event) => setAiForm({ ...aiForm, color_name: event.target.value })} required placeholder="e.g. Navy Blue" /></div><button className="btn btn-secondary">Predict Recipe</button>{prediction && <pre className="prediction-result">{JSON.stringify(prediction, null, 2)}</pre>}</form>
  </>;
}

function Result({ label, value }) {
  return <div className="result-item"><span>{label}</span><strong className="result-val">{value}</strong></div>;
}

