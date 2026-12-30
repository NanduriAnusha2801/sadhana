"use client";

import { useEffect, useState } from "react";
import { api } from "@/client/api";
import { usePractice } from "@/client/practice";
import { num } from "@/lib/format";
import type { SlokaHistory } from "@/lib/types";
import { Confirm } from "./confirm";

/** The one way a sloka is deleted, wherever it is asked for. Mount it to open it. */
export function DeleteSloka({ id, name, onClose, onDeleted }: { id: string; name: string; onClose: () => void; onDeleted?: () => void }) {
  const { slokas, deleteSloka } = usePractice();
  const [earlier, setEarlier] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = slokas.find((s) => s.id === id)?.view.totalRepetitions ?? 0;

  // Earlier journeys go too, so they count towards what would be lost.
  useEffect(() => {
    let live = true;
    api<{ slokas: SlokaHistory[] }>(`/api/history?sloka=${id}`)
      .then(({ slokas: [found] }) => live && setEarlier((found?.earlier ?? []).reduce((sum, j) => j.records.reduce((n, r) => n + r.count, sum), 0)))
      .catch((e: Error) => live && setError(e.message));
    return () => void (live = false);
  }, [id]);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await deleteSloka(id, name);
      onDeleted?.();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Confirm open title={`Delete ${name}?`} action="Delete Sloka" busy={busy || earlier === null} error={error} onConfirm={remove} onClose={onClose}>
      <p className="flex items-baseline justify-between gap-4 border-y border-line py-3 text-ink">
        <span>Total repetitions completed</span>
        <span data-testid="delete-total" className="font-display text-2xl tabular-nums">
          {earlier === null ? "…" : num(current + earlier)}
        </span>
      </p>
      <p>Its progress, full history and reminder settings will be deleted too. This can&apos;t be undone. Your other slokas aren&apos;t affected.</p>
    </Confirm>
  );
}
