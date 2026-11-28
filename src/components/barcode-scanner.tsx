import type { IScannerControls } from "@zxing/browser";
import { CameraOff, Loader2, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

type ScannerState = "starting" | "scanning" | "error";

function cameraErrorMessage(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
      return "Camera permission was blocked. Allow camera access for this site in your browser settings, then try again.";
    }
    if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
      return "No camera was found on this device.";
    }
    if (error.name === "NotReadableError" || error.name === "TrackStartError") {
      return "The camera is already in use by another app. Close it and try again.";
    }
    if (error.name === "OverconstrainedError" || error.name === "ConstraintNotSatisfiedError") {
      return "This camera cannot provide a suitable video stream.";
    }
  }
  return error instanceof Error ? error.message : "Could not start the camera.";
}

export function BarcodeScanner({ onDetected }: { onDetected: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onDetectedRef = useRef(onDetected);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ScannerState>("starting");
  const [message, setMessage] = useState("Waiting for camera permission…");
  onDetectedRef.current = onDetected;

  useEffect(() => {
    let cancelled = false;
    let controls: IScannerControls | null = null;
    let stream: MediaStream | null = null;
    let detected = false;

    function stopStream() {
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
    }

    async function start() {
      setState("starting");
      setMessage("Waiting for camera permission…");

      if (!window.isSecureContext) {
        setState("error");
        setMessage("Camera scanning needs HTTPS. Open the app on its https:// address and try again.");
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setState("error");
        setMessage("This browser does not support camera access. Enter the barcode number instead.");
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }
        });
        if (cancelled) {
          stopStream();
          return;
        }

        const track = stream.getVideoTracks()[0];
        if (track) {
          try {
            await track.applyConstraints({
              advanced: [{ focusMode: "continuous" } as unknown as MediaTrackConstraintSet]
            });
          } catch {
            // Continuous autofocus is not exposed by every camera/browser.
          }
        }

        const video = videoRef.current;
        if (!video) {
          stopStream();
          setState("error");
          setMessage("The camera preview could not be created. Try again.");
          return;
        }
        video.srcObject = stream;
        try {
          await video.play();
        } catch {
          // Some browsers decode frames even before play() resolves.
        }

        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        if (cancelled) {
          stopStream();
          return;
        }
        const reader = new BrowserMultiFormatReader();
        controls = await reader.decodeFromStream(stream, video, (result) => {
          if (!result || detected) return;
          detected = true;
          controls?.stop();
          stopStream();
          onDetectedRef.current(result.getText());
        });
        if (cancelled) {
          controls.stop();
          stopStream();
          return;
        }
        setState("scanning");
        setMessage("Hold the barcode inside the frame.");
      } catch (error) {
        if (cancelled) return;
        controls?.stop();
        stopStream();
        setState("error");
        setMessage(cameraErrorMessage(error));
      }
    }

    void start();
    return () => {
      cancelled = true;
      controls?.stop();
      stopStream();
    };
  }, [attempt]);

  return (
    <div className="space-y-2.5">
      <div className="relative overflow-hidden rounded-xl border border-border bg-black">
        <video ref={videoRef} className="aspect-[4/3] w-full object-cover" muted playsInline autoPlay />
        {state !== "error" && (
          <>
            <div className="pointer-events-none absolute inset-[16%] rounded-xl border-2 border-primary/80" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-primary/80 shadow-[0_0_12px_2px] shadow-primary/40" />
          </>
        )}
        {state === "starting" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 px-6 text-center text-[12px] text-white">
            <Loader2 className="size-5 animate-spin" />
            <span>{message}</span>
          </div>
        )}
        {state === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/85 px-6 text-center text-white">
            <CameraOff className="size-6 text-white/70" />
            <p className="max-w-xs text-[12px] leading-relaxed">{message}</p>
            <Button type="button" variant="secondary" size="sm" onClick={() => setAttempt((value) => value + 1)}>
              <RefreshCw className="size-3.5" /> Try camera again
            </Button>
          </div>
        )}
      </div>
      {state === "scanning" && <p className="text-center text-[11px] text-muted-foreground">{message}</p>}
    </div>
  );
}
