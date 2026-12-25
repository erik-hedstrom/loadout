import { useState } from "react";
import ProfileForm from "./ProfileForm.jsx";

// Parent: no key or conditional rendering tied to the region, so the form's identity is stable.
export default function App() {
  const [saved, setSaved] = useState(null);

  return (
    <main>
      <h1>Profile</h1>
      <ProfileForm onSubmit={setSaved} />
      {saved && <pre>{JSON.stringify(saved, null, 2)}</pre>}
    </main>
  );
}
