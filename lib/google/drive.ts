import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_EVENT } from "@/lib/events";
import type { DriveSyncStatus, WeddingEvent } from "@/types/database";

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const DRIVE_FILES_URL = "https://www.googleapis.com/drive/v3/files";
const DRIVE_UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files";
const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";

let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;

interface DriveEnv {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  rootFolderId: string;
}

function normalizeDriveFolderId(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : trimmed;
}

function getDriveEnv(): DriveEnv | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN?.trim() || "";
  const rootFolderId = normalizeDriveFolderId(process.env.GOOGLE_DRIVE_FOLDER_ID || "");

  if (!clientId || !clientSecret || !refreshToken || !rootFolderId) {
    return null;
  }

  return { clientId, clientSecret, refreshToken, rootFolderId };
}

export function isDriveConfigured(): boolean {
  return getDriveEnv() !== null;
}

export function getDriveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
}

async function getDriveAccessToken(): Promise<string> {
  const env = getDriveEnv();
  if (!env) {
    throw new Error(
      "Google Drive credentials are not configured (set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, GOOGLE_DRIVE_FOLDER_ID)."
    );
  }

  const now = Date.now();
  if (cachedAccessToken && now < cachedTokenExpiresAt - 60_000) {
    return cachedAccessToken;
  }

  const body = new URLSearchParams({
    client_id: env.clientId,
    client_secret: env.clientSecret,
    refresh_token: env.refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google OAuth token refresh failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error("Google OAuth token refresh returned no access_token.");
  }

  cachedAccessToken = data.access_token;
  cachedTokenExpiresAt = now + (data.expires_in ?? 3600) * 1000;
  return cachedAccessToken;
}

function sanitizeDriveName(value: string): string {
  return value.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
}

function escapeDriveQueryLiteral(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function buildEventFolderName(event: Pick<WeddingEvent, "name" | "event_code" | "event_date" | "theme">): string {
  const displayName = sanitizeDriveName(event.theme?.coupleNames || event.name || event.event_code);
  const datePart = sanitizeDriveName(event.event_date || "");
  return datePart ? `${displayName} (${datePart})` : displayName;
}

export function inferExtensionAndMime(
  storagePath: string,
  fallbackMime?: string | null
): { ext: "jpg" | "webp" | "png"; mimeType: string } {
  const lower = storagePath.toLowerCase();
  if (lower.endsWith(".webp") || fallbackMime === "image/webp") {
    return { ext: "webp", mimeType: "image/webp" };
  }
  if (lower.endsWith(".png") || fallbackMime === "image/png") {
    return { ext: "png", mimeType: "image/png" };
  }
  return { ext: "jpg", mimeType: "image/jpeg" };
}

export function buildDrivePhotoFilename(params: {
  createdAt: string;
  photoId: string;
  ext: "jpg" | "webp" | "png";
}): string {
  const parsed = new Date(params.createdAt);
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const pad = (n: number) => String(n).padStart(2, "0");

  const stamp = [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
  ].join("-") +
    "_" +
    [pad(date.getUTCHours()), pad(date.getUTCMinutes()), pad(date.getUTCSeconds())].join("-");

  const shortId = params.photoId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) || "photo";
  return `${stamp}_${shortId}.${params.ext}`;
}

async function folderExistsAndNotTrashed(folderId: string, token: string): Promise<boolean> {
  const url = `${DRIVE_FILES_URL}/${encodeURIComponent(folderId)}?fields=id,trashed,mimeType&supportsAllDrives=true`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { id?: string; trashed?: boolean; mimeType?: string };
  return Boolean(data.id && !data.trashed && data.mimeType === DRIVE_FOLDER_MIME);
}

/**
 * Finds or creates a dedicated per-event subfolder under GOOGLE_DRIVE_FOLDER_ID
 * and persists drive_folder_id on public.events.
 */
export async function ensureEventDriveFolder(
  event: Pick<WeddingEvent, "id" | "name" | "event_code" | "event_date" | "theme" | "drive_folder_id">
): Promise<string> {
  const env = getDriveEnv();
  if (!env) {
    throw new Error("Google Drive credentials are not configured.");
  }

  const token = await getDriveAccessToken();

  if (event.drive_folder_id) {
    const valid = await folderExistsAndNotTrashed(event.drive_folder_id, token);
    if (valid) {
      return event.drive_folder_id;
    }
  }

  const folderName = buildEventFolderName(event);
  const query = [
    `name = '${escapeDriveQueryLiteral(folderName)}'`,
    `'${escapeDriveQueryLiteral(env.rootFolderId)}' in parents`,
    `mimeType = '${DRIVE_FOLDER_MIME}'`,
    "trashed = false",
  ].join(" and ");

  const searchParams = new URLSearchParams({
    q: query,
    fields: "files(id,name)",
    pageSize: "1",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });

  const searchRes = await fetch(`${DRIVE_FILES_URL}?${searchParams.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!searchRes.ok) {
    const errText = await searchRes.text().catch(() => "");
    throw new Error(`Google Drive folder lookup failed (${searchRes.status}): ${errText.slice(0, 200)}`);
  }

  const searchData = (await searchRes.json()) as { files?: Array<{ id: string; name: string }> };
  let folderId = searchData.files?.[0]?.id;

  if (!folderId) {
    const createRes = await fetch(`${DRIVE_FILES_URL}?supportsAllDrives=true&fields=id`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: DRIVE_FOLDER_MIME,
        parents: [env.rootFolderId],
      }),
    });

    if (!createRes.ok) {
      const errText = await createRes.text().catch(() => "");
      throw new Error(`Google Drive folder creation failed (${createRes.status}): ${errText.slice(0, 200)}`);
    }

    const created = (await createRes.json()) as { id?: string };
    if (!created.id) {
      throw new Error("Google Drive folder creation returned no id.");
    }
    folderId = created.id;
  }

  // Persist folder ID back onto the event row (non-fatal if schema migration hasn't run yet)
  const adminClient = createAdminClient();
  const { error: updateErr } = await adminClient
    .from("events")
    .update({ drive_folder_id: folderId })
    .eq("id", event.id);

  if (updateErr) {
    console.warn("Could not persist drive_folder_id on events:", updateErr.message);
  }

  return folderId;
}

export async function uploadPhotoToDrive(params: {
  folderId: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  description?: string | null;
}): Promise<{ id: string }> {
  const token = await getDriveAccessToken();
  const boundary = `wedding_drive_${crypto.randomUUID().replace(/-/g, "")}`;

  const metadata: Record<string, unknown> = {
    name: params.fileName,
    parents: [params.folderId],
  };
  if (params.description && params.description.trim()) {
    metadata.description = params.description.trim();
  }

  const preamble = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: ${params.mimeType}\r\n\r\n`,
    "utf-8"
  );
  const closing = Buffer.from(`\r\n--${boundary}--`, "utf-8");
  const multipartBody = Buffer.concat([preamble, params.buffer, closing]);

  const res = await fetch(
    `${DRIVE_UPLOAD_URL}?uploadType=multipart&supportsAllDrives=true&fields=id,name`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
        "Content-Length": String(multipartBody.length),
      },
      body: multipartBody,
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google Drive upload failed (${res.status}): ${errText.slice(0, 240)}`);
  }

  const data = (await res.json()) as { id?: string };
  if (!data.id) {
    throw new Error("Google Drive upload succeeded without returning a file id.");
  }

  return { id: data.id };
}

/**
 * Moves a mirrored Google Drive file to Trash. Ignores 404 (already deleted).
 */
export async function trashDriveFile(fileId: string): Promise<{ trashed: boolean; warning?: string }> {
  if (!isDriveConfigured()) {
    return {
      trashed: false,
      warning: "Google Drive credentials are not configured; Drive copy could not be trashed.",
    };
  }

  const token = await getDriveAccessToken();
  const res = await fetch(
    `${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ trashed: true }),
    }
  );

  if (res.status === 404) {
    return { trashed: true };
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google Drive trash failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  return { trashed: true };
}

