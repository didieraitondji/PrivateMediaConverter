import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";
import { ffmpegArgs, getExtension } from "./formats";

type LoadProgress = {
  phase: "download" | "init";
  ratio: number;
};

type ConvertProgress = {
  phase: "engine" | "write" | "convert" | "read";
  ratio: number;
};

let ffmpeg: FFmpeg | null = null;
let loading: Promise<FFmpeg> | null = null;

async function blobFromResponse(
  response: Response,
  onRatio: (ratio: number) => void,
): Promise<Blob> {
  const total = Number(response.headers.get("content-length") ?? 0);
  if (!response.body) return response.blob();

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      if (total > 0) onRatio(Math.min(received / total, 1));
    }
  }

  onRatio(1);
  return new Blob(chunks);
}

async function loadFfmpeg(onProgress?: (progress: LoadProgress) => void): Promise<FFmpeg> {
  if (ffmpeg?.loaded) return ffmpeg;
  if (loading) return loading;

  loading = (async () => {
    const instance = new FFmpeg();
    const bases = [
      "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm",
      "https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm",
    ];

    let wasmResponse: Response | null = null;
    let chosenBase = bases[0];
    onProgress?.({ phase: "download", ratio: 0 });
    for (const base of bases) {
      try {
        const response = await fetch(`${base}/ffmpeg-core.wasm`);
        if (response.ok) {
          wasmResponse = response;
          chosenBase = base;
          break;
        }
      } catch {
        // Miroir suivant.
      }
    }
    if (!wasmResponse) {
      throw new Error("Impossible de charger le moteur de conversion.");
    }
    const wasmBlob = await blobFromResponse(wasmResponse, (ratio) => {
      onProgress?.({ phase: "download", ratio });
    });

    onProgress?.({ phase: "init", ratio: 0.15 });
    const coreURL = await toBlobURL(`${chosenBase}/ffmpeg-core.js`, "text/javascript");
    const wasmURL = URL.createObjectURL(wasmBlob);

    await instance.load({ coreURL, wasmURL });
    URL.revokeObjectURL(wasmURL);
    onProgress?.({ phase: "init", ratio: 1 });

    ffmpeg = instance;
    return instance;
  })().catch((error) => {
    loading = null;
    throw error;
  });

  return loading;
}

function toUint8Array(data: Uint8Array | string): Uint8Array {
  if (typeof data === "string") return new TextEncoder().encode(data);
  return data;
}

export async function convertMediaFile(
  file: File,
  outputExt: string,
  mime: string,
  onProgress?: (progress: ConvertProgress) => void,
): Promise<Blob> {
  const instance = await loadFfmpeg((progress) => {
    const ratio = progress.phase === "download" ? progress.ratio * 0.7 : 0.7 + progress.ratio * 0.3;
    onProgress?.({ phase: "engine", ratio });
  });

  const inputExt = getExtension(file.name) || "bin";
  const inputName = `input.${inputExt}`;
  const outputName = `output.${outputExt}`;

  onProgress?.({ phase: "write", ratio: 0 });
  await instance.writeFile(inputName, await fetchFile(file));
  onProgress?.({ phase: "write", ratio: 1 });

  const onFfmpegProgress = ({ progress }: { progress: number }) => {
    onProgress?.({ phase: "convert", ratio: Math.max(0, Math.min(progress, 1)) });
  };
  instance.on("progress", onFfmpegProgress);

  try {
    onProgress?.({ phase: "convert", ratio: 0 });
    const code = await instance.exec(ffmpegArgs(inputName, outputName, outputExt));
    if (code !== 0) {
      throw new Error("La conversion a échoué. Essayez un autre format de sortie.");
    }

    onProgress?.({ phase: "read", ratio: 0.5 });
    const output = await instance.readFile(outputName);
    onProgress?.({ phase: "read", ratio: 1 });
    const copy = toUint8Array(output).slice();
    return new Blob([copy.buffer], { type: mime });
  } finally {
    instance.off("progress", onFfmpegProgress);
    await instance.deleteFile(inputName).catch(() => undefined);
    await instance.deleteFile(outputName).catch(() => undefined);
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
