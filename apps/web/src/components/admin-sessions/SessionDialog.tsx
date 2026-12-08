'use client';

import { useEffect, useRef } from 'react';

export function SessionDialog({
  open,
  titleId,
  descriptionId,
  title,
  description,
  pending,
  onCancel,
  children
}: {
  open: boolean;
  titleId: string;
  descriptionId: string;
  title: string;
  description: string;
  pending: boolean;
  onCancel: () => void;
  children: React.ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onCancel();
      }}
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-xl border border-border bg-card p-6 text-card-foreground shadow-[0_24px_60px_-28px_rgba(18,61,50,0.45)] backdrop:bg-brand-green/40"
    >
      <h2 id={titleId} className="text-lg font-semibold tracking-tight">
        {title}
      </h2>
      <p id={descriptionId} className="mt-2 text-sm text-muted-foreground">
        {description}
      </p>
      {children}
    </dialog>
  );
}
