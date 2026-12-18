import React from "react";
import { Loader2, CheckCircle2 } from "lucide-react";

interface UploadProgressProps {
  progress: number; // 0 to 100
  statusText?: string;
  isComplete?: boolean;
}

export function UploadProgress({
  progress,
  statusText = "Saving photo...",
  isComplete = false,
}: UploadProgressProps) {
  const clamped = Math.max(0, Math.min(100, progress));

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full max-w-xs mx-auto flex flex-col items-center gap-3 p-4 bg-paper rounded-2xl border border-pale shadow-lg"
    >
      <div className="flex items-center gap-2 text-forest font-serif text-base">
        {isComplete ? (
          <CheckCircle2 className="h-5 w-5 text-deep" aria-hidden="true" />
        ) : (
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none text-deep" aria-hidden="true" />
        )}
        <span>{statusText}</span>
      </div>

      {/* Progress Bar Container */}
      <div className="w-full h-2 bg-pale rounded-full overflow-hidden">
        <div
          className="h-full w-full origin-left bg-deep transition-transform duration-300 ease-out motion-reduce:transition-none"
          style={{ transform: `scaleX(${clamped / 100})` }}
        />
      </div>

      <div className="flex justify-between w-full text-xs text-muted font-sans">
        <span>{isComplete ? "Saved to gallery" : "Optimizing and uploading"}</span>
        <span className="tabular-nums">{Math.round(clamped)}%</span>
      </div>
    </div>
  );
}
