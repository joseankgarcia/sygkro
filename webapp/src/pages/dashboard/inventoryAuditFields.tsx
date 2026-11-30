import type { InventoryMovement } from '@/types/inventory';
import React from 'react';

export const initialsLimit = 12;
export const reasonLimit = 1000;
export const referenceLimit = 120;

export function normalizeInitials(value: string) {
  return value.trim().replace(/\s+/g, ' ');
}

export function submissionId(
  pending: { current: { payload: string; id: string } | null },
  data: object,
) {
  const payload = JSON.stringify(data);
  if (pending.current?.payload !== payload) {
    pending.current = { payload, id: crypto.randomUUID() };
  }
  return pending.current.id;
}

export function InventoryAuditFields({
  prefix, adjustment, reason, setReason, initials, setInitials, attempted,
}: {
  prefix: string;
  adjustment: boolean;
  reason: string;
  setReason: (value: string) => void;
  initials: string;
  setInitials: (value: string) => void;
  attempted: boolean;
}) {
  const reasonError = attempted && !reason.trim();
  const initialsError = attempted && !normalizeInitials(initials);
  const inputClass = 'w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-on-control focus:border-focus';

  return (
    <>
      {adjustment && (
        <div>
          <label htmlFor={`${prefix}-reason`} className="block font-medium text-secondary mb-1">Adjustment reason (required)</label>
          <input
            id={`${prefix}-reason`}
            value={reason}
            onChange={e => setReason(e.target.value)}
            maxLength={reasonLimit}
            aria-required="true"
            aria-invalid={reasonError}
            aria-describedby={reasonError ? `${prefix}-reason-error` : undefined}
            className={inputClass}
          />
          {reasonError && <p id={`${prefix}-reason-error`} role="alert" className="text-danger mt-1">Enter a reason for this stock adjustment.</p>}
        </div>
      )}
      <div>
        <label htmlFor={`${prefix}-initials`} className="block font-medium text-secondary mb-1">Initials (required)</label>
        <input
          id={`${prefix}-initials`}
          value={initials}
          onChange={e => setInitials(e.target.value)}
          maxLength={initialsLimit}
          aria-required="true"
          aria-invalid={initialsError}
          aria-describedby={initialsError ? `${prefix}-initials-error` : undefined}
          className={inputClass}
        />
        {initialsError && <p id={`${prefix}-initials-error`} role="alert" className="text-danger mt-1">Enter your initials.</p>}
      </div>
    </>
  );
}

export function inventoryReferenceLabel(type: InventoryMovement['reference_type']) {
  switch (type) {
    case 'purchase_order': return 'PO (Purchase Order)';
    case 'initial': return 'Initial entry';
    case 'adjustment': return 'Adjustment reference';
    case 'transfer': return 'Transfer reference';
    default: return 'Reference';
  }
}

export function inventoryMovementLabel(m: InventoryMovement) {
  if (m.movement_type === 'initial') return m.quantity_delta === 0 ? 'Product created' : 'Initial stock';
  return m.movement_type.replace('_', ' ');
}
