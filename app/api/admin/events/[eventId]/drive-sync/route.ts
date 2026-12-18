import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_EVENT } from "@/lib/events";
import {
  ensureEventDriveFolder,
  getDriveFolderUrl,
  isDriveConfigured,
  mirrorPhotoToDrive,
} from "@/lib/google/drive";
import type { Photo, WeddingEvent } from "@/types/database";

interface RouteContext {
  params: Promise<{ eventId: string }>;
}

const MAX_PHOTOS_PER_SYNC = 25;

/**
 * Syncs or retries unsynced/failed photos for an event to Google Drive,
 * including backfilling pre-existing Supabase photos uploaded before Drive mirroring.
 */
export async function POST(_request: NextRequest, context: RouteContext) {
  try {
    const { eventId } = await context.params;
    if (!eventId) {
      return NextResponse.json({ error: "Missing eventId" }, { status: 400 });
    }

    if (!isDriveConfigured()) {
      return NextResponse.json(
        {
          error:
            "Google Drive backup is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, and GOOGLE_DRIVE_FOLDER_ID.",
        },
        { status: 503 }
      );
    }

    const adminClient = createAdminClient();

    const { data: eventData, error: eventError } = await adminClient
      .from("events")
      .select("*")
      .eq("id", eventId)
      .single();

    const event =
      (eventData as WeddingEvent | null) ??
      (eventId === DEFAULT_EVENT.id ? DEFAULT_EVENT : null);

    if (!event) {
      return NextResponse.json(
        { error: eventError?.message || "Event not found" },
        { status: 404 }
      );
    }
    const driveFolderId = await ensureEventDriveFolder(event);
    const driveFolderUrl = getDriveFolderUrl(driveFolderId);

    const { data: photoRows, error: photosError } = await adminClient
      .from("photos")
      .select("*")
      .eq("event_id", eventId)
      .is("deleted_at", null)
      .order("created_at", { ascending: true });

    if (photosError) {
      return NextResponse.json(
        { error: `Failed to fetch event photos: ${photosError.message}` },
        { status: 500 }
      );
    }

    const allActivePhotos = (photoRows ?? []) as Photo[];
    const unsynced = allActivePhotos.filter(
      (p) => !p.drive_file_id || p.drive_sync_status !== "synced"
    );

    const batch = unsynced.slice(0, MAX_PHOTOS_PER_SYNC);
    const remainingCount = Math.max(0, unsynced.length - batch.length);

    let syncedCount = 0;
    let failedCount = 0;
    const updatedPhotos: Array<{
      id: string;
      drive_file_id: string | null;
      drive_sync_status: "pending" | "synced" | "failed";
      drive_sync_error: string | null;
    }> = [];

    for (const photo of batch) {
      const { data: blob, error: downloadError } = await adminClient.storage
        .from("wedding-photos")
        .download(photo.storage_path);

      if (downloadError || !blob) {
        const errMsg = `Could not read photo from Supabase Storage: ${
          downloadError?.message || "Missing object"
        }`;
        await adminClient
          .from("photos")
          .update({
            drive_sync_status: "failed",
            drive_sync_error: errMsg,
          })
          .eq("id", photo.id);

        failedCount += 1;
        updatedPhotos.push({
          id: photo.id,
          drive_file_id: photo.drive_file_id ?? null,
          drive_sync_status: "failed",
          drive_sync_error: errMsg,
        });
        continue;
      }

      const buffer = Buffer.from(await blob.arrayBuffer());
      const result = await mirrorPhotoToDrive({
        photoId: photo.id,
        eventId: event.id,
        storagePath: photo.storage_path,
        buffer,
        mimeType: blob.type || null,
        caption: photo.caption,
        createdAt: photo.created_at,
        event: { ...event, drive_folder_id: driveFolderId },
        folderId: driveFolderId,
      });

      if (result.status === "synced") {
        syncedCount += 1;
      } else {
        failedCount += 1;
      }

      updatedPhotos.push({
        id: photo.id,
        drive_file_id: result.driveFileId,
        drive_sync_status: result.status,
        drive_sync_error: result.error,
      });
    }

    return NextResponse.json({
      success: true,
      driveFolderId,
      driveFolderUrl,
      syncedCount,
      failedCount,
      remainingCount,
      updatedPhotos,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Google Drive sync failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
