"use client";

import { useId, type ReactNode } from "react";

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode;
}) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      {children({ id, "aria-describedby": note ? `${id}-note` : undefined, "aria-invalid": error ? true : undefined })}
      {note && (
        <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? "text-danger" : "text-soft"}`}>
          {note}
        </p>
      )}
    </div>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <label className="flex min-h-12 items-center justify-between gap-6 py-1.5">
      <span>
        <span className="block font-medium">{label}</span>
        {hint && (
          <span id={id} className="block text-sm text-soft">
            {hint}
          </span>
        )}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        aria-describedby={hint ? id : undefined}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        aria-hidden
        className="relative h-8 w-14 shrink-0 rounded-full bg-soft/40 transition-colors before:absolute before:left-1 before:top-1 before:size-6 before:rounded-full before:bg-white before:shadow before:transition-transform peer-checked:bg-saffron peer-checked:before:translate-x-6 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-saffron peer-disabled:opacity-45"
      />
    </label>
  );
}

export const Section = ({ title, id, children }: { title: string; id?: string; children: ReactNode }) => (
  <section id={id} className="scroll-mt-6 border-t border-line py-8 first:border-t-0 first:pt-0 lg:grid lg:grid-cols-[14rem_1fr] lg:gap-10">
    <h2 className="mb-5 text-2xl">{title}</h2>
    <div className="min-w-0 space-y-5">{children}</div>
  </section>
);
