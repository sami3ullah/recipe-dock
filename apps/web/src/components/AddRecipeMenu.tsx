import { useEffect } from "react";
import { IconImport, IconPencil, IconPlus } from "./Icons";

interface AddRecipeMenuProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSelectImport: () => void;
  onSelectWrite: () => void;
}

export function AddRecipeMenu({
  open,
  onToggle,
  onClose,
  onSelectImport,
  onSelectWrite,
}: AddRecipeMenuProps) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  return (
    <>
      <div className="fab-scrim" aria-hidden="true" />

      {open && (
        <>
          <button
            type="button"
            className="fab-menu-backdrop"
            aria-label="Close menu"
            onClick={onClose}
          />
          <div className="fab-menu-anchor">
            <div className="fab-menu" role="menu" aria-label="Add recipe options">
              <button
                type="button"
                role="menuitem"
                className="fab-menu-item db-pressable"
                onClick={() => {
                  onClose();
                  onSelectImport();
                }}
              >
                <span className="fab-menu-icon fab-menu-icon--accent">
                  <IconImport size={17} />
                </span>
                <div>
                  <div className="fab-menu-label">Import recipe</div>
                  <div className="fab-menu-sub">Photos or pasted text</div>
                </div>
              </button>

              <div className="fab-menu-divider" />

              <button
                type="button"
                role="menuitem"
                className="fab-menu-item db-pressable"
                onClick={() => {
                  onClose();
                  onSelectWrite();
                }}
              >
                <span className="fab-menu-icon fab-menu-icon--neutral">
                  <IconPencil size={16} />
                </span>
                <div>
                  <div className="fab-menu-label">Write from scratch</div>
                  <div className="fab-menu-sub">Start a new blank recipe</div>
                </div>
              </button>
            </div>
          </div>
        </>
      )}

      <div className="fab-anchor">
        <button
          type="button"
          className="fab-button db-pressable"
          data-open={open ? "true" : undefined}
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={onToggle}
        >
          <span className="fab-icon">
            <IconPlus size={18} />
          </span>
          <span>{open ? "Close" : "Add recipe"}</span>
        </button>
      </div>
    </>
  );
}
