import React from "react";
import { Loader2, CheckCircle2, Sparkles } from "lucide-react";

interface UploadProgressProps {
  progress: number; // 0 to 100
  statusText?: string;
  isComplete?: boolean;
}

export function UploadProgress({
  progress,
  statusText = "Preserving your memory...",
  isComplete = false,
}: UploadProgressProps) {
  return (
    <div className="w-full max-w-xs mx-auto flex flex-col items-center gap-3 p-4 bg-paper/95 backdrop-blur-md rounded-2xl border border-pale shadow-lg">
      <div className="flex items-center gap-2 text-forest font-serif text-sm">
        {isComplete ? (
          <CheckCircle2 className="h-5 w-5 text-deep animate-bounce" />
        ) : (
          <Loader2 className="h-4 w-4 animate-spin text-deep" />
        )}
        <span>{statusText}</span>
      </div>

      {/* Progress Bar Container */}
      <div className="w-full h-2 bg-pale rounded-full overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-sage via-deep to-olive transition-all duration-300 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="flex justify-between w-full text-[11px] text-muted font-sans">
        <span>{isComplete ? "Uploaded" : "Optimizing & Uploading"}</span>
        <span>{Math.round(progress)}%</span>
      </div>

      {isComplete && (
        <div className="flex items-center gap-1.5 text-xs text-deep font-medium pt-1">
          <Sparkles className="h-3.5 w-3.5" />
          <span>Added to the live wedding gallery!</span>
        </div>
      )}
    </div>
  );
}
