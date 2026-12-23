import { useRef, useState } from "react";
import { ImagePlus, Lightbulb, Maximize2, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ChampNom } from "@/components/check/ChampNom";
import { couleurSujet } from "@/lib/couleurs";
import { filtrerAstuces, sujetsAstuces, useAstuces, useUrlsAstuces } from "@/lib/astuces";
import type { Astuce } from "@/lib/astuces";
import { compresser, extension } from "@/lib/images";
import { compresserVideo, DUREE_SOURCE_MAX, DUREE_VIDEO_MAX } from "@/lib/video";
import type { Compte } from "@/lib/notes";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("fr-CH", { day: "2-digit", month: "short", year: "numeric" });
/** Vignette video : montre une image aux deux tiers (au debut, rien n'est encore dessine). Duree inconnue : on reste au debut. */
const surApercu = (v: HTMLVideoElement) => { v.currentTime = Number.isFinite(v.duration) ? v.duration * 0.66 : 0.1; };
type Prete = { blob: Blob; type: "image" | "video"; ext: string; apercu: string; vitesse?: number; original?: boolean };

/** Page « Astuces AutoCAD » : cartes avec commande (facultative), capture ou courte video, filtrees par sujet. */
export function Astuces({ moi, comptes }: { moi: string; comptes: Compte[] }) {
  const { astuces, chargement, erreur, ajouter, modifier, supprimer } = useAstuces();
  const [ouvert, setOuvert] = useState(false);
  const [titre, setTitre] = useState(""), [commande, setCommande] = useState(""), [detail, setDetail] = useState(""), [sujet, setSujet] = useState("");
  const [q, setQ] = useState(""), [filtre, setFiltre] = useState("");
  const [media, setMedia] = useState<Prete | null>(null);
  const [prep, setPrep] = useState<number | null>(null); // avancement de la compression (0 a 1), null = rien en cours
  const [envoi, setEnvoi] = useState(false);
  const fichier = useRef<HTMLInputElement>(null);
  const [aSupprimer, setASupprimer] = useState<string | null>(null);
  const [enEdition, setEnEdition] = useState<string | null>(null);
  const [brouillon, setBrouillon] = useState({ titre: "", commande: "", detail: "", sujet: "" });
  const [grand, setGrand] = useState<Astuce | null>(null); // capture ou video affichee en grand
  const nomDe = (id: string) => comptes.find((c) => c.id === id)?.nom || "Un collègue";
  const liste = filtrerAstuces(astuces, q, filtre);
  const sujets = sujetsAstuces(astuces);
  const urls = useUrlsAstuces(liste.flatMap((a) => (a.media ? [a.media] : [])));
  const srcGrand = grand?.media ? urls[grand.media] : undefined;

  const retirerMedia = () => { if (media) URL.revokeObjectURL(media.apercu); setMedia(null); };
  const choisir = async (f: File | undefined) => {
    if (!f) return;
    retirerMedia(); setPrep(0);
    try {
      if (f.type.startsWith("video/")) {
        const { blob, vitesse, original } = await compresserVideo(f, setPrep);
        setMedia({ blob, type: "video", ext: blob.type === "video/mp4" ? "mp4" : "webm", apercu: URL.createObjectURL(blob), vitesse, original });
      } else if (f.type.startsWith("image/")) {
        const blob = await compresser(f);
        setMedia({ blob, type: "image", ext: extension(blob), apercu: URL.createObjectURL(blob) });
      } else toast.error("Choisis une image ou une vidéo.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Ce fichier n'a pas pu être préparé."); }
    finally { setPrep(null); if (fichier.current) fichier.current.value = ""; }
  };
  const envoyer = async () => {
    if (!titre.trim() || envoi || prep !== null) return;
    setEnvoi(true);
    const ok = await ajouter({ titre, commande, detail, sujet }, media ?? undefined);
    setEnvoi(false);
    if (ok) { setTitre(""); setCommande(""); setDetail(""); setSujet(""); retirerMedia(); setOuvert(false); }
  };
  const editer = (a: Astuce) => { setBrouillon({ titre: a.titre, commande: a.commande, detail: a.detail, sujet: a.sujet }); setEnEdition(a.id); setASupprimer(null); };
  const enregistrer = async (id: string) => {
    if (!brouillon.titre.trim()) return;
    if (await modifier(id, brouillon)) setEnEdition(null);
  };

  return (
    <section className="min-w-0 space-y-4 max-lg:order-2" aria-label="Astuces AutoCAD">
      <div className="panel p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="card-title flex items-center gap-1.5"><Lightbulb className="size-4" aria-hidden="true" />Astuces AutoCAD</h2>
            <p className="mt-1 text-sm text-muted-foreground">Les commandes et astuces qui font gagner du temps, avec une capture ou une courte vidéo. Visible par tous les comptes validés.</p>
          </div>
          {!ouvert && <Button onClick={() => setOuvert(true)} className="gap-1.5"><Plus className="size-4" aria-hidden="true" />Ajouter une astuce</Button>}
        </div>
        {ouvert && (
          <div className="mt-3 grid gap-2" data-astuce-form>
            <Input value={titre} maxLength={120} onChange={(e) => setTitre(e.target.value)} placeholder="L'astuce en une phrase (ex. Supprimer les doublons avant d'imprimer)" aria-label="L'astuce en une phrase" autoFocus />
            <div className="flex flex-wrap gap-2">
              <Input className="min-w-[160px] flex-1 font-mono" value={commande} maxLength={60} onChange={(e) => setCommande(e.target.value)} placeholder="Commande ou raccourci (facultatif, ex. OVERKILL)" aria-label="Commande ou raccourci" />
              <ChampNom className="min-w-[160px] flex-1" valeur={sujet} onChange={setSujet} suggestions={sujets.map((x) => x.sujet)} autoFocus={false} placeholder="Sujet (ex. Nettoyage, Sélection, Cotation)" ariaLabel="Sujet" />
            </div>
            <Textarea value={detail} maxLength={1500} onChange={(e) => setDetail(e.target.value)} placeholder="Comment faire, à quoi ça sert (facultatif)" aria-label="Détail" rows={2} />
            <div className="flex flex-wrap items-center gap-2">
              <input ref={fichier} type="file" accept="image/*,video/*" className="sr-only" tabIndex={-1} aria-label="Choisir une capture ou une vidéo" data-fichier-astuce onChange={(e) => void choisir(e.target.files?.[0])} />
              <Button type="button" variant="outline" className="gap-1.5" disabled={prep !== null} onClick={() => fichier.current?.click()}>
                <ImagePlus className="size-4" aria-hidden="true" />{media ? "Changer le fichier" : "Capture ou vidéo"}
              </Button>
              {prep !== null && <span className="text-sm text-muted-foreground" role="status">Préparation… {Math.round(prep * 100)} %</span>}
              {media && prep === null && <span className="text-xs text-muted-foreground">{(media.blob.size / 1024).toFixed(0)} Ko, {media.original ? "qualité d'origine" : "compressé"}{media.vitesse && media.vitesse > 1.05 ? `, accéléré ×${media.vitesse.toLocaleString("fr-CH", { maximumFractionDigits: 1 })}` : ""}</span>}
              <span className="ml-auto flex gap-2">
                <Button variant="ghost" onClick={() => { setOuvert(false); retirerMedia(); }}>Annuler</Button>
                <Button onClick={() => void envoyer()} disabled={!titre.trim() || envoi || prep !== null}>Ajouter</Button>
              </span>
            </div>
            <p className="text-xs text-muted-foreground">Vidéo de {DUREE_VIDEO_MAX} s et 15 Mo au plus : envoyée telle quelle (coupe le micro). Jusqu'à {DUREE_SOURCE_MAX} s : accélérée et recompressée. Garde cet onglet affiché pendant la préparation.</p>
            {media && (
              <div className="relative w-full max-w-sm overflow-hidden rounded-md border">
                {media.type === "video" ? <video src={media.apercu} muted loop autoPlay playsInline className="w-full" /> : <img src={media.apercu} alt="Aperçu" className="w-full" />}
                <Button size="icon" variant="secondary" className="absolute right-1.5 top-1.5 size-8" aria-label="Retirer le fichier" onClick={retirerMedia}><X className="size-4" /></Button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="panel flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une commande ou un mot" aria-label="Rechercher dans les astuces" />
        </div>
        {sujets.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrer par sujet">
            <button type="button" aria-pressed={!filtre} onClick={() => setFiltre("")}
              className={cn("rounded-full border px-3 py-1 text-sm max-lg:min-h-9", !filtre ? "border-foreground bg-foreground text-background" : "bg-background hover:bg-muted")}>Toutes · {astuces.length}</button>
            {sujets.map((s) => (
              <button key={s.sujet} type="button" aria-pressed={filtre === s.sujet} onClick={() => setFiltre(filtre === s.sujet ? "" : s.sujet)}
                className={cn("rounded-full border px-3 py-1 text-sm max-lg:min-h-9", filtre === s.sujet ? "border-foreground bg-foreground text-background" : "bg-background hover:bg-muted")}>{s.sujet} · {s.nb}</button>
            ))}
          </div>
        )}
      </div>

      {erreur ? (
        <p className="note-check" role="status">La page « Astuces AutoCAD » n'est pas encore activée : le script SQL « check-astuces.sql » doit être lancé une fois dans Supabase.</p>
      ) : chargement ? null : liste.length === 0 ? (
        <p className="panel p-6 text-center text-sm text-muted-foreground">{astuces.length ? "Aucun résultat." : "Rien pour l'instant. Ajoute la première astuce : tout le bureau la verra."}</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {liste.map((a) => {
            const src = a.media ? urls[a.media] : undefined;
            const c = couleurSujet(a.sujet);
            return (
              <li key={a.id} className="panel flex min-w-0 flex-col gap-2.5 p-4" data-astuce>
                {enEdition === a.id ? (
                  <div className="grid gap-2">
                    <Input value={brouillon.titre} maxLength={120} onChange={(e) => setBrouillon({ ...brouillon, titre: e.target.value })} aria-label="Modifier l'astuce" autoFocus
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void enregistrer(a.id); } if (e.key === "Escape") setEnEdition(null); }} />
                    <Input className="font-mono" value={brouillon.commande} maxLength={60} onChange={(e) => setBrouillon({ ...brouillon, commande: e.target.value })} aria-label="Modifier la commande" placeholder="Commande (facultatif)" />
                    <Input value={brouillon.sujet} maxLength={60} onChange={(e) => setBrouillon({ ...brouillon, sujet: e.target.value })} aria-label="Modifier le sujet" placeholder="Sujet" />
                    <Textarea value={brouillon.detail} maxLength={1500} onChange={(e) => setBrouillon({ ...brouillon, detail: e.target.value })} aria-label="Modifier le détail" rows={3} />
                    <div className="flex gap-2">
                      <Button onClick={() => void enregistrer(a.id)} disabled={!brouillon.titre.trim()}>Enregistrer</Button>
                      <Button variant="ghost" onClick={() => setEnEdition(null)}>Annuler</Button>
                    </div>
                  </div>
                ) : (
                  <>
                    {((a.commande && a.media) || a.sujet || !a.media) && (
                      <div className="flex min-h-6 flex-wrap items-center justify-between gap-1.5">
                        {a.commande && a.media ? <code className="rounded-md bg-foreground px-2 py-0.5 font-mono text-[13px] font-semibold text-background">{a.commande}</code> : <span />}
                        {a.sujet && <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", c?.badge)}>{a.sujet}</span>}
                      </div>
                    )}
                    <p className="font-semibold">{a.titre}</p>
                    {!a.media && (
                      // Sans capture : la commande en grand (ou une ampoule), au meme format que les vignettes
                      <div className="grid aspect-video w-full place-items-center rounded-md border bg-[#36404E] p-4 text-white" data-sans-media>
                        {a.commande
                          ? <code className="max-w-full text-center font-mono text-lg font-semibold [overflow-wrap:anywhere]">{a.commande}</code>
                          : <Lightbulb className="size-10 opacity-60" aria-hidden="true" />}
                      </div>
                    )}
                    {a.media && (
                      src ? (
                        <button type="button" className="group relative block w-full cursor-zoom-in overflow-hidden rounded-md border bg-[#36404E]" aria-label={`Agrandir : ${a.titre}`} onClick={() => setGrand(a)}>
                          {a.media_type === "video"
                            ? <video src={src} muted onLoadedMetadata={(e) => surApercu(e.currentTarget)}
                                loop playsInline preload="metadata" className="aspect-video w-full object-contain"
                                onMouseEnter={(e) => { e.currentTarget.currentTime = 0; void e.currentTarget.play().catch(() => {}); }} onMouseLeave={(e) => { e.currentTarget.pause(); surApercu(e.currentTarget); }} />
                            : <img src={src} alt={`Capture : ${a.titre}`} loading="lazy" className="aspect-video w-full object-contain" />}
                          <span className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded-md bg-background/90 px-2 py-1 text-xs font-medium shadow"><Maximize2 className="size-3.5" aria-hidden="true" />Agrandir</span>
                        </button>
                      ) : <div className="aspect-video w-full animate-pulse rounded-md border bg-muted" aria-hidden="true" />
                    )}
                    {a.detail && <p className="whitespace-pre-wrap text-sm text-foreground/80">{a.detail}</p>}
                    <div className="mt-auto flex items-center gap-1 pt-1">
                      <p className="min-w-0 flex-1 text-xs text-muted-foreground">par {nomDe(a.auteur)} · {fmtDate(a.created_at)}</p>
                      {a.auteur === moi && aSupprimer !== a.id && (
                        <Button size="icon" variant="ghost" className="size-11 md:size-8" aria-label={`Modifier « ${a.titre} »`} onClick={() => editer(a)}><Pencil className="size-4" /></Button>
                      )}
                      {a.auteur === moi && (aSupprimer === a.id ? (
                        <div className="flex gap-1">
                          <Button size="sm" variant="destructive" onClick={() => { void supprimer(a); setASupprimer(null); }}>Supprimer</Button>
                          <Button size="sm" variant="ghost" onClick={() => setASupprimer(null)}>Non</Button>
                        </div>
                      ) : (
                        <Button size="icon" variant="ghost" className="size-11 md:size-8" aria-label={`Supprimer « ${a.titre} »`} onClick={() => setASupprimer(a.id)}><Trash2 className="size-4" /></Button>
                      ))}
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={!!grand} onOpenChange={(o) => { if (!o) setGrand(null); }}>
        <DialogContent className="w-[96vw] max-w-[96vw] gap-2 p-3 sm:max-w-[96vw]" aria-describedby={undefined}>
          <DialogHeader><DialogTitle className="pr-8 text-base">{grand?.titre}</DialogTitle></DialogHeader>
          {srcGrand && (grand?.media_type === "video"
            ? <video src={srcGrand} muted loop autoPlay playsInline controls className="max-h-[85dvh] w-full rounded-md bg-[#36404E] object-contain" />
            : <img src={srcGrand} alt={`Capture en grand : ${grand?.titre}`} className="max-h-[85dvh] w-full rounded-md bg-[#36404E] object-contain" />)}
        </DialogContent>
      </Dialog>
    </section>
  );
}
