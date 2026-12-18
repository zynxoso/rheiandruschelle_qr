"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import { pastels, wedding } from "@/lib/brand";
import Link from "next/link";
import {
  RefreshCw,
  ArrowLeft,
  AlertCircle,
  ImageUp,
  RotateCcw,
  UploadCloud,
  CheckCircle2,
  Images,
  Camera as CameraIcon,
  Play,
  Loader2,
} from "lucide-react";
import confetti from "canvas-confetti";
import { CaptureButton } from "@/components/CaptureButton";
import { UploadProgress } from "@/components/UploadProgress";
import { compressImage } from "@/lib/image/compress";
import { createClient, getOrCreateGuestSession } from "@/lib/supabase/client";

interface CameraProps {
  eventId: string;
  eventCode: string;
  coupleNames?: string;
  onPhotoUploaded?: (photoId: string) => void;
}

type CameraStatus = "starting" | "live" | "needs-tap" | "error";

function stopMediaStream(stream: MediaStream | null) {
  if (!stream) return;
  stream.getTracks().forEach((track) => track.stop());
}

function hasLiveVideoTrack(stream: MediaStream | null): boolean {
  if (!stream || !stream.active) return false;
  return stream.getVideoTracks().some((track) => track.readyState === "live");
}

function waitForVideoFrame(video: HTMLVideoElement, timeoutMs: number): Promise<boolean> {
  if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener("loadedmetadata", check);
      video.removeEventListener("loadeddata", check);
      video.removeEventListener("canplay", check);
      video.removeEventListener("playing", check);
      resolve(ok);
    };

    const check = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0 && video.readyState >= 2) {
        finish(true);
      }
    };

    const timer = window.setTimeout(() => {
      finish(video.videoWidth > 0 && video.videoHeight > 0);
    }, timeoutMs);

    video.addEventListener("loadedmetadata", check);
    video.addEventListener("loadeddata", check);
    video.addEventListener("canplay", check);
    video.addEventListener("playing", check);
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.92): Promise<Blob | null> {
  return new Promise((resolve) => {
    const fallbackFromDataUrl = () => {
      try {
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        const commaIndex = dataUrl.indexOf(",");
        if (commaIndex === -1) return null;
        const binary = atob(dataUrl.slice(commaIndex + 1));
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        return new Blob([bytes], { type: "image/jpeg" });
      } catch {
        return null;
      }
    };

    if (typeof canvas.toBlob !== "function") {
      resolve(fallbackFromDataUrl());
      return;
    }

    canvas.toBlob(
      (blob) => {
        resolve(blob ?? fallbackFromDataUrl());
      },
      "image/jpeg",
      quality
    );
  });
}

