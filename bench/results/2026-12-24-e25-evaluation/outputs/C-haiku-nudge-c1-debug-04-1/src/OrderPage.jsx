import { useState } from "react";
import { OrderForm } from "./OrderForm";

// Parent controls the form's identity via `key`. The key changes only when
// "New order" is clicked, never on a dropdown change.
export function OrderPage() {
  const [formKey, setFormKey] = useState(0);
  const [lastOrder, setLastOrder] = useState(null);

  return (
    <main>
      <h1>Place an order</h1>
      <OrderForm key={formKey} onSubmit={setLastOrder} />
      <button type="button" onClick={() => setFormKey((k) => k + 1)}>New order</button>
      {lastOrder && <pre>{JSON.stringify(lastOrder, null, 2)}</pre>}
    </main>
  );
}
