import { useId, useRef, useState, type ReactNode } from "react";
import { useRouteLoaderData } from "react-router";

type ConfirmSignOutButtonProps = {
  children: ReactNode;
  buttonClassName?: string;
  wrapperClassName?: string;
  label?: string;
};

/** Adds an accessible confirmation step before submitting the shared sign-out action. */
export function ConfirmSignOutButton({
  children,
  buttonClassName,
  wrapperClassName,
  label = "Sign out",
}: ConfirmSignOutButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const rootData = useRouteLoaderData("root") as { signOutCsrfToken?: string | null } | undefined;
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const openDialog = () => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (!dialog.open) dialog.showModal();
    setIsOpen(true);
    cancelRef.current?.focus({ preventScroll: true });
  };

  const closeDialog = () => {
    if (dialogRef.current?.open) dialogRef.current.close();
    setIsOpen(false);
    queueMicrotask(() => {
      if (triggerRef.current?.isConnected) triggerRef.current.focus({ preventScroll: true });
    });
  };

  return (
    <div className={wrapperClassName}>
      <button
        ref={triggerRef}
        type="button"
        className={buttonClassName}
        aria-label={label}
        aria-haspopup="dialog"
        aria-controls={`${id}-dialog`}
        aria-expanded={isOpen}
        onClick={openDialog}
      >
        {children}
      </button>
      <dialog
        ref={dialogRef}
        id={`${id}-dialog`}
        className="neo-signout-dialog"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        onCancel={(event) => {
          event.preventDefault();
          closeDialog();
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) closeDialog();
        }}
      >
        <div className="neo-signout-dialog__content">
          <span className="neo-signout-dialog__icon" aria-hidden="true">
            <svg className="neo-signout-dialog__glyph" viewBox="0 0 64 64" focusable="false">
              <path d="M27 22.8v16.5h-1a2 2 0 0 1-2-2V24.8a2 2 0 0 1 2-2h1Z" fill="#111820" />
              <path d="M31.8 20.1h6.8a4 4 0 0 1 4 4v12.5a4 4 0 0 1-4 4h-6.8a3.5 3.5 0 0 1-3.5-3.5V23.6a3.5 3.5 0 0 1 3.5-3.5Z" fill="#111820" />
              <circle cx="32.7" cy="30.6" r="1.6" fill="#dce3e9" />
            </svg>
          </span>
          <h2 id={`${id}-title`} className="neo-signout-dialog__title">
            Already leaving?
          </h2>
          <p id={`${id}-description`} className="neo-signout-dialog__description">
            Your projects will be waiting whenever you’re ready to return.
          </p>
          <div className="neo-signout-dialog__actions">
            <form method="post" action="/signout">
              {rootData?.signOutCsrfToken ? <input type="hidden" name="_csrf" value={rootData.signOutCsrfToken} /> : null}
              <button
                type="submit"
                className="neo-signout-dialog__confirm"
              >
                Yes, sign out
              </button>
            </form>
            <button
              ref={cancelRef}
              type="button"
              className="neo-signout-dialog__cancel"
              onClick={closeDialog}
            >
              No, stay here
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
