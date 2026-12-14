"use client";

import { useActionState, useEffect, useRef } from "react";
import type { FormState } from "../server/form";

export function ClientForm({
  action,
  markup,
  submitLabel,
  extra,
}: {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  markup: string;
  submitLabel: string;
  extra?: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const rootRef = useRef<HTMLDivElement>(null);
  const html = state?.markup ?? markup;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const syncGraduation = () => {
      const status = root.querySelector<HTMLSelectElement>("#id_graduation_status");
      const wrap = root.querySelector<HTMLElement>("#lead-graduation-fields");
      if (!status || !wrap) return;
      const show = status.value.toUpperCase() === "YES";
      wrap.hidden = !show;
      wrap.style.display = show ? "block" : "none";
    };
    const onChange = (event: Event) => {
      if ((event.target as HTMLElement | null)?.id === "id_graduation_status") syncGraduation();
    };
    root.addEventListener("change", onChange);
    syncGraduation();
    return () => root.removeEventListener("change", onChange);
  }, [html]);

  return (
    <form action={formAction} encType="multipart/form-data">
      <fieldset disabled={pending} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
        <div ref={rootRef} dangerouslySetInnerHTML={{ __html: html }} />
        {extra}
        <button className="btn btn-primary" type="submit">
          {pending ? "Saving…" : submitLabel}
        </button>
      </fieldset>
    </form>
  );
}

export function PostButton({
  action,
  children,
  className,
  confirm,
  title,
}: {
  action: () => Promise<void>;
  children: React.ReactNode;
  className?: string;
  confirm?: string;
  title?: string;
}) {
  return (
    <form action={action} className="d-inline">
      <button
        className={className}
        type="submit"
        title={title}
        onClick={(event) => {
          if (confirm && !window.confirm(confirm)) event.preventDefault();
        }}
      >
        {children}
      </button>
    </form>
  );
}

export function BodyClass({ name }: { name: string }) {
  useEffect(() => {
    const previous = document.body.className;
    document.body.className = name;
    return () => {
      document.body.className = previous;
    };
  }, [name]);
  return null;
}
