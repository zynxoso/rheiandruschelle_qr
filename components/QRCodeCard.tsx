"use client";

import { useEffect, useState } from "react";
import { Download, Copy, Check, Printer } from "lucide-react";
import { generateQRCodeDataUrl, getEventGuestUrl } from "@/lib/qr/generate";
import { formatDate, gardenTheme, wedding } from "@/lib/brand";

interface QRCodeCardProps {
  eventCode: string;
  coupleNames?: string;
  weddingDate?: string;
  themeName?: string;
}

export function QRCodeCard({
  eventCode,
  coupleNames = wedding.name,
  weddingDate = formatDate(wedding.event_date),
  themeName = gardenTheme.name,
}: QRCodeCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const guestUrl = getEventGuestUrl(eventCode);

  useEffect(() => {
    generateQRCodeDataUrl(guestUrl, { width: 1000 }).then(setQrDataUrl);
  }, [guestUrl]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(guestUrl);
      setCopied(true);
      setCopyFailed(false);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyFailed(true);
    }
  }

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-5 mx-auto">
      <div id="printable-qr-card" className="relative isolate w-full overflow-hidden rounded-xl bg-ivory border border-pale text-center px-3 pt-8 pb-14">
        <div className="meadow" aria-hidden="true" />
        <p className="text-[10px] uppercase tracking-[.25em] text-deep font-semibold">Our wedding album</p>
        <h2 className="font-serif text-4xl sm:text-5xl text-forest tracking-tight mt-2">{coupleNames}</h2>
        <p className="mt-1 text-xs tracking-widest text-muted">{weddingDate}</p>
        <div className="my-5 mx-auto w-3/5 max-w-56 aspect-square bg-white border border-pale">
          {qrDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qrDataUrl} alt={`QR code for ${coupleNames}’s wedding album`} className="w-full" />
          )}
        </div>
        <p className="font-serif italic text-xl text-forest leading-tight">Scan to share your photos</p>
        <p className="mt-2 text-[10px] uppercase tracking-widest text-deep">{themeName}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2 text-xs font-semibold">
        <a download={`wedding_qr_${eventCode}.png`} href={qrDataUrl || undefined}
          className="inline-flex items-center gap-2 rounded-full px-4 py-3 text-white bg-deep hover:bg-forest">
          <Download size={14}/>Save QR
        </a>
        <button onClick={copyLink} className="flex items-center gap-2 rounded-full border border-pale px-4 py-3 hover:bg-ivory">
          {copied ? <Check size={14}/> : <Copy size={14}/>}{copied ? "Copied" : "Copy link"}
        </button>
        <button onClick={() => window.print()} disabled={!qrDataUrl}
          className="flex items-center gap-2 rounded-full border border-pale px-4 py-3 hover:bg-ivory">
          <Printer size={14}/>Print card
        </button>
      </div>
      {copyFailed && <p className="break-all text-sm select-all">{guestUrl}</p>}
    </div>
  );
}
