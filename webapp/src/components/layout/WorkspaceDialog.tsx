import React, { useLayoutEffect, useRef } from 'react';

interface WorkspaceDialogProps {
  titleId: string;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
}

export function WorkspaceDialog({ titleId, onClose, className = '', children }: WorkspaceDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className={`app-dialog app-panel fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto overscroll-contain text-secondary backdrop:bg-overlay/70 ${className}`}
    >
      {children}
    </dialog>
  );
}
