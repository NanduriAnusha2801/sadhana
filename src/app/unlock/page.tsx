"use client";

import { useState } from "react";
import { Diya } from "@/components/diya";

export default function Unlock() {
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const response = await fetch("/api/unlock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode }),
    }).catch(() => null);
    // A full load, so every request carries the new cookie.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (response?.ok) return window.location.assign("/");
    setError((await response?.json().catch(() => null))?.error ?? "Couldn't reach the server. Check your connection.");
    setBusy(false);
  }
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-6 px-6">
      <Diya className="mx-auto w-36" />
      <h1 className="text-center text-4xl">Sadhana</h1>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block font-medium">Passcode</span>
          <input type="password" autoComplete="current-password" autoFocus className="field" value={passcode} onChange={(e) => setPasscode(e.target.value)} />
        </label>
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <button className="btn btn-main w-full" disabled={busy || !passcode}>
          Unlock
        </button>
      </form>
    </main>
  );
}
