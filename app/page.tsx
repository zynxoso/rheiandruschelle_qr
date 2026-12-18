import { WeddingAlbum } from "@/components/WeddingAlbum";
import { DEFAULT_EVENT } from "@/lib/events";

export default function HomePage() {
  return <WeddingAlbum event={DEFAULT_EVENT} home />;
}
