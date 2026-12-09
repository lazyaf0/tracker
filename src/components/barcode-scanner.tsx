import type { IScannerControls } from "@zxing/browser";
import { CameraOff, ImagePlus, Loader2, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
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
  const fileRef = useRef<HTMLInputElement>(null);
  const onDetectedRef = useRef(onDetected);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ScannerState>("starting");
  const [message, setMessage] = useState("Waiting for camera permission…");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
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
        async function openCamera(deviceId?: string) {
          return navigator.mediaDevices.getUserMedia({
            audio: false,
            video: deviceId
              ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
              : { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
          });
        }

        // Ask for the environment camera first. On phones with several rear
        // lenses this can still land on the ultra-wide, so enumerate the
        // labels and switch to the normal rear camera when we can identify it.
        stream = await openCamera();
        if (cancelled) {
          stopStream();
          return;
        }

        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const cameras = devices.filter((device) => device.kind === "videoinput" && device.deviceId);
          const rearCameras = cameras.filter((device) => /back|rear|environment/i.test(device.label));
          const standardRear = rearCameras.filter(
            (device) => !/ultra[\s-]?wide|wide[\s-]?angle|telephoto|macro|depth|front|selfie/i.test(device.label)
          );
          const mainCamera =
            standardRear.find((device) => /camera2?\s*0|camera\s*0|main/i.test(device.label)) ??
            standardRear[0] ??
            rearCameras[0];
          if (mainCamera?.deviceId) {
            const preferred = await openCamera(mainCamera.deviceId);
            stream.getTracks().forEach((track) => track.stop());
            stream = preferred;
          }
        } catch {
          // Device labels vary by browser. The environment camera is still a
          // valid fallback when enumeration is unavailable.
        }

        if (cancelled) {
          stopStream();
          return;
        }

        const track = stream.getVideoTracks()[0];
        if (track) {
          try {
            const capabilities = (track.getCapabilities?.() ?? {}) as unknown as {
              focusMode?: string[];
              exposureMode?: string[];
              zoom?: { min: number; max: number };
            };
            const advanced: MediaTrackConstraintSet[] = [];
            if (capabilities.focusMode?.includes("continuous")) advanced.push({ focusMode: "continuous" } as MediaTrackConstraintSet);
            if (capabilities.exposureMode?.includes("continuous")) advanced.push({ exposureMode: "continuous" } as MediaTrackConstraintSet);
            if (capabilities.zoom) {
              advanced.push({ zoom: Math.min(Math.max(capabilities.zoom.min, 1), capabilities.zoom.max) } as MediaTrackConstraintSet);
            }
            if (advanced.length) await track.applyConstraints({ advanced });
          } catch {
            // Continuous autofocus/zoom is not exposed by every camera/browser.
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

  async function scanFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setUploadError("");
    const url = URL.createObjectURL(file);
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const result = await new BrowserMultiFormatReader().decodeFromImageUrl(url);
      onDetectedRef.current(result.getText());
    } catch {
      setUploadError("No barcode was found in that photo. Try a closer, sharper picture.");
    } finally {
      URL.revokeObjectURL(url);
      setUploading(false);
    }
  }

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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">
          {state === "scanning" ? message : "Camera not working? Use a photo instead."}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
          {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />}
          {uploading ? "Reading photo…" : "Upload barcode photo"}
        </Button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={scanFile} />
      </div>
      {uploadError && <p className="text-[11px] text-destructive">{uploadError}</p>}
    </div>
  );
}
