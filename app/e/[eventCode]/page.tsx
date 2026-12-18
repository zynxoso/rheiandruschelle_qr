import { notFound } from "next/navigation";
import { getEventByCode } from "@/lib/events";
import { WeddingAlbum } from "@/components/WeddingAlbum";
import { GuestSessionInit } from "./GuestSessionInit";

export default async function GuestEventLandingPage({ params }: {
  params: Promise<{ eventCode: string }>;
}) {
  const { eventCode } = await params;
  const event = await getEventByCode(eventCode);
  if (!event?.is_active) notFound();

  return (
    <>
      <GuestSessionInit eventId={event.id} />
      <WeddingAlbum event={event} />
    </>
  );
}
