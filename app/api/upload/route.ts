import { NextRequest, NextResponse, after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { inferExtensionAndMime, mirrorPhotoToDrive } from "@/lib/google/drive";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB bucket limit

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const eventId = (formData.get("eventId") as string | null)?.trim() || null;
    const guestId = (formData.get("guestId") as string | null)?.trim() || null;
    const rawCaption = (formData.get("caption") as string | null) ?? "";
    const caption = rawCaption.trim().slice(0, 120) || null;

    if (!file || !eventId) {
      return NextResponse.json(
        { error: "Missing required file or eventId" },
        { status: 400 }
      );
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Photo exceeds the 10 MB upload limit." },
        { status: 413 }
      );
    }

    const { ext, mimeType } = inferExtensionAndMime(file.name || "", file.type);
    const adminClient = createAdminClient();
    const photoId = crypto.randomUUID();
    const storagePath = `${eventId}/${photoId}.${ext}`;
    const createdAt = new Date().toISOString();

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // 1. Save to Supabase Storage first
    const { error: storageError } = await adminClient.storage
      .from("wedding-photos")
      .upload(storagePath, buffer, {
        contentType: mimeType,
        cacheControl: "3600",
        upsert: true,
      });

    if (storageError) {
      return NextResponse.json(
        { error: `Storage upload error: ${storageError.message}` },
        { status: 500 }
      );
    }

    // 2. Insert into public.photos with pending Drive sync status
    let dbError = (
      await adminClient.from("photos").insert({
        id: photoId,
        event_id: eventId,
        guest_id: guestId,
        storage_path: storagePath,
        caption,
        drive_file_id: null,
        drive_sync_status: "pending",
        drive_sync_error: null,
        created_at: createdAt,
      })
    ).error;

    // Backwards-compatible fallback if drive_* columns haven't been migrated yet
    if (dbError && dbError.message.toLowerCase().includes("column")) {
      dbError = (
        await adminClient.from("photos").insert({
          id: photoId,
          event_id: eventId,
          guest_id: guestId,
          storage_path: storagePath,
          caption,
          created_at: createdAt,
        })
      ).error;
    }

    if (dbError) {
      // Clean up orphaned storage object if DB insert fails
      await adminClient.storage.from("wedding-photos").remove([storagePath]);
      return NextResponse.json(
        {
          error: `Database insert error: ${dbError.message}. Ensure supabase/schema.sql has been run in your Supabase SQL Editor.`,
        },
        { status: 500 }
      );
    }

    // 3. Mirror to Google Drive in the background after returning the response
    after(async () => {
      await mirrorPhotoToDrive({
        photoId,
        eventId,
        storagePath,
        buffer,
        mimeType,
        caption,
        createdAt,
      });
    });

    return NextResponse.json({
      success: true,
      photoId,
      storagePath,
      driveSyncStatus: "pending",
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Upload processing failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
