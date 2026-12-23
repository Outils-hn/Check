// Videos courtes des astuces : reencodees dans le navigateur (WebM, 960 px au plus, ~1 Mbit/s, sans son)
// pour rester sous quelques Mo. Le reencodage se fait en temps reel : une video de 10 s prend ~10 s.
export const DUREE_VIDEO_MAX = 20; // secondes
export const POIDS_VIDEO_MAX = 5 * 1024 * 1024;
const COTE_VIDEO_MAX = 960;
const DEBIT = 1_000_000;

/** Taille de sortie : 960 px au plus sur le grand cote, dimensions paires, jamais agrandie. */
export function dimensionsVideo(w: number, h: number, max = COTE_VIDEO_MAX): { w: number; h: number } {
  const e = Math.min(1, max / Math.max(w, h));
  const pair = (n: number) => Math.max(2, Math.round((n * e) / 2) * 2);
  return { w: pair(w), h: pair(h) };
}

/** Premier format WebM que le navigateur sait enregistrer (vide si aucun). */
export function formatEnregistrement(): string {
  if (typeof MediaRecorder === "undefined") return "";
  return ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}

export type VideoPrete = { blob: Blob; duree: number };

/** Relit la video dans un canvas et l'enregistre a plus petite taille. Refuse > 20 s ou > 5 Mo une fois compressee. */
export async function compresserVideo(fichier: Blob, progression?: (p: number) => void): Promise<VideoPrete> {
  const mime = formatEnregistrement();
  if (!mime) throw new Error("Ce navigateur ne sait pas compresser les vidéos.");
  const url = URL.createObjectURL(fichier);
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
  try {
    await new Promise<void>((ok, ko) => { v.onloadedmetadata = () => ok(); v.onerror = () => ko(new Error("Vidéo illisible.")); });
    const duree = v.duration;
    if (!Number.isFinite(duree) || duree <= 0) throw new Error("Vidéo illisible.");
    if (duree > DUREE_VIDEO_MAX) throw new Error(`Vidéo trop longue : ${DUREE_VIDEO_MAX} secondes au plus.`);
    const { w, h } = dimensionsVideo(v.videoWidth, v.videoHeight);
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d")!;
    const rec = new MediaRecorder(c.captureStream(25), { mimeType: mime, videoBitsPerSecond: DEBIT });
    const morceaux: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) morceaux.push(e.data); };
    const fini = new Promise<void>((ok) => { rec.onstop = () => ok(); });
    const dessiner = () => {
      g.drawImage(v, 0, 0, w, h);
      progression?.(Math.min(1, v.currentTime / duree));
      if (!v.ended && rec.state === "recording") requestAnimationFrame(dessiner);
    };
    rec.start(500);
    v.onended = () => { dessiner(); setTimeout(() => rec.state === "recording" && rec.stop(), 150); };
    await v.play();
    requestAnimationFrame(dessiner);
    await fini;
    const blob = new Blob(morceaux, { type: "video/webm" });
    if (blob.size > POIDS_VIDEO_MAX) throw new Error("Vidéo trop lourde même compressée : raccourcis-la ou réduis la zone filmée.");
    return { blob, duree };
  } finally { URL.revokeObjectURL(url); v.removeAttribute("src"); v.load(); }
}