export function Camera({
  eventId,
  eventCode,
  coupleNames = wedding.name,
  onPhotoUploaded,
}: CameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>("starting");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");

  // Captured snapshot state (overlay mode)
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [isCapturing, setIsCapturing] = useState(false);

  // Uploading state
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Session stats
  const [uploadedCount, setUploadedCount] = useState(0);
  const [showSuccessToast, setShowSuccessToast] = useState(false);

  // Stop active camera stream and detach from video element
  const stopStream = useCallback(() => {
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Ensure video element is attached and playing
  const attachAndPlayStream = useCallback(async (stream: MediaStream) => {
    const video = videoRef.current;
    if (!video) return { ok: false as const, reason: "no-video" as const };

    video.setAttribute("playsinline", "true");
    video.setAttribute("webkit-playsinline", "true");
    video.setAttribute("muted", "true");
    video.playsInline = true;
    video.muted = true;
    video.defaultMuted = true;
    video.autoplay = true;

    if (video.srcObject !== stream) {
      video.srcObject = stream;
    }

    try {
      await video.play();
    } catch (playErr: unknown) {
      const name = playErr instanceof DOMException ? playErr.name : "";
      if (name === "NotAllowedError") {
        return { ok: false as const, reason: "autoplay-blocked" as const };
      }
      // On some mobile browsers, play() throws AbortError before loadedmetadata; retry once after metadata loads
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 1200);
        const onReady = () => {
          window.clearTimeout(timer);
          video.removeEventListener("loadedmetadata", onReady);
          resolve();
        };
        if (video.readyState >= 1) {
          window.clearTimeout(timer);
          resolve();
        } else {
          video.addEventListener("loadedmetadata", onReady, { once: true });
        }
      });

      try {
        await video.play();
      } catch (retryErr: unknown) {
        const retryName = retryErr instanceof DOMException ? retryErr.name : "";
        if (retryName === "NotAllowedError") {
          return { ok: false as const, reason: "autoplay-blocked" as const };
        }
      }
    }

    const hasFrame = await waitForVideoFrame(video, 2500);
    if (!hasFrame) {
      return { ok: false as const, reason: "no-frame" as const };
    }

    return { ok: true as const };
  }, []);

  // Initialize camera stream with race protection and mobile constraint fallbacks
  const startCamera = useCallback(
    async (targetFacing: "environment" | "user", options?: { forceRestart?: boolean }) => {
      const requestId = ++requestIdRef.current;

      if (!options?.forceRestart && hasLiveVideoTrack(streamRef.current)) {
        const attached = await attachAndPlayStream(streamRef.current!);
        if (requestId !== requestIdRef.current || !mountedRef.current) return;
        if (attached.ok) {
          setCameraStatus("live");
          return;
        }
        if (attached.reason === "autoplay-blocked") {
          setCameraStatus("needs-tap");
          return;
        }
      }

      stopStream();
      setCameraStatus("starting");
      setErrorMessage(null);

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setCameraStatus("error");
        setErrorMessage(
          "Live camera preview requires a secure browser connection. Use your phone camera or choose a photo from your gallery below."
        );
        return;
      }

      const constraintAttempts: MediaStreamConstraints[] = [
        {
          audio: false,
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        },
        {
          audio: false,
          video: { facingMode: { ideal: targetFacing } },
        },
        { audio: false, video: true },
      ];

      let lastError: unknown = null;

      for (let i = 0; i < constraintAttempts.length; i += 1) {
        if (requestId !== requestIdRef.current || !mountedRef.current) return;

        let stream: MediaStream | null = null;
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraintAttempts[i]);
        } catch (err: unknown) {
          lastError = err;
          const errName = err instanceof DOMException ? err.name : "";

          if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
            break;
          }

          if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
            break;
          }

          // Android camera hardware sometimes needs a brief moment to release after a previous stream stops
          if (errName === "NotReadableError" || errName === "AbortError") {
            await new Promise((r) => window.setTimeout(r, 250));
          }
          continue;
        }

        if (requestId !== requestIdRef.current || !mountedRef.current) {
          stopMediaStream(stream);
          return;
        }

        streamRef.current = stream;
        const result = await attachAndPlayStream(stream);

        if (requestId !== requestIdRef.current || !mountedRef.current) {
          stopMediaStream(stream);
          if (streamRef.current === stream) {
            streamRef.current = null;
          }
          return;
        }

        if (result.ok) {
          const videoTrack = stream.getVideoTracks()[0];
          if (videoTrack) {
            videoTrack.onended = () => {
              if (!mountedRef.current || streamRef.current !== stream) return;
              streamRef.current = null;
              if (document.visibilityState === "visible") {
                void startCamera(targetFacing, { forceRestart: true });
              } else {
                setCameraStatus("starting");
              }
            };
          }
          setCameraStatus("live");
          return;
        }

        if (result.reason === "autoplay-blocked") {
          setCameraStatus("needs-tap");
          return;
        }

        // Stream opened without producing video frames; release and try a simpler constraint
        stopStream();
        lastError = new Error("Camera stream produced no video frames.");
      }

      if (requestId !== requestIdRef.current || !mountedRef.current) return;

      console.warn("Camera access error:", lastError);
      setCameraStatus("error");
      const errName = lastError instanceof DOMException ? lastError.name : "";
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        setErrorMessage(
          "Camera permission was denied. Allow camera access in your browser settings, or use your phone camera below."
        );
      } else if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
        setErrorMessage(
          "No camera was detected on this device. You can still upload a photo from your gallery below."
        );
      } else {
        setErrorMessage(
          "Live camera preview could not start on this browser. Tap Open Phone Camera below to snap a photo directly."
        );
      }
    },
    [attachAndPlayStream, stopStream]
  );

  // Tap-to-start handler when mobile browser blocks autoplay
  const handleResumePlayback = useCallback(async () => {
    if (hasLiveVideoTrack(streamRef.current) && videoRef.current) {
      const result = await attachAndPlayStream(streamRef.current!);
      if (result.ok) {
        setCameraStatus("live");
        return;
      }
    }
    void startCamera(facingMode, { forceRestart: true });
  }, [attachAndPlayStream, facingMode, startCamera]);

  // Start camera on mount and whenever facingMode changes; cancel in-flight calls on cleanup
  useEffect(() => {
    mountedRef.current = true;
    void startCamera(facingMode, { forceRestart: true });

    return () => {
      requestIdRef.current += 1;
      stopStream();
    };
  }, [facingMode, startCamera, stopStream]);

  // Track final unmount separately for async guards
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      stopStream();
    };
  }, [stopStream]);

  // Recover automatically when returning from screen lock, app switch, or native picker
  useEffect(() => {
    const handleVisibilityOrReturn = () => {
      if (document.visibilityState !== "visible") return;
      const video = videoRef.current;
      const needsRecovery =
        !hasLiveVideoTrack(streamRef.current) ||
        !video ||
        video.paused ||
        video.videoWidth === 0;

      if (needsRecovery && cameraStatus !== "error") {
        void startCamera(facingMode, { forceRestart: !hasLiveVideoTrack(streamRef.current) });
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrReturn);
    window.addEventListener("pageshow", handleVisibilityOrReturn);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityOrReturn);
      window.removeEventListener("pageshow", handleVisibilityOrReturn);
    };
  }, [cameraStatus, facingMode, startCamera]);

  // Switch between front and rear cameras
  const toggleFacingMode = () => {
    setFacingMode((prev) => (prev === "environment" ? "user" : "environment"));
  };

  // Trigger celebration confetti
  const triggerCelebration = () => {
    try {
      confetti({
        particleCount: 80,
        disableForReducedMotion: true,
        spread: 75,
        origin: { y: 0.6 },
        colors: Object.values(pastels),
      });
    } catch {
      // Confetti is purely decorative
    }
  };

  // Capture current video frame to canvas without stopping the live stream
  const handleCapture = async () => {
    if (isCapturing) return;

    if (cameraStatus === "needs-tap") {
      await handleResumePlayback();
      return;
    }

    const video = videoRef.current;
    if (!video) return;

    if (video.paused && hasLiveVideoTrack(streamRef.current)) {
      await video.play().catch(() => {});
    }

    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      // If the live feed has no frame yet, open the phone's native camera as a reliable fallback
      nativeCameraInputRef.current?.click();
      return;
    }

    setIsCapturing(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      if (facingMode === "user") {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await canvasToJpegBlob(canvas, 0.92);
      if (blob) {
        if (capturedPreviewUrl) {
          URL.revokeObjectURL(capturedPreviewUrl);
        }
        const previewUrl = URL.createObjectURL(blob);
        setCapturedBlob(blob);
        setCapturedPreviewUrl(previewUrl);
        // NOTE: DO NOT call stopStream() here! Keep the live stream active in background!
      }
    } finally {
      setIsCapturing(false);
    }
  };

  // Handle fallback gallery or native phone camera file selection
  const handleFileSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset input value so capturing/selecting consecutive photos with the same filename still triggers onChange
    event.target.value = "";
    if (!file) return;

    if (capturedPreviewUrl) {
      URL.revokeObjectURL(capturedPreviewUrl);
    }
    const previewUrl = URL.createObjectURL(file);
    setCapturedBlob(file);
    setCapturedPreviewUrl(previewUrl);
  };

  // Retake photo action: closes the preview overlay and ensures live video stays playing
  const handleRetake = () => {
    if (capturedPreviewUrl) {
      URL.revokeObjectURL(capturedPreviewUrl);
    }
    setCapturedBlob(null);
    setCapturedPreviewUrl(null);
    setCaption("");
    setUploadError(null);

    if (videoRef.current && hasLiveVideoTrack(streamRef.current) && videoRef.current.paused) {
      void videoRef.current.play().catch(() => {});
    }
  };

  // Upload photo handler with dual pipeline and auto-reset
  const handleUpload = async () => {
    if (!capturedBlob || isUploading) return;

    setIsUploading(true);
    setUploadError(null);
    setUploadProgress(20);
    setUploadStatus("Compressing photo...");

    try {
      // 1. Client-side Image Compression to WebP
      const compressed = await compressImage(capturedBlob, {
        maxDimension: 1600,
        quality: 0.8,
      });

      setUploadProgress(50);
      setUploadStatus("Saving to wedding gallery...");

      const supabase = createClient();
      const guestId = await getOrCreateGuestSession();
      const photoId = crypto.randomUUID();
      const storagePath = `${eventId}/${photoId}.webp`;

      let uploadedSuccessfully = false;

      // 2. Direct client upload attempt
      const { error: storageError } = await supabase.storage
        .from("wedding-photos")
        .upload(storagePath, compressed.file, {
          contentType: "image/webp",
          cacheControl: "3600",
          upsert: true,
        });

      if (!storageError) {
        const { error: dbError } = await supabase.from("photos").insert({
          id: photoId,
          event_id: eventId,
          guest_id: guestId,
          storage_path: storagePath,
          caption: caption.trim() || null,
          created_at: new Date().toISOString(),
        });

        if (!dbError) {
          uploadedSuccessfully = true;
        }
      }

      // 3. Fallback via server API route if client upload encountered RLS
      if (!uploadedSuccessfully) {
        setUploadStatus("Connecting via server route...");
        const formData = new FormData();
        formData.append("file", compressed.file);
        formData.append("eventId", eventId);
        formData.append("guestId", guestId);
        if (caption.trim()) {
          formData.append("caption", caption.trim());
        }

        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });

        const json = await res.json();
        if (!res.ok || json.error) {
          throw new Error(
            json.error || "Upload failed. Please verify your connection."
          );
        }
      }

      // 4. Success celebration
      setUploadProgress(100);
      setUploadStatus("Added to gallery!");
      triggerCelebration();

      setUploadedCount((prev) => prev + 1);
      setShowSuccessToast(true);

      if (onPhotoUploaded) {
        onPhotoUploaded(photoId);
      }

      // 5. Automatically dismiss preview overlay after 1.2s and return to live camera
      setTimeout(() => {
        handleRetake();
        setIsUploading(false);
      }, 1200);

      // Hide toast after 4s
      setTimeout(() => {
        setShowSuccessToast(false);
      }, 4000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to upload photo.";
      setUploadError(msg);
      setIsUploading(false);
    }
  };

  return (
    <div className="relative flex flex-col h-full w-full bg-black text-white overflow-hidden select-none">
      {/* Hidden file input for gallery picking (select from photo album) */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        onChange={handleFileSelected}
        className="hidden"
      />

      {/* Hidden native mobile camera input fallback */}
      <input
        type="file"
        ref={nativeCameraInputRef}
        accept="image/*"
        capture="environment"
        onChange={handleFileSelected}
        className="hidden"
      />

      {/* Top Wedding Bar */}
      <div className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between p-4 bg-gradient-to-b from-black/80 via-black/40 to-transparent">
        <Link
          href={`/e/${eventCode}`}
          className="flex min-h-11 items-center gap-1.5 rounded-full bg-black/55 px-3.5 py-2 text-xs font-medium text-white hover:bg-black/75 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Home</span>
        </Link>

        {/* Couple Heading */}
        <div className="flex flex-col items-center text-center">
          <h1 className="font-serif text-lg sm:text-xl tracking-wide text-ivory font-normal">
            {coupleNames}
          </h1>
          <span className="text-xs text-pale">
            Guest camera
          </span>
        </div>

        {/* Gallery Link with Upload Counter */}
        <Link
          href={`/e/${eventCode}/gallery`}
          className="flex min-h-11 items-center gap-1.5 rounded-full bg-deep px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-forest transition-colors"
        >
          <Images className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Gallery{uploadedCount > 0 ? ` (${uploadedCount})` : ""}</span>
        </Link>
      </div>

      {/* Success Notification Banner */}
      {showSuccessToast && (
        <div
          role="status"
          aria-live="polite"
          className="absolute top-16 left-4 right-4 z-40 flex items-center justify-center"
        >
          <div className="flex items-center gap-2 rounded-full bg-deep px-4 py-2 text-xs font-semibold text-white shadow-xl">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Photo added. Ready for next shot.</span>
          </div>
        </div>
      )}

      {/* Persistent Live Camera Viewfinder (Always Mounted so videoRef is never null on retry) */}
      <div className="relative flex-1 min-h-0 w-full flex items-center justify-center bg-black overflow-hidden">
        <video
          ref={videoRef}
          playsInline
          autoPlay
          muted
          onLoadedData={() => {
            if (videoRef.current && videoRef.current.videoWidth > 0) {
              setCameraStatus("live");
            }
          }}
          onCanPlay={() => {
            if (videoRef.current && videoRef.current.videoWidth > 0) {
              setCameraStatus("live");
            }
          }}
          onPlaying={() => {
            if (videoRef.current && videoRef.current.videoWidth > 0) {
              setCameraStatus("live");
            }
          }}
          className={`h-full w-full object-cover ${
            facingMode === "user" ? "scale-x-[-1]" : ""
          }`}
        />

        {/* Viewfinder Guides (cleared below the top bar) */}
        {cameraStatus === "live" && (
          <div className="pointer-events-none absolute inset-x-6 top-20 bottom-6 border border-pale/25 rounded-2xl">
            <div className="absolute -top-1 -left-1 w-4 h-4 border-t-2 border-l-2 border-ivory/75" />
            <div className="absolute -top-1 -right-1 w-4 h-4 border-t-2 border-r-2 border-ivory/75" />
            <div className="absolute -bottom-1 -left-1 w-4 h-4 border-b-2 border-l-2 border-ivory/75" />
            <div className="absolute -bottom-1 -right-1 w-4 h-4 border-b-2 border-r-2 border-ivory/75" />
          </div>
        )}

        {/* Starting Camera Overlay */}
        {cameraStatus === "starting" && !capturedPreviewUrl && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center text-center p-6 gap-4 bg-black/85">
            <Loader2 className="h-8 w-8 animate-spin motion-reduce:animate-none text-pale" aria-hidden="true" />
            <div className="flex flex-col gap-1">
              <span className="font-serif text-lg text-ivory">Starting camera…</span>
              <span className="text-xs text-white/75">
                Allow camera access if prompted
              </span>
            </div>
            <button
              type="button"
              onClick={() => nativeCameraInputRef.current?.click()}
              className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full border border-white/25 bg-white/15 px-4 py-2 text-xs font-medium text-white hover:bg-white/25 active:scale-95 transition-colors"
            >
              <CameraIcon className="h-4 w-4" aria-hidden="true" />
              <span>Use Phone Camera Instead</span>
            </button>
          </div>
        )}

        {/* Tap to Resume Overlay (when mobile browser blocks autoplay) */}
        {cameraStatus === "needs-tap" && !capturedPreviewUrl && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center text-center p-6 gap-4 bg-black/80">
            <button
              type="button"
              onClick={() => void handleResumePlayback()}
              className="flex items-center justify-center gap-2 rounded-full bg-deep px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-deep/40 hover:bg-forest active:scale-95 transition"
            >
              <Play className="h-4 w-4" />
              <span>Tap to Start Camera</span>
            </button>
            <button
              type="button"
              onClick={() => nativeCameraInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-medium text-white hover:bg-white/20 active:scale-95 transition"
            >
              <CameraIcon className="h-3.5 w-3.5" />
              <span>Open Phone Camera</span>
            </button>
          </div>
        )}

        {/* Error / Fallback Overlay */}
        {cameraStatus === "error" && !capturedPreviewUrl && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-black p-6">
            <div className="flex flex-col items-center justify-center text-center max-w-sm mx-auto gap-4">
              <div className="h-16 w-16 rounded-full bg-sage/20 flex items-center justify-center text-sage">
                <AlertCircle className="h-8 w-8" />
              </div>

              <div className="flex flex-col gap-1">
                <h3 className="font-serif text-xl text-white">Camera Access Needed</h3>
                <p className="text-xs text-white/70 leading-relaxed">
                  {errorMessage || "Please allow camera access to take moments directly."}
                </p>
              </div>

              <div className="flex flex-col w-full gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => nativeCameraInputRef.current?.click()}
                  className="flex items-center justify-center gap-2 w-full py-3 px-4 rounded-full bg-deep text-white text-sm font-semibold tracking-wide shadow-lg shadow-deep/40 active:scale-95 transition"
                >
                  <CameraIcon className="h-4 w-4" />
                  <span>Open Phone Camera</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-full border border-white/25 bg-white/15 text-white text-xs font-medium hover:bg-white/25 active:scale-95 transition"
                >
                  <ImageUp className="h-4 w-4" />
                  <span>Upload From Gallery</span>
                </button>

                <button
                  type="button"
                  onClick={() => void startCamera(facingMode, { forceRestart: true })}
                  className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-full border border-white/20 bg-white/10 text-white text-xs font-medium hover:bg-white/20 active:scale-95 transition"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Try Live Camera Again</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Captured Photo Preview Overlay (Rendered directly on top without unmounting video) */}
        {capturedPreviewUrl && (
          <div className="absolute inset-0 z-30 flex flex-col bg-[#161c17] text-ivory">
            {/* Overlay Header */}
            <div className="relative z-20 flex shrink-0 items-center justify-between px-4 pt-4 pb-2 border-b border-pale/15">
              <div className="flex flex-col">
                <span className="font-serif text-lg tracking-wide text-ivory">Preview Moment</span>
                <span className="text-xs text-pale">{coupleNames} album</span>
              </div>

              <button
                type="button"
                onClick={handleRetake}
                disabled={isUploading}
                className="min-h-11 rounded-full bg-white/10 border border-pale/25 px-4 py-2 text-xs font-medium text-ivory hover:bg-white/20 transition-colors"
              >
                Cancel
              </button>
            </div>

            {/* Let tall photos shrink into the space above the controls. */}
            <div className="relative min-h-0 flex-1 overflow-hidden p-3 flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={capturedPreviewUrl}
                alt="Captured wedding moment preview"
                className="h-full w-full object-contain rounded-xl"
              />

              {/* Progress Overlay */}
              {isUploading && (
                <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 p-4">
                  <UploadProgress
                    progress={uploadProgress}
                    statusText={uploadStatus}
                    isComplete={uploadProgress === 100}
                  />
                </div>
              )}
            </div>

            {/* Bottom Controls */}
            <div className="relative z-20 flex shrink-0 flex-col gap-3 border-t border-pale/15 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] bg-[#161c17]">
              {/* Caption Input */}
              {!isUploading && (
                <div className="max-w-md mx-auto w-full">
                  <input
                    type="text"
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    aria-label="Photo caption (optional)"
                    placeholder="Add a caption (optional)"
                    maxLength={120}
                    className="w-full select-text rounded-full bg-white/15 border border-white/25 px-4 py-2.5 text-base text-white placeholder-white/65 focus:outline-none focus:ring-2 focus:ring-deep"
                  />
                </div>
              )}

              {/* Error Alert */}
              {uploadError && (
                <div role="alert" className="flex items-start gap-2 max-w-md mx-auto w-full max-h-[20dvh] overflow-y-auto break-words p-3 bg-red-900/85 border border-red-500/50 rounded-xl text-xs text-red-200">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
                  <span>{uploadError}</span>
                </div>
              )}

              {/* Retake or share to the wedding gallery */}
              <div className="flex items-center justify-center gap-3 max-w-md mx-auto w-full">
                <button
                  type="button"
                  onClick={handleRetake}
                  disabled={isUploading}
                  className="flex-1 flex min-h-11 items-center justify-center gap-2 py-3 px-5 rounded-full border border-white/35 bg-white/10 text-white font-medium text-sm transition-colors active:scale-95 disabled:opacity-50 hover:bg-white/20"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Retake</span>
                </button>

                <button
                  type="button"
                  onClick={handleUpload}
                  disabled={isUploading}
                  className="flex-1 flex min-h-11 items-center justify-center gap-2 py-3 px-5 rounded-full bg-deep text-white font-semibold text-sm shadow-lg shadow-deep/40 transition-colors active:scale-95 disabled:opacity-50 hover:bg-forest"
                >
                  <UploadCloud className="h-4 w-4" aria-hidden="true" />
                  <span>{isUploading ? "Sharing…" : "Share"}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Shutter Bar (Visible when not reviewing a photo) */}
      {!capturedPreviewUrl && cameraStatus !== "error" && (
        <div className="relative z-20 flex shrink-0 items-center justify-around px-6 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-black/90 via-black/60 to-transparent">
          {/* File Picker Fallback Button */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Upload existing photo from gallery"
            className="flex min-h-12 min-w-12 flex-col items-center justify-center gap-1 rounded-full p-3 bg-white/15 text-white hover:bg-white/25 active:scale-95 transition-colors"
          >
            <ImageUp className="h-5 w-5" aria-hidden="true" />
            <span className="text-xs">Gallery</span>
          </button>

          {/* Large Shutter Button */}
          <CaptureButton
            onClick={() => void handleCapture()}
            disabled={cameraStatus === "starting"}
            isCapturing={isCapturing}
          />

          {/* Camera Flip (Rear / Front) */}
          <button
            type="button"
            onClick={toggleFacingMode}
            aria-label="Flip camera"
            className="flex min-h-12 min-w-12 flex-col items-center justify-center gap-1 rounded-full p-3 bg-white/15 text-white hover:bg-white/25 active:scale-95 transition-colors"
          >
            <RefreshCw className="h-5 w-5" aria-hidden="true" />
            <span className="text-xs">Flip</span>
          </button>
        </div>
      )}
    </div>
  );
}