async function updatePhotoDriveStatus(
  photoId: string,
  patch: {
    drive_file_id?: string | null;
    drive_sync_status: DriveSyncStatus;
    drive_sync_error: string | null;
  }
) {
  const adminClient = createAdminClient();
  const { error } = await adminClient.from("photos").update(patch).eq("id", photoId);
  if (error) {
    console.warn(`Could not update Drive sync status for photo ${photoId}:`, error.message);
  }
}

export interface MirrorPhotoResult {
  status: DriveSyncStatus;
  driveFileId: string | null;
  driveFolderId: string | null;
  error: string | null;
}

/**
 * Mirrors a single photo buffer into the event's Google Drive folder
 * and persists drive_file_id, drive_sync_status, and drive_sync_error on public.photos.
 */
export async function mirrorPhotoToDrive(params: {
  photoId: string;
  eventId: string;
  storagePath: string;
  buffer: Buffer;
  mimeType?: string | null;
  caption?: string | null;
  createdAt: string;
  event?: Pick<WeddingEvent, "id" | "name" | "event_code" | "event_date" | "theme" | "drive_folder_id">;
  folderId?: string;
}): Promise<MirrorPhotoResult> {
  if (!isDriveConfigured()) {
    const msg = "Google Drive credentials are not configured.";
    await updatePhotoDriveStatus(params.photoId, {
      drive_sync_status: "pending",
      drive_sync_error: msg,
    });
    return { status: "pending", driveFileId: null, driveFolderId: null, error: msg };
  }

  try {
    let folderId = params.folderId ?? null;

    if (!folderId) {
      let eventRow = params.event ?? null;
      if (!eventRow) {
        const adminClient = createAdminClient();
        const { data } = await adminClient
          .from("events")
          .select("id, name, event_code, event_date, theme, drive_folder_id")
          .eq("id", params.eventId)
          .single();
        eventRow =
          (data as WeddingEvent | null) ??
          (params.eventId === DEFAULT_EVENT.id ? DEFAULT_EVENT : null);
      }

      if (!eventRow) {
        throw new Error(`Event ${params.eventId} not found for Google Drive mirroring.`);
      }

      folderId = await ensureEventDriveFolder(eventRow);
    }

    const { ext, mimeType } = inferExtensionAndMime(params.storagePath, params.mimeType);
    const fileName = buildDrivePhotoFilename({
      createdAt: params.createdAt,
      photoId: params.photoId,
      ext,
    });

    const uploaded = await uploadPhotoToDrive({
      folderId,
      fileName,
      mimeType,
      buffer: params.buffer,
      description: params.caption,
    });

    await updatePhotoDriveStatus(params.photoId, {
      drive_file_id: uploaded.id,
      drive_sync_status: "synced",
      drive_sync_error: null,
    });

    return {
      status: "synced",
      driveFileId: uploaded.id,
      driveFolderId: folderId,
      error: null,
    };
  } catch (err: unknown) {
    const msg = (err instanceof Error ? err.message : "Google Drive sync failed").slice(0, 500);
    console.error(`Drive mirror error for photo ${params.photoId}:`, msg);
    await updatePhotoDriveStatus(params.photoId, {
      drive_sync_status: "failed",
      drive_sync_error: msg,
    });
    return { status: "failed", driveFileId: null, driveFolderId: params.folderId ?? null, error: msg };
  }
}
