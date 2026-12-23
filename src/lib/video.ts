// Videos courtes des astuces : reencodees dans le navigateur (WebM, 1920 px au plus, ~5 Mbit/s, sans son)
// SEULEMENT si c'est necessaire : une video deja courte et legere est envoyee telle quelle (qualite d'origine). Le reencodage se fait en temps reel : une video de 10 s prend ~10 s.
export const DUREE_VIDEO_MAX = 20; // secondes (apres acceleration)
export const VITESSE_MAX = 3; // au-dela, on ne suit plus les clics
export const DUREE_SOURCE_MAX = DUREE_VIDEO_MAX * VITESSE_MAX;
export const POIDS_VIDEO_MAX = 15 * 1024 * 1024; // limite du stockage (check-astuces.sql)
const COTE_VIDEO_MAX = 1920; // le texte d'AutoCAD doit rester lisible
const DEBIT = 5_000_000;

/** Taille de sortie : 960 px au plus sur le grand cote, dimensions paires, jamais agrandie. */
export function dimensionsVideo(w: number, h: number, max = COTE_VIDEO_MAX): { w: number; h: number } {
  const e = Math.min(1, max / Math.max(w, h));
  const pair = (n: number) => Math.max(2, Math.round((n * e) / 2) * 2);
  return { w: pair(w), h: pair(h) };
}

/** Acceleration a appliquer pour tenir en 20 s (1 = vitesse normale). */
export function vitesseVideo(duree: number): number {
  return Math.max(1, duree / DUREE_VIDEO_MAX);
}

/** Premier format WebM que le navigateur sait enregistrer (vide si aucun). */
export function formatEnregistrement(): string {
  if (typeof MediaRecorder === "undefined") return "";
  return ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}

export type VideoPrete = { blob: Blob; duree: number; vitesse: number; original?: boolean };

/** Vrai si la video peut etre envoyee sans la recompresser (format lisible partout, 20 s et 15 Mo au plus). */
export function gardeOriginale(type: string, poids: number, duree: number): boolean {
  return (type === "video/mp4" || type === "video/webm") && poids <= POIDS_VIDEO_MAX && duree <= DUREE_VIDEO_MAX;
}

/** Relit la video dans un canvas et l'enregistre a plus petite taille. Accelere au-dela de 20 s ; refuse > 60 s ou > 15 Mo une fois compressee. */
export async function compresserVideo(fichier: Blob, progression?: (p: number) => void): Promise<VideoPrete> {
  const url = URL.createObjectURL(fichier);
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
  try {
    await new Promise<void>((ok, ko) => { v.onloadedmetadata = () => ok(); v.onerror = () => ko(new Error("Vidéo illisible.")); });
    const duree = v.duration;
    if (!Number.isFinite(duree) || duree <= 0) throw new Error("Vidéo illisible.");
    if (duree > DUREE_SOURCE_MAX) throw new Error(`Vidéo trop longue : ${DUREE_SOURCE_MAX} secondes au plus.`);
    if (gardeOriginale(fichier.type, fichier.size, duree)) return { blob: fichier, duree, vitesse: 1, original: true };
    const mime = formatEnregistrement();
    if (!mime) throw new Error("Ce navigateur ne sait pas compresser les vidéos.");
    const vitesse = vitesseVideo(duree);
    // L'enregistrement se fait en temps reel : relire plus vite raccourcit la video produite.
    v.defaultPlaybackRate = vitesse; v.playbackRate = vitesse;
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
    return { blob, duree, vitesse };
  } finally { URL.revokeObjectURL(url); v.removeAttribute("src"); v.load(); }
}
