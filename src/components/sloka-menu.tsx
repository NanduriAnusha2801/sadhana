"use client";

import { EllipsisVertical, Eye, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { DeleteSloka } from "./delete-sloka";

/** Room the open menu needs below its button, bottom navigation included. */
const SPACE_BELOW = 250;

const item = "flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left hover:bg-gold/15";

/** The three dots on a sloka: open, edit or delete it. */
export function SlokaMenu({ id, name, archived, onDeleted, className = "" }: { id: string; name: string; archived?: boolean; onDeleted?: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={box} className={`relative shrink-0 ${className}`}>
      <button ref={button} type="button" aria-label={`Options for ${name}`} aria-expanded={open} onClick={(e) => {
          setUp(window.innerHeight - e.currentTarget.getBoundingClientRect().bottom < SPACE_BELOW);
          setOpen(!open);
        }}
        className="grid size-11 place-items-center rounded-full text-soft hover:text-ink aria-expanded:bg-gold/15">
        <EllipsisVertical size={21} aria-hidden />
      </button>
      {open && (
        <div className={`absolute right-0 z-10 w-52 rounded-xl border border-line bg-paper p-1.5 shadow-lg ${up ? "bottom-full mb-1" : "top-full mt-1"}`}>
          <Link href={`/slokas/${id}`} className={item}>
            <Eye size={18} aria-hidden /> View details
          </Link>
          {!archived && (
            <Link href={`/slokas/${id}/edit`} className={item}>
              <Pencil size={18} aria-hidden /> Edit
            </Link>
          )}
          <button
            type="button"
            className={`${item} text-danger hover:bg-danger/10`}
            onClick={() => {
              setOpen(false);
              setDeleting(true);
            }}
          >
            <Trash2 size={18} aria-hidden /> Delete Sloka
          </button>
        </div>
      )}
      {deleting && <DeleteSloka id={id} name={name} onDeleted={onDeleted} onClose={() => setDeleting(false)} />}
    </div>
  );
}
