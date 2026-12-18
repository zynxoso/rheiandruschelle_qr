import React from "react";
import { notFound } from "next/navigation";
import { DEFAULT_EVENT, getEventByCode } from "@/lib/events";
import { WeddingHeader } from "@/components/WeddingHeader";
import { Gallery } from "@/components/Gallery";
import { FloralFrame } from "@/components/FloralDecoration";
import { createClient } from "@/lib/supabase/server";
import type { Photo } from "@/types/database";

interface PageProps {
  params: Promise<{ eventCode: string }>;
}

async function fetchPhotosForEvent(eventId: string): Promise<Photo[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("photos")
      .select("*")
      .eq("event_id", eventId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    if (!error && data) {
      return data as Photo[];
    }
  } catch (err) {
    console.warn("Could not query gallery photos:", err);
  }
  return [];
}

export default async function LiveGalleryPage({ params }: PageProps) {
  const { eventCode } = await params;
  const normalized = eventCode.toLowerCase().trim();
  const isDefault = !normalized || normalized === "default" || normalized === DEFAULT_EVENT.event_code;

  let event;
  let initialPhotos: Photo[];

  if (isDefault) {
    // Run event lookup and initial gallery query concurrently to avoid sequential TTFB waterfall
    [event, initialPhotos] = await Promise.all([
      getEventByCode(eventCode),
      fetchPhotosForEvent(DEFAULT_EVENT.id),
    ]);
  } else {
    event = await getEventByCode(eventCode);
    initialPhotos = event && event.is_active ? await fetchPhotosForEvent(event.id) : [];
  }

  if (!event || !event.is_active) {
    notFound();
  }

  const coupleNames = event.theme?.coupleNames || event.name;

  return (
    <FloralFrame showCorners={true}>
      <WeddingHeader
        eventCode={event.event_code}
        coupleNames={coupleNames}
        weddingDate={event.event_date}
        activeTab="gallery"
      />

      <main className="min-h-[calc(100vh-65px)] pb-16">
        <Gallery
          eventId={event.id}
          eventCode={event.event_code}
          coupleNames={coupleNames}
          initialPhotos={initialPhotos}
        />
      </main>
    </FloralFrame>
  );
}
