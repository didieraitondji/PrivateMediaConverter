import { useEffect, useMemo, useRef, useState } from "react";
import { convertMediaFile, downloadBlob } from "./lib/converter";
import { formatBytes } from "./lib/formatBytes";
import {
  acceptAttribute,
  detectKind,
  getExtension,
  kindLabel,
  outputsExceptSource,
  type MediaKind,
  type OutputFormat,
} from "./lib/formats";
import { getMaxFileSizeBytes, readMemoryProfile } from "./lib/memory";

type AppStatus = "ready" | "converting" | "done" | "error";

type SelectedFile = {
  file: File;
  kind: MediaKind;
  previewUrl: string;
};

function progressLabel(phase: string): string {
  if (phase === "engine") return "Chargement du moteur local (une seule fois)";
  if (phase === "write") return "Chargement du fichier en mémoire";
  if (phase === "convert") return "Conversion sur votre machine";
  if (phase === "read") return "Préparation du fichier de sortie";
  return "Traitement en cours";
}

export default function App() {
  const profile = useMemo(() => readMemoryProfile(), []);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const resultUrlRef = useRef<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [selected, setSelected] = useState<SelectedFile | null>(null);
  const [output, setOutput] = useState<OutputFormat | null>(null);
  const [status, setStatus] = useState<AppStatus>("ready");
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState("convert");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string; url: string } | null>(null);
  const [unsupported, setUnsupported] = useState(false);

  const maxForKind = selected ? getMaxFileSizeBytes(selected.kind, profile) : null;
  const tooLarge = Boolean(selected && maxForKind != null && selected.file.size > maxForKind);
  const busy = status === "converting";

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, []);

  function revokeResult() {
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
  }

  function revokePreview() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }

  function reset() {
    revokePreview();
    revokeResult();
    setSelected(null);
    setOutput(null);
    setStatus("ready");
    setProgress(0);
    setError(null);
    setResult(null);
    setUnsupported(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  function takeFile(file: File | undefined) {
    if (!file || busy) return;
    revokePreview();
    revokeResult();

    const kind = detectKind(file);
    setResult(null);
    setError(null);
    setStatus("ready");
    setProgress(0);

    if (!kind) {
      setSelected(null);
      setOutput(null);
      setUnsupported(true);
      return;
    }

    const currentExt = getExtension(file.name);
    const formats = outputsExceptSource(kind, currentExt);
    const nextOutput = formats[0] ?? null;
    const previewUrl = URL.createObjectURL(file);
    previewUrlRef.current = previewUrl;
    setUnsupported(false);
    setSelected({ file, kind, previewUrl });
    setOutput(nextOutput);
  }

  async function convert() {
    if (!selected || !output || tooLarge || busy) return;
    setStatus("converting");
    setError(null);
    setProgress(0);
    try {
      const blob = await convertMediaFile(selected.file, output.id, output.mime, (event) => {
        setPhase(event.phase);
        setProgress(event.ratio);
      });
      const baseName = selected.file.name.replace(/\.[^.]+$/, "") || "fichier";
      const name = `${baseName}.${output.id}`;
      revokeResult();
      const url = URL.createObjectURL(blob);
      resultUrlRef.current = url;
      setResult({ blob, name, url });
      setStatus("done");
      setProgress(1);
    } catch (cause) {
      setStatus("error");
      setError(cause instanceof Error ? cause.message : "La conversion a échoué.");
    }
  }

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <span className="mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <div>
            <p className="kicker">Atelier local</p>
            <h1>PrivateMediaConverter</h1>
          </div>
        </div>
        <MemoryChip
          gb={profile.deviceMemoryGB}
          estimated={profile.deviceMemoryEstimated}
          isMobile={profile.isMobile}
        />
      </header>

      <main>
        <section className="hero">
          <h2>Vos fichiers ne quittent jamais cette machine.</h2>
          <p>
            La conversion se fait dans le navigateur, en mémoire. Rien n’est envoyé, rien n’est
            copié sur un serveur. La taille maximale dépend de la RAM que le navigateur peut
            utiliser ici.
          </p>
        </section>

        <input
          ref={inputRef}
          className="sr-only"
          type="file"
          accept={acceptAttribute()}
          onChange={(event) => takeFile(event.target.files?.[0])}
        />

        {!selected ? (
          <button
            type="button"
            className={`dropzone ${dragging ? "is-over" : ""}`}
            onClick={() => inputRef.current?.click()}
            onDragEnter={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              takeFile(event.dataTransfer.files[0]);
            }}
          >
            <span className="drop-label">Déposez un fichier média</span>
            <span className="drop-help">
              Image, audio ou vidéo · un fichier à la fois ·{" "}
              {formatBytes(getMaxFileSizeBytes("video", profile))} max pour une vidéo sur cet
              appareil
            </span>
          </button>
        ) : (
          <section className="workspace">
            <div className="file-card">
              <Preview selected={selected} />
              <div className="file-meta">
                <p className="kind">{kindLabel(selected.kind)}</p>
                <h3>{selected.file.name}</h3>
                <p className="size">
                  {formatBytes(selected.file.size)}
                  {maxForKind ? ` · limite ${formatBytes(maxForKind)}` : ""}
                </p>
                {maxForKind && !tooLarge ? (
                  <div className="meter" aria-hidden="true">
                    <span style={{ width: `${Math.min((selected.file.size / maxForKind) * 100, 100)}%` }} />
                  </div>
                ) : null}
                <button type="button" className="text-btn" onClick={reset} disabled={busy}>
                  Choisir un autre fichier
                </button>
              </div>
            </div>

            {tooLarge ? (
              <p className="banner warn" role="alert">
                Ce fichier est trop lourd pour la mémoire estimée du navigateur (
                {formatBytes(maxForKind ?? 0)}). Convertissez un fichier plus petit pour éviter de
                planter l’onglet.
              </p>
            ) : (
              <>
                <fieldset className="formats" disabled={busy}>
                  <legend>Format de sortie</legend>
                  <div className="format-grid">
                    {outputsExceptSource(selected.kind, getExtension(selected.file.name)).map((item) => (
                      <label key={item.id} className={output?.id === item.id ? "is-on" : ""}>
                        <input
                          type="radio"
                          name="format"
                          checked={output?.id === item.id}
                          onChange={() => setOutput(item)}
                        />
                        {item.label}
                      </label>
                    ))}
                  </div>
                </fieldset>

                {status === "converting" ? (
                  <div className="progress-block">
                    <div className="progress-row">
                      <span>{progressLabel(phase)}</span>
                      <span>{Math.round(progress * 100)}%</span>
                    </div>
                    <div className="bar" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                      <span style={{ width: `${Math.round(progress * 100)}%` }} />
                    </div>
                  </div>
                ) : (
                  <button type="button" className="convert" onClick={() => void convert()} disabled={!output}>
                    Convertir localement
                  </button>
                )}
              </>
            )}

            {status === "error" && error ? (
              <p className="banner bad" role="alert">
                {error}
              </p>
            ) : null}

            {status === "done" && result ? (
              <div className="result">
                <p>Conversion terminée. Le fichier est resté sur votre machine.</p>
                {selected.kind === "image" ? (
                  <img src={result.url} alt="Résultat de la conversion" />
                ) : selected.kind === "audio" ? (
                  <audio src={result.url} controls />
                ) : (
                  <video src={result.url} controls />
                )}
                <button type="button" className="convert" onClick={() => downloadBlob(result.blob, result.name)}>
                  Télécharger {result.name}
                </button>
              </div>
            ) : null}
          </section>
        )}

        {unsupported ? (
          <p className="banner warn" role="alert">
            Ce type de fichier n’est pas reconnu. Déposez une image, un audio ou une vidéo.
          </p>
        ) : null}

        <ul className="steps">
          <li>
            <strong>1.</strong> Le fichier est lu ici, pas envoyé.
          </li>
          <li>
            <strong>2.</strong> FFmpeg tourne dans votre navigateur.
          </li>
          <li>
            <strong>3.</strong> Vous récupérez le résultat en local.
          </li>
        </ul>
      </main>
    </div>
  );
}

function MemoryChip({
  gb,
  estimated,
  isMobile,
}: {
  gb: number;
  estimated: boolean;
  isMobile: boolean;
}) {
  return (
    <p className="chip" title="Le navigateur n’expose pas la RAM libre exacte. On utilise une estimation conservative.">
      <span className="dot" />
      {estimated ? "RAM estimée" : "RAM navigateur"} · ~{gb} Go
      {isMobile ? " · mobile" : ""}
    </p>
  );
}

function Preview({ selected }: { selected: SelectedFile }) {
  if (selected.kind === "image") {
    return <img className="preview" src={selected.previewUrl} alt="" />;
  }
  if (selected.kind === "audio") {
    return (
      <div className="preview audio">
        <audio src={selected.previewUrl} controls />
      </div>
    );
  }
  return <video className="preview" src={selected.previewUrl} muted playsInline />;
}
