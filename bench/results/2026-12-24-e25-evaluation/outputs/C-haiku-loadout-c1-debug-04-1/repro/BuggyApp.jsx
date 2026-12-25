import { useState } from 'react';
import OrderForm from '../src/OrderForm.jsx';

// Reproduction of the bug: the parent keys the form by the dropdown value.
// Every country change gives React a new key, so the form unmounts and remounts
// with EMPTY_VALUES, clearing every field.
export default function BuggyApp() {
  const [country, setCountry] = useState('us');
  const [submitted, setSubmitted] = useState(null);

  return (
    <main>
      <p>Selected country: {country}</p>
      <OrderForm key={country} onCountryChange={setCountry} onSubmit={setSubmitted} />
      {submitted && <pre>{JSON.stringify(submitted, null, 2)}</pre>}
    </main>
  );
}
