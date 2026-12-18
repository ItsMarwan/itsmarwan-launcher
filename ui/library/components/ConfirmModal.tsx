'use client';

import { useCallback, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { CircleCheck, Loader2, TriangleAlert } from 'lucide-react';

import { MODAL_BUTTON, ModalActions, ModalHeader, ModalShell, type ModalTone } from '@/components/ui/Modal';

interface ConfirmModalProps {
  open: boolean;
  title?: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  icon?: ReactElement;
  /**
   * 'danger' (default) - deletes, cancels, disconnects: red badge + red button.
   * 'primary' - a normal go-ahead such as paying or sending: blue.
   * 'warning' - reversible but worth a pause (e.g. signing out): amber badge, blue button.
   */
  tone?: 'danger' | 'primary' | 'warning';
  /** Optional block under the text (a summary card, a status line...). */
  details?: ReactNode;
  /** Shows a spinner on the confirm button and stops the popup closing while the action runs. */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const TONE: Record<NonNullable<ConfirmModalProps['tone']>, { badge: ModalTone; button: string; icon: ReactElement }> = {
  danger: { badge: 'red', button: MODAL_BUTTON.danger, icon: <TriangleAlert className="h-5 w-5" aria-hidden /> },
  primary: { badge: 'blue', button: MODAL_BUTTON.primary, icon: <CircleCheck className="h-5 w-5" aria-hidden /> },
  warning: { badge: 'amber', button: MODAL_BUTTON.primary, icon: <TriangleAlert className="h-5 w-5" aria-hidden /> },
};

/** Yes/no popup in the site's popup style (see ui/Modal). */
export default function ConfirmModal({
  open,
  title = 'Are you sure?',
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  icon,
  tone = 'danger',
  details,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const titleId = useId();
  const style = TONE[tone];

  return (
    <ModalShell open={open} onClose={onCancel} labelledBy={titleId} dismissible={!busy}>
      <ModalHeader
        id={titleId}
        tone={style.badge}
        icon={icon ?? style.icon}
        title={title}
        subtitle={description ? <div className="leading-relaxed">{description}</div> : undefined}
      />
      {details ? <div className="mt-5">{details}</div> : null}
      <ModalActions>
        <button type="button" onClick={onCancel} disabled={busy} className={MODAL_BUTTON.secondary}>
          {cancelLabel}
        </button>
        <button type="button" onClick={onConfirm} disabled={busy} className={style.button}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {confirmLabel}
        </button>
      </ModalActions>
    </ModalShell>
  );
}

type ConfirmOptions = Pick<ConfirmModalProps, 'title' | 'description' | 'confirmLabel' | 'cancelLabel' | 'icon' | 'tone' | 'details'>;

/**
 * Drop-in for `window.confirm` that uses the site's popup instead of the browser's:
 *   const [confirm, confirmPopup] = useConfirm();
 *   if (!(await confirm({ title: 'Send this?', tone: 'primary' }))) return;
 *   ...render {confirmPopup} somewhere in the component.
 */
export function useConfirm(): [(options: ConfirmOptions) => Promise<boolean>, ReactElement] {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback((next: ConfirmOptions) => {
    resolver.current?.(false);
    setOptions(next);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const settle = (value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  };

  const popup = <ConfirmModal open={options !== null} {...(options ?? {})} onConfirm={() => settle(true)} onCancel={() => settle(false)} />;
  return [confirm, popup];
}
