import React from "react";

interface CaptureButtonProps {
  onClick: () => void;
  disabled?: boolean;
  isCapturing?: boolean;
}

export function CaptureButton({
  onClick,
  disabled = false,
  isCapturing = false,
}: CaptureButtonProps) {
  return (
    <div className="relative flex items-center justify-center">
      {/* Main Shutter Button Frame */}
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || isCapturing}
        aria-label="Capture wedding photo"
        className="group relative flex h-20 w-20 items-center justify-center rounded-full border-4 border-white bg-transparent shadow-xl transition-transform duration-150 active:scale-95 disabled:opacity-50"
      >
        {/* Inner Solid Shutter Core */}
        <div
          className={`h-16 w-16 rounded-full bg-white transition-[transform,background-color] duration-150 group-active:scale-90 group-active:bg-deep ${
            isCapturing ? "scale-75 bg-deep" : ""
          }`}
        />
      </button>
    </div>
  );
}
