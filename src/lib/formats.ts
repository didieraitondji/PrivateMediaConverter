export type MediaKind = "image" | "audio" | "video";

export type OutputFormat = {
  id: string;
  label: string;
  mime: string;
};

const IMAGE_INPUT = ["jpg", "jpeg", "png", "webp", "gif", "bmp", "tiff", "tif", "ico", "avif", "svg"];
const AUDIO_INPUT = ["mp3", "wav", "ogg", "oga", "aac", "flac", "m4a", "opus", "wma", "aiff", "aif"];
const VIDEO_INPUT = ["mp4", "webm", "avi", "mov", "mkv", "mpeg", "mpg", "wmv", "ogv", "m4v", "3gp"];

export const IMAGE_OUTPUTS: OutputFormat[] = [
  { id: "jpg", label: "JPG", mime: "image/jpeg" },
  { id: "png", label: "PNG", mime: "image/png" },
  { id: "webp", label: "WebP", mime: "image/webp" },
  { id: "gif", label: "GIF", mime: "image/gif" },
  { id: "bmp", label: "BMP", mime: "image/bmp" },
  { id: "tiff", label: "TIFF", mime: "image/tiff" },
];

export const AUDIO_OUTPUTS: OutputFormat[] = [
  { id: "mp3", label: "MP3", mime: "audio/mpeg" },
  { id: "wav", label: "WAV", mime: "audio/wav" },
  { id: "ogg", label: "OGG", mime: "audio/ogg" },
  { id: "m4a", label: "M4A", mime: "audio/mp4" },
  { id: "flac", label: "FLAC", mime: "audio/flac" },
  { id: "opus", label: "Opus", mime: "audio/opus" },
];

export const VIDEO_OUTPUTS: OutputFormat[] = [
  { id: "mp4", label: "MP4", mime: "video/mp4" },
  { id: "webm", label: "WebM", mime: "video/webm" },
  { id: "avi", label: "AVI", mime: "video/x-msvideo" },
  { id: "mov", label: "MOV", mime: "video/quicktime" },
  { id: "mkv", label: "MKV", mime: "video/x-matroska" },
];

const MIME_TO_KIND: Record<string, MediaKind> = {
  "image/": "image",
  "audio/": "audio",
  "video/": "video",
};

export function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split(".");
  return parts.length > 1 ? parts.at(-1) ?? "" : "";
}

export function detectKind(file: File): MediaKind | null {
  const mime = file.type.toLowerCase();
  for (const [prefix, kind] of Object.entries(MIME_TO_KIND)) {
    if (mime.startsWith(prefix)) return kind;
  }

  const ext = getExtension(file.name);
  if (IMAGE_INPUT.includes(ext)) return "image";
  if (AUDIO_INPUT.includes(ext)) return "audio";
  if (VIDEO_INPUT.includes(ext)) return "video";
  return null;
}

const FORMAT_ALIASES: Record<string, string> = {
  jpeg: "jpg",
  tif: "tiff",
  oga: "ogg",
  aif: "aiff",
  mpg: "mpeg",
  m4v: "mp4",
};

export function canonicalFormat(ext: string): string {
  return FORMAT_ALIASES[ext] ?? ext;
}

export function outputsFor(kind: MediaKind): OutputFormat[] {
  if (kind === "image") return IMAGE_OUTPUTS;
  if (kind === "audio") return AUDIO_OUTPUTS;
  return VIDEO_OUTPUTS;
}

export function outputsExceptSource(kind: MediaKind, sourceExt: string): OutputFormat[] {
  const source = canonicalFormat(sourceExt);
  return outputsFor(kind).filter((item) => canonicalFormat(item.id) !== source);
}

export function acceptAttribute(): string {
  const exts = [...IMAGE_INPUT, ...AUDIO_INPUT, ...VIDEO_INPUT].map((ext) => `.${ext}`);
  return [...exts, "image/*", "audio/*", "video/*"].join(",");
}

export function kindLabel(kind: MediaKind): string {
  if (kind === "image") return "Image";
  if (kind === "audio") return "Audio";
  return "Vidéo";
}

export function ffmpegArgs(inputName: string, outputName: string, outExt: string): string[] {
  const base = ["-i", inputName, "-y"];

  switch (outExt) {
    case "jpg":
    case "jpeg":
      return [...base, "-q:v", "3", outputName];
    case "webp":
      return [...base, "-quality", "85", outputName];
    case "png":
    case "bmp":
    case "tiff":
    case "gif":
      return [...base, outputName];
    case "mp3":
      return [...base, "-codec:a", "libmp3lame", "-q:a", "2", outputName];
    case "wav":
      return [...base, "-codec:a", "pcm_s16le", outputName];
    case "ogg":
      return [...base, "-codec:a", "libvorbis", "-q:a", "5", outputName];
    case "m4a":
      return [...base, "-codec:a", "aac", "-b:a", "192k", outputName];
    case "flac":
      return [...base, "-codec:a", "flac", outputName];
    case "opus":
      return [...base, "-codec:a", "libopus", "-b:a", "128k", outputName];
    case "mp4":
      return [...base, "-preset", "ultrafast", "-movflags", "+faststart", outputName];
    case "webm":
    case "avi":
    case "mov":
    case "mkv":
      return [...base, "-preset", "ultrafast", outputName];
    default:
      return [...base, outputName];
  }
}
