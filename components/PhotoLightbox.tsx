"use client";

import React, { useEffect, useRef, useState } from "react";
import { X, Download, Trash2, Calendar } from "lucide-react";
import { getPhotoPublicUrl } from "@/lib/supabase/client";
import type { Photo } from "@/types/database";

interface PhotoLightboxProps {
  photo: Photo | null;
  isAdmin?: boolean;
  onClose: () => void;
  onDelete?: (photo: Photo) => void;
}

export function PhotoLightbox({
  photo,
  isAdmin = false,
  onClose,
  onDelete,
}: PhotoLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    setConfirmDelete(false);

    if (photo) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [photo]);

  const publicUrl = photo ? getPhotoPublicUrl(photo.storage_path) : "";
  const formattedDate = photo
    ? new Date(photo.created_at).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

  const handleDownload = async () => {
    if (!photo) return;
    const lowerPath = photo.storage_path.toLowerCase();
    const ext = lowerPath.endsWith(".webp")
      ? "webp"
      : lowerPath.endsWith(".png")
        ? "png"
        : "jpg";
    try {
      const response = await fetch(publicUrl);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `wedding_moment_${photo.id.slice(0, 8)}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(publicUrl, "_blank");
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label={photo?.caption ? `Photo: ${photo.caption}` : "Wedding photo preview"}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          dialogRef.current.close();
        }
      }}
      className="m-0 h-dvh w-screen max-h-none max-w-none bg-black p-0 text-white [contain:layout_style_paint] backdrop:bg-black"
    >
      {photo && (
        <div className="flex h-full w-full flex-col">
          {/* Lightbox Header Bar */}
          <div className="z-10 flex items-center justify-between bg-gradient-to-b from-black/80 to-transparent p-4 text-white">
            <div className="flex items-center gap-2 text-xs text-pale">
              <Calendar className="h-3.5 w-3.5 text-blush" aria-hidden="true" />
              <time dateTime={photo.created_at}>{formattedDate}</time>
            </div>

            <div className="flex items-center gap-2">
              {/* Download Button */}
              <button
                type="button"
                onClick={handleDownload}
                aria-label="Download wedding photo"
                className="flex min-h-11 items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-white/25 active:scale-95"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Save</span>
              </button>

              {/* Admin Delete Action with Inline Confirmation */}
              {isAdmin && onDelete && (
                confirmDelete ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onDelete(photo)}
                      className="flex min-h-11 items-center gap-1.5 rounded-full bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 active:scale-95"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Confirm delete</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="min-h-11 rounded-full bg-white/15 px-3 py-2 text-xs text-white transition-colors hover:bg-white/25"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    aria-label="Delete wedding photo"
                    className="flex min-h-11 items-center gap-1.5 rounded-full bg-red-600/85 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-red-700 active:scale-95"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                )
              )}

              {/* Close Button */}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close photo preview"
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white/20 text-white transition-colors hover:bg-white/30 active:scale-95"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Main Image Container */}
          <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-2 sm:p-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={publicUrl}
              alt={photo.caption || "Wedding guest moment"}
              decoding="async"
              className="max-h-full max-w-full rounded-lg object-contain"
            />
          </div>

          {/* Caption Bar (if present) */}
          {photo.caption && (
            <div className="z-10 bg-gradient-to-t from-black/80 to-transparent p-4 text-center font-serif text-base italic text-white/95">
              “{photo.caption}”
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
