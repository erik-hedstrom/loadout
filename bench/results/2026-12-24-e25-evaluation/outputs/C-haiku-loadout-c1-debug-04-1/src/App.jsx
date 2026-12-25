import { useState } from 'react';
import OrderForm from './OrderForm.jsx';

export default function App() {
  const [country, setCountry] = useState('us');
  const [submitted, setSubmitted] = useState(null);

  return (
    <main>
      <p>Selected country: {country}</p>
      {/* No key here: the form must keep its state when the country changes. */}
      <OrderForm onCountryChange={setCountry} onSubmit={setSubmitted} />
      {submitted && <pre>{JSON.stringify(submitted, null, 2)}</pre>}
    </main>
  );
}
