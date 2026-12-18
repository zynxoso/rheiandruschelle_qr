import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { trashDriveFile } from "@/lib/google/drive";
import type { Photo } from "@/types/database";

interface RouteContext {
  params: Promise<{ photoId: string }>;
}

/**
 * Permanently deletes a photo from Supabase Storage and public.photos,
 * and moves any mirrored Google Drive copy to Trash.
 * Soft-delete (Hide) stays in Supabase only and never calls this route.
 */
export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { photoId } = await context.params;
    if (!photoId) {
      return NextResponse.json({ error: "Missing photoId" }, { status: 400 });
    }

    const adminClient = createAdminClient();

    const { data: photoData, error: fetchError } = await adminClient
      .from("photos")
      .select("*")
      .eq("id", photoId)
      .single();

    if (fetchError || !photoData) {
      return NextResponse.json(
        { error: fetchError?.message || "Photo not found" },
        { status: 404 }
      );
    }

    const photo = photoData as Photo;

    // 1. Delete from Supabase Storage
    const { error: storageError } = await adminClient.storage
      .from("wedding-photos")
      .remove([photo.storage_path]);

    if (storageError) {
      console.warn(`Storage remove warning for ${photo.storage_path}:`, storageError.message);
    }

    // 2. Move mirrored Google Drive file to Trash if present
    let driveTrashed = false;
    let driveWarning: string | undefined;

    if (photo.drive_file_id) {
      try {
        const trashRes = await trashDriveFile(photo.drive_file_id);
        driveTrashed = trashRes.trashed;
        driveWarning = trashRes.warning;
      } catch (err: unknown) {
        driveWarning =
          err instanceof Error
            ? err.message
            : "Could not move Google Drive copy to Trash.";
        console.warn(`Drive trash error for photo ${photo.id}:`, driveWarning);
      }
    }

    // 3. Delete database row from public.photos
    const { error: deleteError } = await adminClient
      .from("photos")
      .delete()
      .eq("id", photoId);

    if (deleteError) {
      return NextResponse.json(
        { error: `Failed to delete photo record: ${deleteError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      photoId,
      driveTrashed,
      driveWarning,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Permanent delete failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
