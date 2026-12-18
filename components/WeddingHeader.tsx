"use client";

import { useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { QrCode, X } from "lucide-react";
import { wedding, formatDate } from "@/lib/brand";

const QRCodeCard = dynamic(
  () => import("@/components/QRCodeCard").then((mod) => mod.QRCodeCard),
  { ssr: false }
);

export function StationeryDialog({ trigger, label, children, className }: {
  trigger: ReactNode;
  label: string;
  children: ReactNode;
  className: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false);
  return (
    <>
      <button type="button" className={className} aria-label={label} aria-haspopup="dialog"
        onClick={() => { setOpened(true); dialog.current?.showModal(); }}>
        {trigger}
      </button>
      <dialog ref={dialog} aria-label={label} className="stationery-dialog" onClose={() => setOpened(false)}
        onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}>
        <div className="dialog-content">
          <button className="close-dialog" aria-label="Close" onClick={() => dialog.current?.close()}>
            <X size={19} />
          </button>
          {opened && children}
        </div>
      </dialog>
    </>
  );
}

export function WeddingHeader({ eventCode, coupleNames, weddingDate, activeTab = "home" }: {
  eventCode: string;
  coupleNames: string;
  weddingDate: string;
  activeTab?: "home" | "gallery";
}) {
  const [first, second] = coupleNames.split("&").map(name => name.trim()[0]);
  const base = `/e/${eventCode}`;
  return (
    <header className="album-header">
      <Link href={eventCode === wedding.event_code ? "/" : base} className="monogram" aria-label={coupleNames + " home"}>
        {first}{second && <><span>&amp;</span>{second}</>}
      </Link>
      <nav aria-label="Wedding album">
        <Link href={base} aria-current={activeTab === "home" ? "page" : undefined}>Home</Link>
        <Link href={base + "/camera"}>Camera</Link>
        <Link href={base + "/gallery"} aria-current={activeTab === "gallery" ? "page" : undefined}>Gallery</Link>
      </nav>
      <StationeryDialog className="qr-trigger" label="Share QR code"
        trigger={<><QrCode size={17} strokeWidth={1.6} /><span>Share QR</span></>}>
        <QRCodeCard eventCode={eventCode} coupleNames={coupleNames} weddingDate={formatDate(weddingDate)} />
      </StationeryDialog>
    </header>
  );
}
