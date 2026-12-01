import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Eye,
  Navigation,
  RefreshCw,
  Upload,
  Users,
} from 'lucide-react';
import type { FeedEvent, VisionCrowdScan } from '../types/operations';
import { HoloCard3D } from './HoloCard3D';

interface VisionCrowdViewProps {
  event: FeedEvent;
  onRunVisionScan: (payload: {
    eventId: string;
    zoneName: string;
    imageDataUrl: string;
  }) => void;
  isScanning: boolean;
  streamConnected: boolean;
}

const MONITORED_ZONES = [
  'Gate B12 Kiosk',
  'Track 4 Platform',
  'Security Checkpoint North',
  'Transfer Desk C',
] as const;

export const VisionCrowdView: React.FC<VisionCrowdViewProps> = ({
  event,
  onRunVisionScan,
  isScanning,
  streamConnected,
}) => {
  const [zoneName, setZoneName] = useState<string>(MONITORED_ZONES[0]);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [autoMonitor, setAutoMonitor] = useState<boolean>(false);
  const [lastCapturedPreview, setLastCapturedPreview] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const scans: VisionCrowdScan[] = event.visionScans ?? [];
  const latestScan = scans[0] ?? null;

  const stopWebcam = useCallback(() => {
    setAutoMonitor(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startWebcam = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Camera capture is unavailable in this browser context. Upload a terminal snapshot image instead.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setCameraError(
        'Webcam access was denied or no physical camera was detected. Grant camera permission or upload an image frame below.'
      );
      setCameraActive(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      stopWebcam();
    };
  }, [stopWebcam]);

  const captureAndAnalyze = useCallback(() => {
    if (!videoRef.current || !canvasRef.current || !cameraActive || !streamConnected || isScanning) {
      return;
    }
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const w = video.videoWidth || 640;
    const h = video.videoHeight || 480;
    const scale = Math.min(1, 640 / w);
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    setLastCapturedPreview(dataUrl);
    onRunVisionScan({
      eventId: event.id,
      zoneName,
      imageDataUrl: dataUrl,
    });
  }, [cameraActive, streamConnected, isScanning, onRunVisionScan, event.id, zoneName]);

  useEffect(() => {
    if (!autoMonitor || !cameraActive || !streamConnected) return;
    const timer = window.setInterval(() => {
      captureAndAnalyze();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [autoMonitor, cameraActive, streamConnected, captureAndAnalyze]);

  const handleUploadFrame = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset so choosing the same photo again (e.g. for another zone) fires onChange again.
    e.target.value = '';
    if (!file || !streamConnected || isScanning) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const scale = Math.min(1, 640 / img.width);
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const jpegUrl = canvas.toDataURL('image/jpeg', 0.82);
        setLastCapturedPreview(jpegUrl);
        onRunVisionScan({
          eventId: event.id,
          zoneName,
          imageDataUrl: jpegUrl,
        });
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
          06. Vision Crowd Density & Passenger Rerouting Agent
        </h1>
        <p className="mt-1 text-sm text-slate-400 max-w-2xl">
          Connect your live webcam feed (or upload a terminal camera frame) to analyze queue density in real time and issue concourse diversion directives.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live Webcam Feed & Capture Controls */}
        <div className="lg:col-span-6">
          <HoloCard3D intensity="subtle" className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-50/10">
            <select
              aria-label="Monitored Zone"
              value={zoneName}
              onChange={(e) => setZoneName(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-white/40 border border-slate-50/15 rounded-md text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
            >
              {MONITORED_ZONES.map((z) => (
                <option key={z} value={z} className="bg-slate-900">
                  Camera Feed · {z}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2">
              {!cameraActive ? (
                <button
                  type="button"
                  onClick={startWebcam}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold gloss-primary text-white rounded-md whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Start Webcam</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopWebcam}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium gloss-secondary text-rose-300 rounded-md whitespace-nowrap"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  <span>Stop Webcam</span>
                </button>
              )}

              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium gloss-secondary text-slate-200 rounded-md cursor-pointer whitespace-nowrap">
                <Upload className="w-3.5 h-3.5 text-sky-400" />
                <span>Upload Frame</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleUploadFrame}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="relative aspect-video rounded-lg overflow-hidden bg-white/60 border border-slate-50/10 flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
            />
            {!cameraActive && lastCapturedPreview && (
              <img
                src={lastCapturedPreview}
                alt="Last analyzed camera frame"
                className="w-full h-full object-cover"
              />
            )}
            {!cameraActive && !lastCapturedPreview && (
              <div className="text-center p-6 space-y-2">
                <Camera className="w-8 h-8 text-slate-500 mx-auto" />
                <div className="text-xs text-slate-300 font-medium">
                  Webcam Feed Inactive
                </div>
                <div className="text-[11px] text-slate-400 max-w-xs">
                  Click Start Webcam to stream live video from your device camera, or upload a terminal photo frame.
                </div>
              </div>
            )}

            {isScanning && (
              <div className="absolute inset-0 bg-sky-500/10 border-2 border-sky-400/50 pointer-events-none flex items-end p-3">
                <span className="text-xs font-mono text-sky-200 bg-white/70 px-2 py-1 rounded">
                  Analyzing queue density...
                </span>
              </div>
            )}
          </div>

          <canvas ref={canvasRef} className="hidden" />

          {cameraError && (
            <div className="text-xs text-amber-300 bg-amber-950/35 border border-amber-400/25 rounded-md px-3 py-2">
              {cameraError}
            </div>
          )}

          <div className="pt-2 border-t border-slate-50/10 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoMonitor}
                disabled={!cameraActive || !streamConnected}
                onChange={(e) => setAutoMonitor(e.target.checked)}
                className="h-4 w-4 rounded border-slate-50/25 bg-white/40 text-sky-500"
              />
              <span>Auto-poll webcam every 5s</span>
            </label>

            <button
              type="button"
              onClick={captureAndAnalyze}
              disabled={!cameraActive || !streamConnected || isScanning}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold gloss-primary text-white rounded-md disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {isScanning ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
              <span>{isScanning ? 'Scanning Crowd...' : 'Capture & Estimate Crowd'}</span>
            </button>
          </div>
          </HoloCard3D>
        </div>

        {/* Right: Latest Crowd Reroute Assessment */}
        <div className="lg:col-span-6 space-y-5">
          {latestScan ? (
            <HoloCard3D intensity="normal" className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-50/10">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-sky-400" />
                  <h2 className="text-sm font-semibold text-slate-50">
                    Latest Queue & Reroute Assessment · {latestScan.zoneName}
                  </h2>
                  {/* Which engine produced the numbers: real image analysis vs. the offline
                      estimate (file-size heuristic) used when the vision model is unreachable. */}
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                      latestScan.analyzerSource === 'Autonomous Vision Engine'
                        ? 'border-emerald-400/40 text-emerald-400'
                        : 'border-amber-400/40 text-amber-400'
                    }`}
                    title={
                      latestScan.analyzerSource === 'Autonomous Vision Engine'
                        ? 'Counted from the image by the AI vision model'
                        : 'AI vision unavailable: rough estimate from image data, not a real people count'
                    }
                  >
                    {latestScan.analyzerSource === 'Autonomous Vision Engine' ? 'AI vision' : 'Offline estimate'}
                  </span>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    latestScan.congestionLevel === 'Critical'
                      ? 'text-rose-400'
                      : latestScan.congestionLevel === 'Crowded'
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {latestScan.congestionLevel}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-4 text-xs">
                <div className="tile-3d p-3 rounded-lg">
                  <div className="text-slate-400">Est. Headcount</div>
                  <div className="mt-1 text-lg font-mono font-semibold text-slate-50 tabular-nums">
                    ~{latestScan.estimatedHeadcount} pax
                  </div>
                </div>
                <div className="tile-3d p-3 rounded-lg">
                  <div className="text-slate-400">Queue Density</div>
                  <div className="mt-1 text-lg font-mono font-semibold text-sky-300 tabular-nums">
                    {latestScan.densityPct}%
                  </div>
                </div>
                <div className="tile-3d p-3 rounded-lg">
                  <div className="text-slate-400">Est. Wait Time</div>
                  <div className="mt-1 text-lg font-mono font-semibold text-amber-300 tabular-nums">
                    {latestScan.queueWaitMin} min
                  </div>
                </div>
              </div>

              <div className="tile-3d p-3.5 rounded-lg bg-sky-950/30 border-sky-400/25 space-y-1.5 text-xs">
                <div className="flex items-center gap-2 font-semibold text-sky-300">
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Passenger Reroute Directive: {latestScan.signageDirective}</span>
                </div>
                <div className="text-slate-200 leading-relaxed">{latestScan.reroutePlan}</div>
                <div className="text-[11px] text-emerald-400 pt-1">
                  Alternate Zone: {latestScan.alternateZone} · Est. -{latestScan.waitReductionMin} min wait reduction
                </div>
              </div>

              <div className="text-[11px] text-slate-400">
                {latestScan.observations}
              </div>
            </HoloCard3D>
          ) : (
            <HoloCard3D intensity="normal" className="p-8 text-center text-xs text-slate-400">
              Start your webcam or upload a frame on the left to generate a live crowd density estimate and concourse reroute directive.
            </HoloCard3D>
          )}
        </div>
      </div>

      {/* Vision Scan History */}
      <HoloCard3D intensity="subtle" className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-50/10 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-50">
            Camera Queue & Reroute Log ({scans.length})
          </h2>
          <span className="text-xs text-slate-400">Event {event.id}</span>
        </div>

        {scans.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No camera scans recorded yet for {event.id}. Start your webcam or upload a frame above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-50/10 bg-white/25 text-xs font-medium text-slate-400">
                  <th className="py-2.5 px-4 whitespace-nowrap">Zone & Time</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Crowd Estimate</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Congestion</th>
                  <th className="py-2.5 px-3">Reroute Directive & Alternate Zone</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50/[0.06] text-xs">
                {scans.map((sc) => (
                  <tr key={sc.id} className="hover:bg-slate-50/[0.03]">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-100">{sc.zoneName}</div>
                      <div className="font-mono text-slate-400">{sc.createdAt}</div>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-200 whitespace-nowrap tabular-nums">
                      ~{sc.estimatedHeadcount} pax · {sc.densityPct}% ({sc.queueWaitMin}m)
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          sc.congestionLevel === 'Critical'
                            ? 'text-rose-400'
                            : sc.congestionLevel === 'Crowded'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                        }`}
                      >
                        {sc.congestionLevel}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-300 max-w-md">
                      <div className="font-medium text-sky-300">{sc.signageDirective}</div>
                      <div className="text-slate-400 mt-0.5">{sc.alternateZone}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </HoloCard3D>
    </div>
  );
};
