import type { MediaKind } from "./formats";

const WASM_HEAP_BUDGET = Math.floor((2 * 1024 * 1024 * 1024) / 3);

const DESKTOP_CAPS: Record<MediaKind, number> = {
  image: 80 * 1024 * 1024,
  audio: 200 * 1024 * 1024,
  video: 300 * 1024 * 1024,
};

const MOBILE_CAPS: Record<MediaKind, number> = {
  image: 25 * 1024 * 1024,
  audio: 40 * 1024 * 1024,
  video: 60 * 1024 * 1024,
};

export type MemoryProfile = {
  deviceMemoryGB: number;
  deviceMemoryEstimated: boolean;
  jsHeapLimitBytes: number | null;
  isMobile: boolean;
};

export function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
}

export function readMemoryProfile(): MemoryProfile {
  const isMobile = isMobileDevice();
  const reported = navigator.deviceMemory;
  return {
    deviceMemoryGB: reported ?? (isMobile ? 2 : 4),
    deviceMemoryEstimated: reported == null,
    jsHeapLimitBytes: performance.memory?.jsHeapSizeLimit ?? null,
    isMobile,
  };
}

export function getMaxFileSizeBytes(kind: MediaKind, profile = readMemoryProfile()): number {
  const caps = profile.isMobile ? MOBILE_CAPS : DESKTOP_CAPS;
  const deviceBudget = profile.deviceMemoryGB * 1024 ** 3 * 0.1;
  const heapBudget = profile.jsHeapLimitBytes ? profile.jsHeapLimitBytes / 3 : Number.POSITIVE_INFINITY;
  const floor = profile.isMobile ? 8 * 1024 * 1024 : 12 * 1024 * 1024;
  const limit = Math.min(deviceBudget, heapBudget, WASM_HEAP_BUDGET, caps[kind]);
  return Math.max(Math.floor(limit), floor);
}

export function getGlobalCeiling(profile = readMemoryProfile()): number {
  return Math.max(
    getMaxFileSizeBytes("image", profile),
    getMaxFileSizeBytes("audio", profile),
    getMaxFileSizeBytes("video", profile),
  );
}
