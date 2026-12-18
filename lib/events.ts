import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { WeddingEvent } from "@/types/database";

import { wedding } from "@/lib/brand";

export const DEFAULT_EVENT: WeddingEvent = {
  ...wedding,
  is_active: true,
  created_at: new Date().toISOString(),
};

const fetchEventByCodeCached = unstable_cache(
  async (normalizedCode: string): Promise<WeddingEvent | null> => {
    try {
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("events")
        .select("*")
        .eq("event_code", normalizedCode)
        .single();

      if (!error && data) {
        return data as WeddingEvent;
      }
    } catch (err) {
      console.warn("Could not query events table:", err);
    }

    if (normalizedCode === wedding.event_code) {
      try {
        const adminClient = createAdminClient();
        const { data: inserted, error: insertError } = await adminClient
          .from("events")
          .insert(wedding)
          .select()
          .single();

        if (!insertError && inserted) {
          return inserted as WeddingEvent;
        }
      } catch {
        // Table may not exist yet, return in-memory default
      }
      return DEFAULT_EVENT;
    }

    return null;
  },
  ["event-by-code"],
  { revalidate: 300 }
);

/**
 * Retrieves an event by its unique event_code with short server-side caching.
 * If the event is the default wedding and not yet in the DB,
 * automatically attempts to seed it into PostgreSQL, with resilient fallback.
 */
export async function getEventByCode(eventCode: string): Promise<WeddingEvent | null> {
  const code = eventCode.toLowerCase().trim();
  const normalizedCode = !code || code === "default" ? wedding.event_code : code;
  return fetchEventByCodeCached(normalizedCode);
}

/**
 * Retrieves an event by its UUID with resilient fallback.
 */
export async function getEventById(eventId: string): Promise<WeddingEvent | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("events")
      .select("*")
      .eq("id", eventId)
      .single();

    if (!error && data) {
      return data as WeddingEvent;
    }
  } catch (err) {
    console.warn("Could not query event by ID:", err);
  }

  if (eventId === DEFAULT_EVENT.id) {
    return DEFAULT_EVENT;
  }

  return null;
}
