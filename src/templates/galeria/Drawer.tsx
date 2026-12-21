import { useLayoutEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
export function Drawer({
  title,
  close,
  children,
  left = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  left?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const el = dialog.current!;
    const trigger = document.activeElement;
    el.showModal();
    return () => {
      // Antes de desmontar el diálogo, devolver el foco sin mover la página.
      el.close();
      if (trigger instanceof HTMLElement && trigger.isConnected && document.activeElement === document.body)
        trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      className={'ga-drawer' + (left ? ' from-left' : '')}
      onKeyDown={(e) => {
        if (e.key !== 'Tab' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        const el = e.currentTarget;
        if ((e.target as Element).closest('dialog') !== el) return;
        const items = Array.from(el.querySelectorAll<HTMLElement>(
          'button,a[href],input,select,textarea,summary,[tabindex],[contenteditable=true]',
        )).filter((node) => node.tabIndex >= 0 && !node.matches(':disabled') &&
          !node.closest('[inert]') && node.getClientRects().length && getComputedStyle(node).visibility === 'visible');
        const first = items[0];
        const last = items[items.length - 1];
        if (!first) return;
        if (document.activeElement === el || document.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        if (e.target === e.currentTarget && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top))
          close();
      }}
    >
      <div className="ga-dtop">
        <h2 id={id}>{title}</h2>
        <button aria-label="Cerrar" onClick={close}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
