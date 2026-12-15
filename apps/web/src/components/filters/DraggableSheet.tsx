import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useScrollLock } from "../../hooks/useViewport";
import { IconClose } from "../Icons";

interface DraggableSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerRight?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

export function DraggableSheet({
  open,
  onClose,
  title,
  subtitle,
  headerRight,
  footer,
  children,
}: DraggableSheetProps) {
  useScrollLock(open);

  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ y: number; time: number; pointerId: number } | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const handlePointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.target instanceof Element && e.target.closest("button, input, a")) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic or non-capturable pointer — window listeners handle tracking
    }
    dragStartRef.current = { y: e.clientY, time: performance.now(), pointerId: e.pointerId };
    setDragging(true);
  }, []);

  useEffect(() => {
    if (!dragging) return undefined;

    const onMove = (e: PointerEvent) => {
      const start = dragStartRef.current;
      if (!start || start.pointerId !== e.pointerId) return;
      const rawDy = e.clientY - start.y;
      const nextY = rawDy < 0 ? rawDy * 0.16 : rawDy;
      setDragY(nextY);
    };

    const onUp = (e: PointerEvent) => {
      const start = dragStartRef.current;
      if (!start || start.pointerId !== e.pointerId) return;
      const dy = e.clientY - start.y;
      const dt = Math.max(1, performance.now() - start.time);
      const velocity = dy / dt;

      dragStartRef.current = null;
      setDragging(false);
      setDragY(0);

      if (dy > 96 || (dy > 32 && velocity > 0.45)) {
        onClose();
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [dragging, onClose]);

  if (!open) return null;

  const backdropOpacity = Math.max(0.15, 1 - Math.max(0, dragY) / 360);

  return (
    <>
      <button
        type="button"
        className="rf-sheet-backdrop"
        style={{ opacity: backdropOpacity }}
        aria-label={`Close ${title}`}
        onClick={onClose}
      />
      <dialog
        open
        className="rf-mobile-sheet"
        aria-label={title}
        data-dragging={dragging ? "true" : undefined}
        style={{
          transform: dragY !== 0 ? `translate3d(0, ${dragY}px, 0)` : undefined,
        }}
      >
        <div className="rf-sheet-drag-zone" onPointerDown={handlePointerDown}>
          <div className="rf-sheet-handle-bar" aria-hidden="true">
            <span className="rf-sheet-handle-pill" />
          </div>
          <div className="rf-sheet-header">
            <div className="rf-sheet-heading">
              <h2 className="rf-panel-title">{title}</h2>
              {subtitle && <p className="rf-panel-sub">{subtitle}</p>}
            </div>
            <div className="rf-sheet-header-right">
              {headerRight}
              <button
                type="button"
                className="sheet-close db-pressable"
                aria-label="Close"
                onClick={onClose}
              >
                <IconClose size={15} />
              </button>
            </div>
          </div>
        </div>

        <div className="rf-sheet-scroll-body">{children}</div>

        {footer && <div className="rf-panel-footer">{footer}</div>}
      </dialog>
    </>
  );
}
