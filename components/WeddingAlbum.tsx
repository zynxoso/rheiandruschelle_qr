import Image from "next/image";
import Link from "next/link";
import { Camera, Images, ChevronRight } from "lucide-react";
import { FloralFrame, Sprig } from "@/components/FloralDecoration";
import { StationeryDialog, WeddingHeader } from "@/components/WeddingHeader";
import { formatDate, gardenTheme, pastels, wedding } from "@/lib/brand";
import type { WeddingEvent } from "@/types/database";

export function WeddingAlbum({ event, home = false }: { event: WeddingEvent; home?: boolean }) {
  const { theme, event_code: code, event_date: date } = event;
  const names = theme?.coupleNames || event.name;
  const parts = names.split("&").map(name => name.trim());
  const isWedding = code === wedding.event_code;
  const base = `/e/${code}`;

  return (
    <FloralFrame>
      <WeddingHeader eventCode={code} coupleNames={names} weddingDate={date} />
      <main className="album-cover">
        <div className="petals" aria-hidden="true"><i /><i /><i /><i /><i /><i /></div>
        {isWedding && (
          <div className="portrait">
            <Image priority fetchPriority="high" src={wedding.cover_image} alt="Deo kissing Romalyn’s forehead on a garden bench"
              fill sizes="(max-width: 600px) 190px, 300px" />
          </div>
        )}
        <div className="album-date"><Sprig /><time dateTime={date}>{formatDate(date)}</time><Sprig /></div>
        <h1 className={isWedding ? "" : "custom-names"}>
          {parts.length === 2 ? <>{parts[0]} <em>&amp;</em> {parts[1]}</> : names}
        </h1>
        <p className="tagline">{theme?.tagline || gardenTheme.tagline}</p>
        <div className="album-actions">
          <Link href={base + "/camera"}><Camera />Take a Photo</Link>
          <Link href={base + "/gallery"}><Images />View Gallery</Link>
        </div>
        <StationeryDialog className="details-trigger" label="Wedding details"
          trigger={<><span className="envelope" aria-hidden="true"><i /></span>Wedding details<ChevronRight size={14} /></>}>
          <section className="invitation">
            <div className="album-date"><Sprig />{formatDate(date)}<Sprig /></div>
            <h2>{names}</h2>
            {theme?.ceremonyLocation && <div><h3>Ceremony · {theme.ceremonyTime}</h3><p>{theme.ceremonyLocation}</p></div>}
            {theme?.receptionLocation && <div><h3>Reception · {theme.receptionTime}</h3><p>{theme.receptionLocation}</p></div>}
            <div>
              <h3>{theme?.name || gardenTheme.name}</h3>
              {isWedding && <p>Formal or semi-formal attire in soft pastels</p>}
              <ul className="swatches" aria-label="Wedding colors">
                {Object.entries(pastels).map(([name, color]) =>
                  <li key={name} style={{ backgroundColor: color }} title={name}><span className="sr-only">{name}</span></li>)}
              </ul>
            </div>
            {home && <footer><Link href="/create" prefetch={false}>Create event</Link><Link href={`/admin/${event.id}`} prefetch={false}>Host dashboard</Link></footer>}
          </section>
        </StationeryDialog>
      </main>
    </FloralFrame>
  );
}
