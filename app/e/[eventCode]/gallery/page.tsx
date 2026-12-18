import React from "react";
import { notFound } from "next/navigation";
import { getEventByCode } from "@/lib/events";
import { WeddingHeader } from "@/components/WeddingHeader";
import { Gallery } from "@/components/Gallery";
import { FloralFrame } from "@/components/FloralDecoration";
import { createClient } from "@/lib/supabase/server";
import type { Photo } from "@/types/database";

interface PageProps {
  params: Promise<{ eventCode: string }>;
}

export default async function LiveGalleryPage({ params }: PageProps) {
  const { eventCode } = await params;
  const event = await getEventByCode(eventCode);

  if (!event || !event.is_active) {
    notFound();
  }

  const coupleNames = event.theme?.coupleNames || event.name;

  let initialPhotos: Photo[] = [];
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("photos")
      .select("*")
      .eq("event_id", event.id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    if (!error && data) {
      initialPhotos = data as Photo[];
    }
  } catch (err) {
    console.warn("Could not query gallery photos:", err);
  }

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
