"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-4 px-6">
      <h1 className="text-3xl">Sadhana couldn&apos;t load</h1>
      <p className="text-soft">The app couldn&apos;t reach its database. Taps you&apos;ve already made are safe on this device. If this keeps happening, check that DATABASE_URL is right and migrations have run.</p>
      <button className="btn btn-main justify-self-start" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
