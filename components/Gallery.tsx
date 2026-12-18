"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { wedding } from "@/lib/brand";
import { Camera, RefreshCw, AlertCircle } from "lucide-react";
import { createClient, getPhotoPublicUrl } from "@/lib/supabase/client";
import { PhotoLightbox } from "@/components/PhotoLightbox";
import type { Photo } from "@/types/database";

interface GalleryProps {
  eventId: string;
  eventCode: string;
  initialPhotos?: Photo[];
  coupleNames?: string;
  isAdmin?: boolean;
}

export function Gallery({
  eventId,
  eventCode,
  initialPhotos = [],
  coupleNames = wedding.name,
  isAdmin = false,
}: GalleryProps) {
  const [photos, setPhotos] = useState<Photo[]>(initialPhotos);
  const [selectedPhoto, setSelectedPhoto] = useState<Photo | null>(null);
  const [isLoading, setIsLoading] = useState(initialPhotos.length === 0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [newPhotoIds, setNewPhotoIds] = useState<Set<string>>(new Set());

  // Fetch photos from Supabase
  const fetchPhotos = React.useCallback(async () => {
    setIsRefreshing(true);
    setLoadError(null);
    // Let the pressed/spinning state paint before executing network work
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    const supabase = createClient();

    const { data, error } = await supabase
      .from("photos")
      .select("*")
      .eq("event_id", eventId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    if (error) {
      setLoadError("Could not load photos right now. Check your connection and try again.");
    } else if (data) {
      setPhotos(data);
    }
    setIsLoading(false);
    setIsRefreshing(false);
  }, [eventId]);

  const hasInitialPhotos = initialPhotos.length > 0;

  useEffect(() => {
    if (!hasInitialPhotos) {
      void fetchPhotos();
    }

    // Defer Realtime WebSocket setup until after initial paint so hydration stays responsive
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null = null;
    const supabase = createClient();
    const timer = window.setTimeout(() => {
      const channelName = `realtime-gallery-${eventId}`;
      channel = supabase
        .channel(channelName)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "photos",
            filter: `event_id=eq.${eventId}`,
          },
          (payload) => {
            const newPhoto = payload.new as Photo;
            if (newPhoto && !newPhoto.deleted_at) {
              setPhotos((prev) => {
                if (prev.some((p) => p.id === newPhoto.id)) return prev;
                return [newPhoto, ...prev];
              });

              setNewPhotoIds((prev) => new Set(prev).add(newPhoto.id));
              setTimeout(() => {
                setNewPhotoIds((prev) => {
                  const next = new Set(prev);
                  next.delete(newPhoto.id);
                  return next;
                });
              }, 4000);
            }
          }
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "photos",
            filter: `event_id=eq.${eventId}`,
          },
          (payload) => {
            const updated = payload.new as Photo;
            if (updated.deleted_at) {
              setPhotos((prev) => prev.filter((p) => p.id !== updated.id));
            } else {
              setPhotos((prev) =>
                prev.map((p) => (p.id === updated.id ? updated : p))
              );
            }
          }
        )
        .on(
          "postgres_changes",
          {
            event: "DELETE",
            schema: "public",
            table: "photos",
            filter: `event_id=eq.${eventId}`,
          },
          (payload) => {
            const deleted = payload.old as { id: string };
            if (deleted?.id) {
              setPhotos((prev) => prev.filter((p) => p.id !== deleted.id));
            }
          }
        )
        .subscribe();
    }, 300);

    return () => {
      window.clearTimeout(timer);
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [eventId, fetchPhotos, hasInitialPhotos]);

  const handleDeletePhoto = async (photo: Photo) => {
    const supabase = createClient();
    // Soft delete by updating deleted_at timestamp
    const { error } = await supabase
      .from("photos")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", photo.id);

    if (!error) {
      setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
      setSelectedPhoto(null);
    }
  };

  return (
    <div className="relative w-full max-w-6xl mx-auto px-4 py-6 sm:px-6 sm:py-10">
      {/* Gallery Heading */}
      <div className="flex flex-col items-center text-center mb-8">
        <h1 className="font-serif text-4xl sm:text-6xl text-forest tracking-tight font-normal">
          {coupleNames} Album
        </h1>
        <p className="font-serif italic text-lg sm:text-xl text-muted mt-1.5">
          Moments captured by our guests
        </p>

        {/* Action Controls */}
        <div className="flex items-center gap-3 mt-5">
          <Link
            href={`/e/${eventCode}/camera`}
            className="flex min-h-11 items-center gap-2 rounded-full bg-deep px-5 py-2.5 text-sm font-semibold text-white hover:bg-forest active:scale-95 transition-colors"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span>Take a Photo</span>
          </Link>

          <button
            type="button"
            onClick={fetchPhotos}
            disabled={isRefreshing}
            aria-label="Refresh gallery"
            className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-pale bg-paper px-4 py-2.5 text-sm font-medium text-forest hover:bg-white active:scale-95 transition-colors disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefreshing ? "animate-spin motion-reduce:animate-none text-deep" : ""}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>

        {loadError && photos.length > 0 && (
          <div
            role="alert"
            className="mt-4 inline-flex items-center gap-2 rounded-full border border-red-300 bg-paper px-4 py-2 text-xs text-red-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
        )}
      </div>

      {/* Loading Skeleton */}
      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4" aria-busy="true">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="aspect-[3/4] rounded-2xl bg-pale border border-pale/50"
            />
          ))}
        </div>
      ) : loadError && photos.length === 0 ? (
        /* Error State */
        <div
          role="alert"
          className="flex flex-col items-center justify-center text-center py-12 px-6 bg-paper rounded-3xl border border-pale max-w-md mx-auto"
        >
          <div className="h-14 w-14 rounded-full bg-blush flex items-center justify-center text-forest mb-4">
            <AlertCircle className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="font-serif text-2xl text-forest">
            Could not load the album
          </h2>
          <p className="text-sm text-muted mt-2 max-w-xs">
            {loadError}
          </p>
          <button
            type="button"
            onClick={fetchPhotos}
            className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-deep px-6 py-2.5 text-sm font-semibold text-white hover:bg-forest active:scale-95 transition-colors"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Try again</span>
          </button>
        </div>
      ) : photos.length === 0 ? (
        /* Empty State */
        <div className="flex flex-col items-center justify-center text-center py-14 px-6 bg-paper rounded-3xl border border-pale max-w-md mx-auto">
          <div className="h-14 w-14 rounded-full bg-blush flex items-center justify-center text-deep mb-4">
            <Camera className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="font-serif text-2xl text-forest">
            No photos yet
          </h2>
          <p className="font-serif italic text-base text-muted mt-2 max-w-xs">
            Share the first photo from our day.
          </p>
          <Link
            href={`/e/${eventCode}/camera`}
            className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-deep px-6 py-3 text-sm font-semibold text-white hover:bg-forest active:scale-95 transition-colors"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span>Open Camera</span>
          </Link>
        </div>
      ) : (
        /* Responsive Photo Album Grid (centered when only a few photos exist) */
        <div
          className={
            photos.length < 4
              ? "flex flex-wrap justify-center gap-4 sm:gap-5"
              : "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 sm:gap-5"
          }
        >
          {photos.map((photo, index) => {
            const isNew = newPhotoIds.has(photo.id);
            const publicUrl = getPhotoPublicUrl(photo.storage_path);
            const timeLabel = new Date(photo.created_at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            });

            return (
              <button
                key={photo.id}
                type="button"
                onClick={() => setSelectedPhoto(photo)}
                aria-label={
                  photo.caption
                    ? `Open photo: ${photo.caption}`
                    : `Open wedding photo taken at ${timeLabel}`
                }
                className={`group relative flex flex-col overflow-hidden rounded-2xl bg-paper border border-pale p-2 text-left shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-olive hover:shadow-md active:scale-[0.99] ${
                  photos.length < 4 ? "w-[calc(50%-0.5rem)] sm:w-64" : "w-full"
                } ${isNew ? "ring-2 ring-deep" : ""}`}
              >
                <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-pale">
                  {/* Image */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={publicUrl}
                    alt={photo.caption || "Wedding memory"}
                    loading={index < 4 ? "eager" : "lazy"}
                    fetchPriority={index === 0 ? "high" : undefined}
                    decoding="async"
                    className="h-full w-full object-cover"
                  />

                  {/* Just Uploaded Badge */}
                  {isNew && (
                    <span className="absolute top-2 left-2 z-10 rounded-full bg-deep text-white px-2.5 py-0.5 text-xs font-semibold shadow">
                      New
                    </span>
                  )}
                </div>

                {/* Printed-album caption & timestamp footer (always readable on touch and keyboard) */}
                <div className="flex items-baseline justify-between gap-2 px-1 pt-2 pb-0.5">
                  <p className="min-w-0 truncate font-serif italic text-sm text-forest">
                    {photo.caption || "Guest moment"}
                  </p>
                  <span className="shrink-0 font-sans text-xs tabular-nums text-muted">
                    {timeLabel}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Lightbox Modal */}
      <PhotoLightbox
        photo={selectedPhoto}
        isAdmin={isAdmin}
        onClose={() => setSelectedPhoto(null)}
        onDelete={handleDeletePhoto}
      />
    </div>
  );
}
