import { type ChangeEvent, useEffect, useRef, useState } from "react";
import {
  IconCamera,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconPhoto,
  IconTextDoc,
} from "./Icons";

const MAX_PAGES = 5;

export interface StagedPhoto {
  id: string;
  file: File;
  previewUrl: string;
}

export type ImportSubmission = { kind: "photos"; files: File[] } | { kind: "text"; text: string };

interface ImportRecipeSheetProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (submission: ImportSubmission) => void;
}

export function ImportRecipeSheet({ open, onClose, onSubmit }: ImportRecipeSheetProps) {
  const [tab, setTab] = useState<"photos" | "text">("photos");
  const [photos, setPhotos] = useState<StagedPhoto[]>([]);
  const [text, setText] = useState("");

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const libraryInputRef = useRef<HTMLInputElement | null>(null);
  const photosRef = useRef<StagedPhoto[]>([]);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  useEffect(() => {
    return () => {
      for (const item of photosRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleFilesSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (selected.length === 0) return;

    setPhotos((prev) => {
      const remaining = MAX_PAGES - prev.length;
      if (remaining <= 0) return prev;
      const added: StagedPhoto[] = selected.slice(0, remaining).map((file, idx) => ({
        id: `${Date.now()}-${idx}-${file.name}`,
        file,
        previewUrl: URL.createObjectURL(file),
      }));
      return [...prev, ...added];
    });
  };

  const movePhoto = (index: number, delta: -1 | 1) => {
    setPhotos((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const removePhoto = (id: string) => {
    setPhotos((prev) => {
      const removed = prev.find((p) => p.id === id);
      if (removed) URL.revokeObjectURL(removed.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const canImport = tab === "photos" ? photos.length > 0 : text.trim().length > 0;

  const handleSubmit = () => {
    if (!canImport) return;
    if (tab === "photos") {
      onSubmit({ kind: "photos", files: photos.map((p) => p.file) });
      for (const item of photos) URL.revokeObjectURL(item.previewUrl);
      setPhotos([]);
    } else {
      onSubmit({ kind: "text", text: text.trim() });
      setText("");
    }
    onClose();
  };

  const submitLabel =
    tab === "photos" && photos.length > 0
      ? `Import ${photos.length} ${photos.length === 1 ? "page" : "pages"}`
      : "Import recipe";

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <>
      <button
        type="button"
        className="sheet-backdrop"
        aria-label="Close import sheet"
        onClick={onClose}
      />
      <div className="sheet-container">
        <dialog open className="sheet-panel" aria-modal="true" aria-labelledby="import-sheet-title">
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={handleFilesSelected}
          />
          <input
            ref={libraryInputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={handleFilesSelected}
          />

          <div className="sheet-handle-row" aria-hidden="true">
            <div className="sheet-handle" />
          </div>

          <div className="sheet-header">
            <div>
              <h2 id="import-sheet-title" className="sheet-title">
                Import a recipe
              </h2>
              <p className="sheet-subtitle">
                Arrives as an English Draft on My Recipes with your original kept beside it.
              </p>
            </div>
            <button
              type="button"
              className="sheet-close db-pressable"
              aria-label="Close import sheet"
              onClick={onClose}
            >
              <IconClose size={15} />
            </button>
          </div>

          <div className="sheet-tabs-wrap">
            <div className="sheet-tabs" role="tablist" aria-label="Import source">
              <button
                type="button"
                role="tab"
                className="sheet-tab db-pressable"
                aria-selected={tab === "photos"}
                onClick={() => setTab("photos")}
              >
                <IconPhoto size={15} />
                <span>Photos</span>
                <span
                  className="sheet-tab-badge"
                  data-has-items={photos.length > 0 ? "true" : undefined}
                >
                  {photos.length}/{MAX_PAGES}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                className="sheet-tab db-pressable"
                aria-selected={tab === "text"}
                onClick={() => setTab("text")}
              >
                <IconTextDoc size={15} />
                <span>Paste text</span>
              </button>
            </div>
          </div>

          <div className="sheet-body">
            {tab === "photos" ? (
              photos.length === 0 ? (
                <div className="photo-dropzone">
                  <div className="photo-dropzone-title">Add 1 to 5 recipe pages in order</div>
                  <div className="photo-dropzone-hint">
                    Photos are resized on your device before uploading.
                  </div>
                  <div className="photo-source-grid">
                    <button
                      type="button"
                      className="photo-source-btn photo-source-btn--primary db-pressable"
                      onClick={() => cameraInputRef.current?.click()}
                    >
                      <IconCamera size={20} />
                      <span>Take photo</span>
                    </button>
                    <button
                      type="button"
                      className="photo-source-btn db-pressable"
                      onClick={() => libraryInputRef.current?.click()}
                    >
                      <IconPhoto size={20} />
                      <span>Choose library</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="staged-grid">
                    {photos.map((photo, index) => (
                      <div key={photo.id} className="staged-card">
                        <div className="staged-card-thumb">
                          <img
                            className="staged-card-img"
                            src={photo.previewUrl}
                            alt={`Recipe page ${index + 1}`}
                          />
                          <div className="staged-card-header">
                            <span className="staged-card-pill">Page {index + 1}</span>
                            <button
                              type="button"
                              className="staged-card-remove db-pressable"
                              aria-label={`Remove page ${index + 1}`}
                              onClick={() => removePhoto(photo.id)}
                            >
                              <IconClose size={12} />
                            </button>
                          </div>
                        </div>
                        <div className="staged-card-footer">
                          <span className="staged-card-name">{photo.file.name}</span>
                          {photos.length > 1 && (
                            <div className="staged-card-reorder">
                              <button
                                type="button"
                                className="staged-reorder-btn db-pressable"
                                disabled={index === 0}
                                aria-label={`Move page ${index + 1} earlier`}
                                onClick={() => movePhoto(index, -1)}
                              >
                                <IconChevronLeft size={13} />
                              </button>
                              <button
                                type="button"
                                className="staged-reorder-btn db-pressable"
                                disabled={index === photos.length - 1}
                                aria-label={`Move page ${index + 1} later`}
                                onClick={() => movePhoto(index, 1)}
                              >
                                <IconChevronRight size={13} />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {photos.length < MAX_PAGES && (
                    <div className="staged-add-row">
                      <button
                        type="button"
                        className="staged-add-btn db-pressable"
                        onClick={() => cameraInputRef.current?.click()}
                      >
                        <IconCamera size={15} />
                        <span>Add camera</span>
                      </button>
                      <button
                        type="button"
                        className="staged-add-btn db-pressable"
                        onClick={() => libraryInputRef.current?.click()}
                      >
                        <IconPhoto size={15} />
                        <span>Add library</span>
                      </button>
                    </div>
                  )}
                </div>
              )
            ) : (
              <div>
                <textarea
                  className="paste-textarea"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Paste ingredients and steps in any language…"
                  rows={7}
                  aria-label="Recipe text"
                />
                <div className="paste-meta">
                  <span>{wordCount > 0 ? `${wordCount} words` : "Any language supported"}</span>
                </div>
              </div>
            )}
          </div>

          <div className="sheet-footer">
            <button
              type="button"
              className="sheet-submit db-pressable"
              disabled={!canImport}
              onClick={handleSubmit}
            >
              {submitLabel}
            </button>
          </div>
        </dialog>
      </div>
    </>
  );
}
