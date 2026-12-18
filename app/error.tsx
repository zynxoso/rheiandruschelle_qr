"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { RotateCcw, Home, AlertCircle } from "lucide-react";
import { FloralFrame } from "@/components/FloralDecoration";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Wedding Moments App Error:", error);
  }, [error]);

  return (
    <FloralFrame showCorners={true}>
      <div className="flex min-h-screen flex-col items-center justify-center p-6 text-center text-forest">
        <div className="max-w-md w-full rounded-3xl bg-paper p-8 border border-pale shadow-xl flex flex-col items-center">
          <AlertCircle className="h-8 w-8 text-deep mb-3" aria-hidden="true" />

          <h1 className="font-serif text-2xl sm:text-3xl text-forest font-normal">
            This page could not load
          </h1>

          <p className="font-serif italic text-base text-muted mt-2 leading-relaxed">
            Try reloading the page or return to the wedding album.
          </p>

          <div className="flex flex-col sm:flex-row items-center gap-3 w-full mt-6">
            <button
              type="button"
              onClick={() => reset()}
              className="flex items-center justify-center gap-2 w-full min-h-11 py-3 px-5 rounded-full bg-deep text-white font-semibold text-sm hover:bg-forest active:scale-95 transition-colors"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Try again</span>
            </button>

            <Link
              href="/"
              className="flex items-center justify-center gap-2 w-full min-h-11 py-3 px-5 rounded-full border border-pale bg-white text-forest font-semibold text-sm hover:bg-ivory active:scale-95 transition-colors"
            >
              <Home className="h-4 w-4 text-muted" aria-hidden="true" />
              <span>Back to album</span>
            </Link>
          </div>
        </div>
      </div>
    </FloralFrame>
  );
}
