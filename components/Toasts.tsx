"use client";

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";

/**
 * Toast notifications (aria-live) plus an accessible confirm dialog,
 * provided once around the workspace. `confirm` returns a promise so
 * callers can write linear code; focus returns to the invoking control
 * when the dialog closes.
 */

interface ConfirmRequest {
  title: string;
  body: string;
  confirmLabel: string;
  resolve: (value: boolean) => void;
}

interface ToastApi {
  toast: (message: string) => void;
  confirm: (request: { title: string; body: string; confirmLabel?: string }) => Promise<boolean>;
}

const ToastContext = createContext<ToastApi>({
  toast: () => undefined,
  confirm: async () => false,
});

export function useToasts(): ToastApi {
  return useContext(ToastContext);
}

interface ToastItem {
  id: number;
  message: string;
}

let toastSeq = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const toast = useCallback((message: string) => {
    const id = toastSeq++;
    setToasts((current) => [...current.slice(-2), { id, message }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const confirm = useCallback<ToastApi["confirm"]>(({ title, body, confirmLabel }) => {
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    return new Promise<boolean>((resolve) => {
      setConfirmRequest({ title, body, confirmLabel: confirmLabel ?? "Confirm", resolve });
      requestAnimationFrame(() => dialogRef.current?.showModal());
    });
  }, []);

  const settle = (value: boolean) => {
    confirmRequest?.resolve(value);
    setConfirmRequest(null);
    dialogRef.current?.close();
    returnFocusRef.current?.focus?.();
  };

  return (
    <ToastContext.Provider value={{ toast, confirm }}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toasts.map((item) => (
          <div className="toast" key={item.id}>
            {item.message}
          </div>
        ))}
      </div>
      <dialog
        ref={dialogRef}
        className="app-dialog"
        aria-labelledby="confirm-title"
        onCancel={(event) => {
          event.preventDefault();
          settle(false);
        }}
      >
        {confirmRequest && (
          <>
            <h2 id="confirm-title">{confirmRequest.title}</h2>
            <p className="sub">{confirmRequest.body}</p>
            <div className="btnrow" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn ghost small" onClick={() => settle(false)}>
                Cancel
              </button>
              <button type="button" className="btn danger small" onClick={() => settle(true)} autoFocus>
                {confirmRequest.confirmLabel}
              </button>
            </div>
          </>
        )}
      </dialog>
    </ToastContext.Provider>
  );
}

/** Copy text with a clipboard fallback; reports through the toast API. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    textarea.remove();
    return ok;
  }
}
