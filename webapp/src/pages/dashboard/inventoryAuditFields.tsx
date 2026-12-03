import type { InventoryMovement } from '@/types/inventory';
import React from 'react';

export const initialsLimit = 12;
export const reasonLimit = 500;
export const referenceLimit = 120;

export function normalizeInitials(value: string) {
  return value.trim().replace(/\s+/g, ' ');
}

export function accountInitials(firstName: string | null | undefined, lastName: string | null | undefined) {
  return [(firstName ?? '').trim().charAt(0), (lastName ?? '').trim().charAt(0)]
    .filter(Boolean)
    .join('')
    .toUpperCase();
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
  prefix, initials, attempted,
}: {
  prefix: string;
  initials: string;
  attempted: boolean;
}) {
  const initialsError = attempted && !normalizeInitials(initials);
  const inputClass = 'w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-on-control focus:border-focus';

  return (
    <>
      <div>
        <label htmlFor={`${prefix}-initials`} className="block font-medium text-secondary mb-1">Account Initials (virtual signature)</label>
        <input
          id={`${prefix}-initials`}
          value={initials}
          readOnly
          maxLength={initialsLimit}
          aria-readonly="true"
          aria-invalid={initialsError}
          aria-describedby={initialsError ? `${prefix}-initials-error` : undefined}
          className={inputClass}
        />
        {initialsError && <p id={`${prefix}-initials-error`} role="alert" className="text-danger mt-1">Your account must have a display name to record initials.</p>}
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
