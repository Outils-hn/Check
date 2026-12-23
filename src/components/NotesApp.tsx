import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  Archive, ArchiveRestore, CalendarCheck, Check, Clock, StickyNote, FileDown, GripVertical, MoreHorizontal, ListChecks, SlidersHorizontal, Palette, ImagePlus, Inbox, Lightbulb, LogIn, MessageSquareText, Pencil, Pin, Plus, RotateCcw, Search, Settings2, Sparkles, Trash2, Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useCompte } from "@/lib/compte";
import { useActions, useComptes, useDirect, useDonnees } from "@/lib/donnees";
import {
  LIBELLE, PERSO, STATUTS, aNettoyer, nbQuestionsAtelier, ordreEnQueue, pourAujourdhui, projetDepuisTexte, reponseDe, etatEcheance, filtrer, motsRecherche, sansAccents, rechercheElargie, nomProjet, ordreAvant, ordreEnTete, suivant,
  type Filtres, type Note, type Projet, type Statut, type Tri, type Vue,
} from "@/lib/notes";
import { ANCIENNES_NOTES, REPRISE_FAITE, lireAnciennes } from "@/lib/reprise";
import { decrire, useHistorique } from "@/lib/historique";
import { Miniatures } from "@/components/check/Miniatures";
import { MAX_IMAGES, chargerImagesPdf, compresser } from "@/lib/images";
import { Retenir } from "@/components/check/Retenir";
import { Astuces } from "@/components/check/Astuces";
import { Atelier } from "@/components/check/Atelier";
import { ChampNom } from "@/components/check/ChampNom";
import { Surligne } from "@/components/check/Surligne";
import { useRetenir } from "@/lib/retenir";
import { useAstuces } from "@/lib/astuces";
import { ProjetDialog } from "@/components/check/ProjetDialog";
import { RepriseDialog, type PlanReprise } from "@/components/check/RepriseDialog";
import { ConnexionDialog } from "@/components/check/ConnexionDialog";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("fr-CH", { day: "2-digit", month: "short", year: "numeric" });
const fmtCourt = (iso: string) => new Date(iso).toLocaleDateString("fr-CH", { day: "2-digit", month: "short" });
const fmtJour = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("fr-CH", { day: "2-digit", month: "short", year: "numeric" });
const PAGE = 50;
const MAX_NOTE = 4000;
const CLE_NOTER = "check:noter";
const CLE_NOTE_LIEE = "check:note"; // ?note=<id> : lien de la recherche de l'Accueil vers une note precise
const DOT: Record<Statut, string> = { todo: "var(--st-todo)", in_progress: "var(--st-progress)", waiting: "var(--st-waiting)", done: "var(--st-done)" };

export default function NotesApp() {
  const { pret, uid, valide, enAttente } = useCompte();
  const [connexion, setConnexion] = useState(false);
  // Lien « Noter dans Check » des autres applis : ?noter=texte -> texte garde le temps de la connexion, adresse nettoyee
  useEffect(() => {
    try {
      const u = new URL(window.location.href);
      const t = u.searchParams.get("noter");
      const id = u.searchParams.get("note");
      if (!t && !id) return;
      if (t) sessionStorage.setItem(CLE_NOTER, t.slice(0, 2000));
      if (id) sessionStorage.setItem(CLE_NOTE_LIEE, id.slice(0, 60));
      u.searchParams.delete("noter");
      u.searchParams.delete("note");
      window.history.replaceState(null, "", u.pathname + u.search + u.hash);
    } catch { /* stockage bloque */ }
  }, []);
  if (!pret) return null;
  // Sans compte : invitation a se connecter ; compte non valide : message d'attente
  if (!uid) {
    return (
      <div className="panel mx-auto mt-16 max-w-md p-6 text-center text-sm">
        <h2 className="text-base font-semibold">Connectez-vous pour utiliser Check</h2>
        <p className="mt-2 text-muted-foreground">Check utilise votre compte Index : notes perso, et notes partagées avec l'équipe de chaque projet.</p>
        <Button className="mt-4 gap-1.5" onClick={() => setConnexion(true)}><LogIn className="size-4" /> Se connecter</Button>
        <ConnexionDialog open={connexion} onOpenChange={setConnexion} />
      </div>
    );
  }
  if (!valide) {
    return (
      <div className="panel mx-auto mt-16 max-w-md p-6 text-center text-sm">
        <h2 className="text-base font-semibold">{enAttente ? "Compte en attente de validation" : "Vos notes, sur tous vos postes"}</h2>
        <p className="mt-2 text-muted-foreground">
          {enAttente
            ? "Un administrateur doit valider votre compte dans Index → Configuration → Comptes. Vous aurez ensuite accès à vos notes et à celles de vos projets."
            : "Check utilise votre compte Index : notes perso, et notes partagées avec l'équipe de chaque projet."}
        </p>
        <ConnexionDialog open={connexion} onOpenChange={setConnexion} />
      </div>
    );
  }
  return <Carnet />;
}

function Carnet() {
  const { uid } = useCompte();
  const moi = uid!;
  const { projets, membres, notes, chargement, erreur, recharger } = useDonnees();
  const comptes = useComptes();
  const act = useActions();
  useDirect();

  // Saisie
  const [texte, setTexte] = useState("");
  const [formProjet, setFormProjet] = useState<string>(PERSO);
  const [formStatut, setFormStatut] = useState<Statut>("todo");
  const [formEcheance, setFormEcheance] = useState("");
  const [formPour, setFormPour] = useState("");
  const [formPourNom, setFormPourNom] = useState("");
  const saisie = useRef<HTMLTextAreaElement>(null);
  const recherche = useRef<HTMLInputElement>(null);

  // Filtres
  const [f, setF] = useState<Filtres>({ vue: "actives", projets: [], statut: "tous", q: "", tri: "manuel" });
  const maj = (p: Partial<Filtres>) => setF((x) => ({ ...x, ...p }));
  const nomsLibres = useMemo(() => [...new Set(notes.map((n) => n.pour_nom?.trim()).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, "fr")), [notes]);
  const triFixe = f.vue === "aujourdhui";
  const nbFiltres = (f.statut !== "tous" ? 1 : 0) + (f.avecReponse ? 1 : 0) + (f.pour ? 1 : 0) + (!triFixe && f.tri !== "manuel" ? 1 : 0);

  // Fenetres
  const [edition, setEdition] = useState<Note | null>(null);
  // Note designee par un lien (?note=<id>) : on ouvre sa fenetre de modification des que les notes sont arrivees
  useEffect(() => {
    try {
      const id = sessionStorage.getItem(CLE_NOTE_LIEE);
      if (!id || !notes.length) return; // pas encore chargees : on garde le lien en attente
      sessionStorage.removeItem(CLE_NOTE_LIEE);
      const n = notes.find((x) => x.id === id);
      if (n) setEdition(n); else toast.error("Note introuvable : supprimée, ou d'un projet dont vous n'êtes pas membre.");
    } catch { /* stockage bloque */ }
  }, [notes]);
  const [versReponse, setVersReponse] = useState(false);
  // Garde le projet pendant la fermeture : la fenetre ne bascule pas en « Nouveau projet » en se refermant
  const [projetOuvert, setProjetOuvert] = useState<{ p: Projet | null; open: boolean }>({ p: null, open: false });
  const [nettoyer, setNettoyer] = useState(false);
  const [reprise, setReprise] = useState<PlanReprise | null>(null);
  const [glisse, setGlisse] = useState<string | null>(null);
  const [survol, setSurvol] = useState<string | null>(null);
  const [limite, setLimite] = useState(PAGE);
  const [vide, setVide] = useState(false);

  const projetDe = useMemo(() => new Map(projets.map((p) => [p.id, p])), [projets]);
  const nomDe = (id: string | null) => nomProjet(id ? projetDe.get(id) : null);
  const personne = (id: string | null) => (id ? (id === moi ? "moi" : comptes.find((c) => c.id === id)?.nom ?? "un collègue") : null);
  // personnes a qui des notes sont confiees (comptes et noms libres) : choix du filtre « Pour »
  const personnesPour = useMemo(() => {
    const m = new Map<string, string>(), vus = new Set<string>();
    for (const n of notes) {
      if (n.supprime_le || n.atelier) continue;
      if (n.pour) m.set(n.pour, personne(n.pour) === "moi" ? "Moi" : personne(n.pour) ?? "");
      else if (n.pour_nom?.trim() && !vus.has(sansAccents(n.pour_nom.trim()))) { vus.add(sansAccents(n.pour_nom.trim())); m.set(`nom:${n.pour_nom.trim()}`, n.pour_nom.trim()); }
    }
    if (f.pour && !m.has(f.pour)) m.set(f.pour, f.pour.startsWith("nom:") ? f.pour.slice(4) : personne(f.pour) ?? "");
    return [...m].sort((a, b) => a[1].localeCompare(b[1], "fr"));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes, comptes, f.pour]);
  const equipeDe = (pid: string | null) => (pid && pid !== PERSO ? membres.filter((m) => m.projet_id === pid).map((m) => m.user_id) : []);
  const actifs = projets.filter((p) => !p.archive);
  const archives = projets.filter((p) => p.archive);

  // Corbeille de plus de 30 jours videe (images comprises), une fois les notes chargees
  const corbeilleVidee = useRef(false);
  useEffect(() => {
    if (chargement || corbeilleVidee.current) return;
    corbeilleVidee.current = true;
    void act.viderCorbeilleAvecImages(notes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chargement]);

  // Premiere connexion : reprise des notes restees dans ce navigateur ; corbeille de plus de 30 jours videe
  useEffect(() => {
    try {
      if (localStorage.getItem(REPRISE_FAITE)) return;
      const a = lireAnciennes(localStorage.getItem(ANCIENNES_NOTES));
      if (a.notes.length) setReprise({ titre: "Reprendre les notes de ce navigateur", ...a, apres: () => { try { localStorage.setItem(REPRISE_FAITE, new Date().toISOString()); } catch { /* bloque */ } } });
    } catch { /* stockage bloque */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // « / » : recherche ; « n » : nouvelle note
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") { e.preventDefault(); recherche.current?.focus(); }
      if (e.key === "n") { e.preventDefault(); saisie.current?.focus(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  useEffect(() => { setLimite(PAGE); }, [f]);
  /** Clic sur la pastille de statut ; en passant a « Reglé », une notification propose d'ajouter une reponse (facultatif). */
  function statutSuivant(n: Note) {
    const s = suivant(n.statut);
    act.modifier(n.id, { statut: s });
    if (s === "done" && !n.reponse?.trim()) {
      toast("Note réglée", { duration: 6000, action: { label: "Ajouter une réponse", onClick: () => { setVersReponse(true); setEdition({ ...n, statut: "done" }); } } });
    }
  }
  const visibles = useMemo(() => filtrer(notes, f, moi, nomDe, (id) => personne(id)), [notes, f, moi, projetDe, comptes]); // eslint-disable-line react-hooks/exhaustive-deps
  const affichees = useMemo(() => visibles.slice(0, limite), [visibles, limite]);
  const vivantes = notes.filter((n) => !n.supprime_le && !n.archive && !n.atelier);
  const aujourdhui = vivantes.filter((n) => pourAujourdhui(n, moi)).length;
  const enRetard = vivantes.filter((n) => n.statut !== "done" && etatEcheance(n.echeance) === "retard").length;
  const compte = (s: Statut) => vivantes.filter((n) => n.statut === s).length;
  const nbProjet = (id: string) => vivantes.filter((n) => (n.projet_id ?? PERSO) === id).length;
  const nbCorbeille = notes.filter((n) => n.supprime_le && !n.atelier).length;
  const glisserActif = f.vue === "actives" && f.tri === "manuel" && !f.q.trim() && f.statut === "tous";

  const [formOuvert, setFormOuvert] = useState(false);
  // Telephone (moins de 768 px) : barre d'onglets en bas, bouton « + », Entree = retour a la ligne
  const [telephone, setTelephone] = useState(false);
  useEffect(() => {
    try {
      const mq = window.matchMedia("(max-width: 767px)");
      const suivre = () => setTelephone(mq.matches);
      suivre(); mq.addEventListener("change", suivre);
      return () => mq.removeEventListener("change", suivre);
    } catch { return undefined; }
  }, []);
  const [retenir, setRetenir] = useState(false);
  const [astuces, setAstuces] = useState(false);
  const [atelier, setAtelier] = useState(false);
  const [formImages, setFormImages] = useState<{ blob: Blob; url: string }[]>([]);
  const [compression, setCompression] = useState(false);
  const fichierForm = useRef<HTMLInputElement>(null);
  /** Photos ou captures du formulaire : compressees tout de suite, envoyees quand la note est ajoutee. */
  const joindre = async (fichiers: File[]) => {
    const libres = MAX_IMAGES - formImages.length;
    const images = fichiers.filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    if (images.length > libres) toast.message(`${MAX_IMAGES} images au plus par note.`);
    setCompression(true);
    try {
      const faites: Blob[] = [];
      for (const f of images.slice(0, Math.max(0, libres))) faites.push(await compresser(f));
      setFormImages((l) => [...l, ...faites.map((blob) => ({ blob, url: URL.createObjectURL(blob) }))]);
    } catch { toast.error("Cette image n'a pas pu être préparée."); }
    finally { setCompression(false); }
  };
  const viderFormImages = () => { formImages.forEach((i) => URL.revokeObjectURL(i.url)); setFormImages([]); };
  const nbRetenir = useRetenir().fiches.length;
  const nbAstuces = useAstuces().astuces.length;
  const nbAtelier = nbQuestionsAtelier(notes);
  // Texte venu d'une autre appli (« Noter dans Check ») : on ouvre la saisie, prete a valider
  useEffect(() => {
    try {
      const t = sessionStorage.getItem(CLE_NOTER);
      if (!t) return;
      sessionStorage.removeItem(CLE_NOTER);
      setTexte(t); setFormOuvert(true);
      requestAnimationFrame(() => { saisie.current?.focus(); saisie.current?.setSelectionRange(t.length, t.length); });
    } catch { /* stockage bloque */ }
  }, []);
  // Le dernier projet choisi est retenu sur ce navigateur
  const projetRetabli = useRef(false);
  useEffect(() => {
    if (projetRetabli.current || !actifs.length) return;
    projetRetabli.current = true;
    try { const id = localStorage.getItem("check:dernier-projet"); if (id && actifs.some((p) => p.id === id)) setFormProjet(id); } catch { /* stockage bloque */ }
  }, [actifs]);
  useEffect(() => {
    if (!projetRetabli.current) return;
    try { if (formProjet === PERSO) localStorage.removeItem("check:dernier-projet"); else localStorage.setItem("check:dernier-projet", formProjet); } catch { /* stockage bloque */ }
  }, [formProjet]);
  // Nombre de notes a traiter dans le titre de l'onglet : on le voit sans ouvrir Check
  useEffect(() => {
    document.title = `${aujourdhui ? `(${aujourdhui}) ` : ""}Check`;
  }, [aujourdhui]);
  const ajouter = async () => {
    // « #chantier » dans le texte : choisit le projet et disparait du texte
    const tag = projetDepuisTexte(texte.trim(), actifs);
    const t = tag.texte;
    if (!t) { setVide(true); saisie.current?.focus(); return; }
    const projet_id = tag.projetId ?? (formProjet === PERSO ? null : formProjet);
    if (tag.projetId) setFormProjet(tag.projetId);
    const r = await act.ajouterNote({ texte: t, projet_id, statut: formStatut, echeance: formEcheance || null, pour: projet_id && formPour !== AUTRE ? formPour || null : null, ...(projet_id && formPour === AUTRE && formPourNom.trim() ? { pour_nom: formPourNom.trim() } : {}), ordre: ordreEnTete(notes) });
    if (r) { if (formImages.length) { await act.ajouterImages(r, formImages.map((i) => i.blob)); viderFormImages(); } setVide(false); setTexte(""); setFormEcheance(""); setFormStatut("todo"); /* « Pour » reste choisi : on peut enchainer plusieurs notes pour la meme personne */ requestAnimationFrame(() => saisie.current?.focus()); if (window.matchMedia("(max-width: 1023px)").matches) setFormOuvert(false); }
  };

  const supprimer = async (n: Note) => {
    if (!(await act.mettreCorbeille(n.id))) return;
    toast("Note mise à la corbeille", { action: { label: "Annuler", onClick: () => act.restaurer(n.id) }, duration: 6000 });
  };

  const cliqueProjet = (id: string, e: React.MouseEvent) => {
    const multi = e.ctrlKey || e.metaKey;
    setF((x) => {
      const p = x.projets;
      const projetsSel = multi ? (p.includes(id) ? p.filter((y) => y !== id) : [...p, id]) : p.length === 1 && p[0] === id ? [] : [id];
      return { ...x, projets: projetsSel };
    });
    if (!multi) { setFormProjet(id); setFormPour(""); }
  };

  const pdf = async (couleur = false) => {
    if (!visibles.length) return toast.error("Aucune note à exporter.");
    const pourLibelle = f.pour ? personnesPour.find(([c]) => c === f.pour)?.[1] : "";
    const titre = pourLibelle ? `Notes pour ${pourLibelle}` : f.projets.length === 1 ? nomDe(f.projets[0] === PERSO ? null : f.projets[0]) : "Rapport de suivi";
    const filtres = [f.projets.length > 1 ? `${f.projets.length} projets` : "", f.vue === "aujourdhui" ? "Aujourd'hui" : f.vue === "archivees" ? "Archivées" : "", f.statut !== "tous" ? LIBELLE[f.statut] : "", f.q ? `Recherche « ${f.q} »` : ""].filter(Boolean).join(" · ");
    try {
      const { exportNotesPdf } = await import("@/lib/pdf-export");
      const imagesPdf = couleur ? await chargerImagesPdf(visibles.flatMap((n) => n.images ?? [])).catch(() => ({})) : undefined;
      await exportNotesPdf(visibles.map((n) => ({ texte: n.texte, projet: nomDe(n.projet_id), pour: n.pour ? personne(n.pour) : n.pour_nom ?? null, statut: n.statut, flash: n.flash, created_at: n.created_at, echeance: n.echeance, regle_le: n.regle_le, reponse: n.reponse, images: n.images })), titre, { couleur, filtres, imagesPdf, auteur: comptes.find((c) => c.id === moi)?.nom });
    } catch { toast.error("Le PDF n'a pas pu être créé (polices non chargées)."); }
  };

  if (chargement) return <p className="py-16 text-center text-sm text-muted-foreground">Chargement…</p>;
  if (erreur) {
    const pasPrete = /check_|schema cache|does not exist|PGRST205|42P01/i.test(erreur.message ?? "");
    return (
      <div className="panel mx-auto mt-10 max-w-lg p-6 text-sm">
        <h2 className="font-semibold">{pasPrete ? "Base pas encore préparée" : "Base injoignable"}</h2>
        <p className="mt-2 text-muted-foreground">{pasPrete ? "Les tables de Check n'existent pas encore dans le projet Supabase d'Index : lancer supabase/check-index.sql dans le SQL Editor." : "Vérifiez la connexion, puis réessayez."}</p>
        {!pasPrete && <Button className="mt-4" onClick={() => recharger()}>Réessayer</Button>}
      </div>
    );
  }

  const equipeForm = equipeDe(formProjet);
  return (
    <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
      <aside className="lg:space-y-4 max-lg:contents">
        <Button type="button" variant="outline" className={cn("w-full gap-1.5 max-lg:order-1 lg:hidden", !formOuvert && "max-md:hidden")} aria-expanded={formOuvert} onClick={() => setFormOuvert((o) => !o)}>
          {formOuvert ? "Fermer" : <><Plus className="size-4" aria-hidden="true" />Nouvelle note</>}
        </Button>
        <section className={cn("panel p-4 max-lg:order-1", !formOuvert && "max-lg:hidden")}>
          <h2 className="card-title mb-3">Nouvelle note</h2>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); ajouter(); }}>
            <Textarea ref={saisie} rows={3} className="resize-none" autoFocus aria-label="Texte de la note" placeholder={telephone ? "Écrivez votre note…" : "Écrivez votre note, Entrée pour ajouter…"} value={texte}
              maxLength={MAX_NOTE} aria-invalid={vide || undefined} aria-describedby="aide-saisie"
              onPaste={(e) => { const f = [...e.clipboardData.files].filter((x) => x.type.startsWith("image/")); if (f.length) { e.preventDefault(); void joindre(f); } }}
              onChange={(e) => { setTexte(e.target.value); if (vide) setVide(false); }} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !telephone) { e.preventDefault(); ajouter(); } }} />
            <p id="aide-saisie" role={vide ? "alert" : undefined} className={cn("-mt-1 text-xs", vide ? "text-destructive" : "sr-only")}>
              {vide ? "Écrivez d'abord quelque chose à ajouter." : "Entrée pour ajouter, Maj + Entrée pour un retour à la ligne."}
            </p>
            {texte.length >= MAX_NOTE - 500 && <p className="-mt-1 text-right text-xs tabular-nums text-muted-foreground" aria-live="polite">{texte.length} / {MAX_NOTE}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <input ref={fichierForm} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-label="Choisir des images" data-fichier-form
                onChange={(e) => { void joindre([...(e.target.files ?? [])]); e.target.value = ""; }} />
              <Button type="button" variant="ghost" size="sm" className="-ml-3 gap-1.5" disabled={formImages.length >= MAX_IMAGES || compression} onClick={() => fichierForm.current?.click()}>
                <ImagePlus className="size-4" aria-hidden="true" />{compression ? "Préparation…" : "Photo ou capture"}
              </Button>
              {formImages.map((i) => (
                <span key={i.url} className="relative" data-form-image>
                  <img src={i.url} alt="Image à joindre" className="h-10 w-auto rounded border border-border object-cover" />
                  <button type="button" className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full border border-border bg-background text-xs leading-none" aria-label="Retirer cette image"
                    onClick={() => { URL.revokeObjectURL(i.url); setFormImages((l) => l.filter((x) => x !== i)); }}>×</button>
                </span>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select className="field col-span-2" aria-label="Projet de la note" value={formProjet} onChange={(e) => { setFormProjet(e.target.value); setFormPour(""); }}>
                <option value={PERSO}>Perso</option>
                {actifs.map((p) => <option key={p.id} value={p.id}>{nomProjet(p)}</option>)}
              </select>
              <select className="field" aria-label="Statut de la note" value={formStatut} onChange={(e) => setFormStatut(e.target.value as Statut)}>
                {STATUTS.map((s) => <option key={s} value={s}>{LIBELLE[s]}</option>)}
              </select>
              <Input type="date" aria-label="Échéance" value={formEcheance} onChange={(e) => setFormEcheance(e.target.value)} />
              <ChoixPour ariaLabel="Pour qui" valeur={formPour} nom={formPourNom} onValeur={setFormPour} onNom={setFormPourNom} equipe={equipeForm} personne={personne} noms={nomsLibres}
                disabled={formProjet === PERSO} title={formProjet === PERSO ? "Une note perso reste pour vous" : undefined} libelleVide="Pour : Personne" prefixe="Pour : " classe="field col-span-2" classeNom="col-span-2" />
            </div>
            <Button type="submit" className="w-full" disabled={!texte.trim()}>Ajouter</Button>
          </form>
        </section>

        <div className="grid grid-cols-2 gap-2 max-lg:order-1 max-md:hidden lg:grid-cols-1">
        <Button type="button" variant={atelier ? "default" : "outline"} className="w-full justify-start gap-1.5 max-lg:min-h-11" aria-pressed={atelier} onClick={() => { setAtelier((a) => !a); setRetenir(false); setAstuces(false); }}>
          <ListChecks className="size-4" aria-hidden="true" />{atelier ? "Retour à mes notes" : `Questions Tâches${nbAtelier ? ` · ${nbAtelier}` : ""}`}
        </Button>
        <Button type="button" variant={retenir ? "default" : "outline"} className="w-full justify-start gap-1.5 max-lg:min-h-11" aria-pressed={retenir} onClick={() => { setRetenir((r) => !r); setAtelier(false); setAstuces(false); }}>
          <Pin className="size-4" aria-hidden="true" />{retenir ? "Retour à mes notes" : `À retenir${nbRetenir ? ` · ${nbRetenir}` : ""}`}
        </Button>
        <Button type="button" variant={astuces ? "default" : "outline"} className="w-full justify-start gap-1.5 max-lg:min-h-11" aria-pressed={astuces} onClick={() => { setAstuces((x) => !x); setAtelier(false); setRetenir(false); }}>
          <Lightbulb className="size-4" aria-hidden="true" />{astuces ? "Retour à mes notes" : `Astuces AutoCAD${nbAstuces ? ` · ${nbAstuces}` : ""}`}
        </Button>
        </div>

        <section className="panel p-4 max-lg:order-3 max-md:hidden">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="card-title">Projets</h2>
            <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setProjetOuvert({ p: null, open: true })}>+ Nouveau projet</button>
          </div>
          <p className="mb-2 text-xs text-muted-foreground">Clic pour filtrer · Ctrl + clic pour en cumuler</p>
          <ul className="space-y-0.5 text-sm">
            <LigneProjet nom="Perso" detail="Visible par vous seul" n={nbProjet(PERSO)} actif={f.projets.includes(PERSO)} onClick={(e) => cliqueProjet(PERSO, e)} />
            {actifs.map((p) => (
              <LigneProjet key={p.id} nom={nomProjet(p)} detail={`${equipeDe(p.id).length} membre${equipeDe(p.id).length > 1 ? "s" : ""}`} n={nbProjet(p.id)}
                actif={f.projets.includes(p.id)} onClick={(e) => cliqueProjet(p.id, e)} onReglages={() => setProjetOuvert({ p, open: true })} />
            ))}
          </ul>
          {archives.length > 0 && (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer text-xs text-muted-foreground">Projets archivés · {archives.length}</summary>
              <ul className="mt-1 space-y-0.5">
                {archives.map((p) => <LigneProjet key={p.id} nom={nomProjet(p)} n={nbProjet(p.id)} actif={f.projets.includes(p.id)} onClick={(e) => cliqueProjet(p.id, e)} onReglages={() => setProjetOuvert({ p, open: true })} />)}
              </ul>
            </details>
          )}
        </section>

        <section className="panel grid grid-cols-3 gap-2 p-3 text-center max-lg:order-4 max-md:hidden">
          {(["todo", "in_progress", "done"] as Statut[]).map((s) => (
            <button key={s} className={cn("rounded-md border border-border p-2 hover:bg-muted", f.statut === s && "bg-muted")} onClick={() => maj({ statut: f.statut === s ? "tous" : s })} aria-pressed={f.statut === s}>
              <span className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground"><span className="size-2 rounded-full" style={{ background: DOT[s] }} />{LIBELLE[s]}</span>
              <span className="text-lg font-semibold tabular-nums">{compte(s)}</span>
            </button>
          ))}
          <p className="col-span-3 text-xs text-muted-foreground">Un clic sur un statut filtre la liste</p>
        </section>
      </aside>

      {retenir && <Retenir moi={moi} comptes={comptes} />}
      {astuces && <Astuces moi={moi} comptes={comptes} />}
      {atelier && (
        <Atelier notes={notes} projets={actifs} projetInitial={formProjet} nomDe={nomDe} auteur={comptes.find((c) => c.id === moi)?.nom}
          onAjouter={async (q) => !!(await act.ajouterNote({ texte: q.texte, projet_id: q.projet_id, tache: q.tache || null, tache_nom: q.tache_nom || null, destinataire: q.destinataire, fournisseur: q.fournisseur || null, atelier: true, statut: "todo", ordre: ordreEnQueue(notes) }))}
          onRepondre={(n, reponse) => void act.modifier(n.id, { statut: "done", reponse: reponse || null })}
          onRouvrir={(n) => void act.modifier(n.id, { statut: "todo" })}
          onDeplacer={(n, ordre) => void act.modifier(n.id, { ordre })}
          onModifierQuestion={(n, c) => { void act.modifier(n.id, c); toast.success("Question modifiée"); }}
          onPosee={(n) => void act.modifier(n.id, { statut: n.statut === "in_progress" ? "todo" : "in_progress" })}
          onSupprimer={async (n) => { if (await act.mettreCorbeille(n.id)) toast("Question supprimée", { action: { label: "Annuler", onClick: () => act.restaurer(n.id) }, duration: 6000 }); }}
          onRenommerTache={async (g, c) => { await act.modifierPlusieurs([...g.enAttente, ...g.reglees].map((n) => n.id), { tache: c.tache || null, tache_nom: c.nom || null }); toast.success("Tâche modifiée"); }}
          onSupprimerTache={async (g) => { await act.supprimerPlusieurs([...g.enAttente, ...g.reglees]); toast.success("Tâche supprimée"); }} />
      )}
      <section className={cn("min-w-0 space-y-4 max-lg:order-2", (retenir || atelier || astuces) && "hidden")}>
        <div className="panel flex flex-wrap items-center gap-2 p-3">
          <div role="tablist" aria-label="Vue" className="flex max-w-full overflow-x-auto max-md:hidden whitespace-nowrap rounded-md border border-border p-0.5 text-sm">
            {([["aujourdhui", `Aujourd'hui${aujourdhui ? ` · ${aujourdhui}` : ""}`], ["actives", "Toutes"], ["archivees", "Archivées"], ["corbeille", `Corbeille${nbCorbeille ? ` · ${nbCorbeille}` : ""}`]] as [Vue, string][]).map(([v, l]) => (
              <button key={v} role="tab" aria-selected={f.vue === v} data-state={f.vue === v ? "active" : "inactive"} onClick={() => maj({ vue: v })}
                className={cn("rounded px-2 py-2 md:py-1", f.vue === v ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}>{l}</button>
            ))}
          </div>
          <div className="relative min-w-0 flex-1 md:min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input ref={recherche} className="pl-9 pr-8" placeholder={telephone ? "Rechercher" : "Rechercher une note"} aria-label="Rechercher une note" value={f.q} onChange={(e) => maj({ q: e.target.value })} onKeyDown={(e) => e.key === "Escape" && maj({ q: "" })} />
            <kbd className="pointer-events-none absolute right-2.5 max-md:hidden top-1/2 -translate-y-1/2 rounded border border-border px-1.5 font-mono text-[10px] text-muted-foreground">/</kbd>
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button size="sm" variant="outline" className="min-h-9 gap-1.5" aria-label={nbFiltres ? `Filtres, ${nbFiltres} actif${nbFiltres > 1 ? "s" : ""}` : "Filtres"}>
                <SlidersHorizontal className="size-4" aria-hidden="true" /><span className="max-md:sr-only">Filtres</span>{nbFiltres > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{nbFiltres}</span>}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" collisionPadding={16} className="w-64 space-y-3">
              <div className="space-y-1">
                <Label htmlFor="filtre-statut" className="text-xs text-muted-foreground">Statut</Label>
                <select id="filtre-statut" className="field w-full" value={f.statut} onChange={(e) => maj({ statut: e.target.value as Statut | "tous" })}>
                  <option value="tous">Tous statuts</option>
                  {STATUTS.map((s) => <option key={s} value={s}>{LIBELLE[s]}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="filtre-pour" className="text-xs text-muted-foreground">Pour</Label>
                <select id="filtre-pour" className="field w-full" value={f.pour ?? ""} onChange={(e) => maj({ pour: e.target.value })}>
                  <option value="">Tout le monde</option>
                  {personnesPour.map(([cle, nom]) => <option key={cle} value={cle}>{nom}</option>)}
                </select>
              </div>
              <button type="button" aria-pressed={!!f.avecReponse} title="Seulement les notes avec une réponse" onClick={() => maj({ avecReponse: !f.avecReponse })}
                className={cn("flex min-h-9 w-full items-center gap-1.5 rounded-md border border-border px-2.5 text-sm hover:bg-muted", f.avecReponse && "bg-muted font-medium text-foreground")}>
                <MessageSquareText className="size-3.5" aria-hidden="true" />Avec réponse
              </button>
              <div className="space-y-1">
                <Label htmlFor="filtre-tri" className="text-xs text-muted-foreground">Tri</Label>
                <select id="filtre-tri" className="field w-full" value={triFixe ? "echeance" : f.tri} disabled={triFixe} onChange={(e) => maj({ tri: e.target.value as Tri })}>
                  <option value="manuel">Manuel (par défaut)</option>
                  <option value="recent">Récent</option>
                  <option value="echeance">Échéance</option>
                </select>
              </div>
              {nbFiltres > 0 && (
                <Button type="button" variant="ghost" size="sm" className="-mb-1 h-8 w-full gap-1.5 text-muted-foreground"
                  onClick={() => maj({ statut: "tous", avecReponse: false, pour: "", ...(triFixe ? {} : { tri: "manuel" as Tri }) })}>
                  <RotateCcw className="size-3.5" aria-hidden="true" />Réinitialiser les filtres et le tri
                </Button>
              )}
            </PopoverContent>
          </Popover>
          <div className="ml-auto flex gap-2">
            <Button size="sm" className="gap-1.5 max-md:hidden" onClick={() => pdf(false)}><FileDown className="size-4" /> PDF</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" aria-label="Autres actions de la liste" title="PDF en couleurs, nettoyer"><MoreHorizontal className="size-4" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {telephone && <DropdownMenuItem onSelect={() => pdf(false)}><FileDown className="mr-2 size-4" aria-hidden="true" />PDF</DropdownMenuItem>}
                <DropdownMenuItem onSelect={() => pdf(true)}><Palette className="mr-2 size-4" aria-hidden="true" />PDF en couleurs</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setNettoyer(true)}><Sparkles className="mr-2 size-4" aria-hidden="true" />Nettoyer (archiver les notes réglées depuis 7 jours)</DropdownMenuItem>
                {telephone && <>
                  <DropdownMenuItem onSelect={() => maj({ vue: f.vue === "archivees" ? "actives" : "archivees" })}><Archive className="mr-2 size-4" aria-hidden="true" />{f.vue === "archivees" ? "Revenir aux notes" : "Notes archivées"}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => maj({ vue: f.vue === "corbeille" ? "actives" : "corbeille" })}><Trash2 className="mr-2 size-4" aria-hidden="true" />{f.vue === "corbeille" ? "Revenir aux notes" : `Corbeille${nbCorbeille ? ` · ${nbCorbeille}` : ""}`}</DropdownMenuItem>
                </>}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {telephone && (
          <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none]" role="group" aria-label="Filtrer par projet" data-pastilles>
            {[{ id: "", nom: "Tous", n: vivantes.length }, { id: PERSO, nom: "Perso", n: nbProjet(PERSO) }, ...actifs.map((p) => ({ id: p.id, nom: nomProjet(p), n: nbProjet(p.id) }))].map((x) => {
              const actif = x.id ? f.projets.length === 1 && f.projets[0] === x.id : f.projets.length === 0;
              return (
                <button key={x.id || "tous"} type="button" aria-pressed={actif} onClick={(e) => (x.id ? cliqueProjet(x.id, e) : maj({ projets: [] }))}
                  className={cn("inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm", actif ? "border-[var(--app)] bg-[var(--app)] font-medium text-white" : "border-border bg-card text-foreground")}>
                  {x.nom}<span className={cn("text-xs tabular-nums", actif ? "text-white/80" : "text-muted-foreground")}>{x.n}</span>
                </button>
              );
            })}
            {f.projets.length === 1 && f.projets[0] !== PERSO && projetDe.get(f.projets[0]) && (
              <button type="button" className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-sm" onClick={() => setProjetOuvert({ p: projetDe.get(f.projets[0])!, open: true })}>
                <Settings2 className="size-4" aria-hidden="true" />Équipe
              </button>
            )}
            <button type="button" className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-full border border-dashed border-border px-3.5 text-sm text-muted-foreground" onClick={() => setProjetOuvert({ p: null, open: true })}>
              <Plus className="size-4" aria-hidden="true" />Projet
            </button>
          </div>
        )}
        {telephone && (f.vue === "archivees" || f.vue === "corbeille") && (
          <p className="note-check" role="status">{f.vue === "archivees" ? "Notes archivées" : "Corbeille : les notes y restent 30 jours"} · <button className="underline underline-offset-2" onClick={() => maj({ vue: "actives" })}>revenir aux notes</button></p>
        )}

        {enRetard > 0 && f.vue === "actives" && (
          <p className="note-check" role="status">{enRetard} note{enRetard > 1 ? "s" : ""} en retard · <button className="underline underline-offset-2" onClick={() => maj({ tri: "echeance" })}>trier par échéance</button></p>
        )}

        {rechercheElargie(f) && <p className="text-xs text-muted-foreground" role="status">Recherche dans toutes les notes, archivées comprises.</p>}

        {visibles.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
            <Inbox className="mx-auto mb-2 size-7 opacity-50" />
            {f.vue === "corbeille" ? "La corbeille est vide. Les notes y restent 30 jours." : f.vue === "aujourdhui" ? "Rien d'urgent aujourd'hui : aucune note en retard, du jour ou confiée à vous." : f.vue === "archivees" ? "Aucune note archivée." : f.q ? `Aucune note ne correspond à « ${f.q} ».` : "Aucune note pour le moment. Utilisez « Nouvelle note » (raccourci N)."}
          </div>
        ) : (
          <ul className="panel divide-y divide-border overflow-hidden">
            {affichees.map((n) => (
              <LigneNote key={n.id} n={n} mots={motsRecherche(f.q)} projet={nomDe(n.projet_id)} pour={personne(n.pour) ?? n.pour_nom ?? null} auteur={n.projet_id && n.auteur !== moi ? personne(n.auteur) : null}
                glisser={glisserActif} enGlisse={glisse === n.id} survol={survol === n.id && glisse !== n.id}
                onDragStart={() => setGlisse(n.id)} onDragOver={() => glisse && setSurvol(n.id)} onDragEnd={() => { setGlisse(null); setSurvol(null); }}
                onDrop={() => { if (glisse && glisse !== n.id) act.modifier(glisse, { ordre: ordreAvant(visibles, n.id, glisse) }); setGlisse(null); setSurvol(null); }}
                onStatut={() => statutSuivant(n)}
                onFlash={() => act.modifier(n.id, { flash: !n.flash })}
                onModifier={() => { setVersReponse(false); setEdition(n); }}
                onArchiver={() => act.modifier(n.id, { archive: !n.archive })}
                onSupprimer={() => supprimer(n)}
                onRestaurer={() => act.restaurer(n.id)}
                onDetruire={() => act.supprimerDefinitivement(n)}
                onAjouterImage={async (f) => { const libres = MAX_IMAGES - (n.images?.length ?? 0); const l = f.filter((x) => x.type.startsWith("image/")).slice(0, libres); if (!l.length) return; try { await act.ajouterImages(n, await Promise.all(l.map(compresser))); } catch { toast.error("Cette image n'a pas pu être préparée."); } }}
                onRetirerImage={(c) => act.retirerImage(n, c)} />
            ))}
          </ul>
        )}
        {visibles.length > affichees.length && (
          <div className="text-center">
            <Button variant="outline" onClick={() => setLimite((l) => l + PAGE)}>Afficher la suite ({visibles.length - affichees.length} restante{visibles.length - affichees.length > 1 ? "s" : ""})</Button>
          </div>
        )}
      </section>

      {edition && <EditionDialog note={edition} versReponse={versReponse} projets={actifs} equipeDe={equipeDe} personne={personne} noms={nomsLibres} onClose={() => { setEdition(null); setVersReponse(false); }}
        onSave={async (c) => { if (await act.modifier(edition.id, c)) { setEdition(null); setVersReponse(false); } }} />}
      <ProjetDialog open={projetOuvert.open} onOpenChange={(o) => setProjetOuvert((x) => ({ ...x, open: o }))} projet={projetOuvert.p ? projetDe.get(projetOuvert.p.id) ?? null : null}
        onCree={(id) => { setFormProjet(id); setF((x) => ({ ...x, projets: [id] })); }} />
      <RepriseDialog plan={reprise} onClose={() => setReprise(null)} />
      {telephone && !formOuvert && !atelier && !retenir && !astuces && (
        <button type="button" aria-label="Nouvelle note" data-plus
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-40 grid size-14 place-items-center rounded-full bg-[var(--app)] text-white shadow-lg active:scale-95"
          onClick={() => {
            // flushSync : le formulaire est affiche tout de suite, le focus reste dans le geste (clavier de l'iPhone)
            flushSync(() => setFormOuvert(true));
            window.scrollTo({ top: 0 });
            saisie.current?.focus();
          }}>
          <Plus className="size-6" aria-hidden="true" />
        </button>
      )}
      {telephone && (
        <nav aria-label="Sections de Check" className="barre-bas fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
          {([
            ["notes", "Notes", StickyNote, 0, !atelier && !retenir && !astuces && f.vue !== "aujourdhui", () => { setAtelier(false); setRetenir(false); setAstuces(false); if (f.vue === "aujourdhui") maj({ vue: "actives" }); }],
            ["jour", "Aujourd'hui", CalendarCheck, aujourdhui, !atelier && !retenir && !astuces && f.vue === "aujourdhui", () => { setAtelier(false); setRetenir(false); setAstuces(false); maj({ vue: "aujourdhui" }); }],
            ["questions", "Questions", ListChecks, nbAtelier, atelier, () => { setAtelier(true); setRetenir(false); setAstuces(false); setFormOuvert(false); }],
            ["retenir", "À retenir", Pin, nbRetenir, retenir, () => { setRetenir(true); setAtelier(false); setAstuces(false); setFormOuvert(false); }],
            ["astuces", "Astuces", Lightbulb, nbAstuces, astuces, () => { setAstuces(true); setAtelier(false); setRetenir(false); setFormOuvert(false); }],
          ] as [string, string, typeof Pin, number, boolean, () => void][]).map(([k, l, Icone, nb, actif, go]) => (
            <button key={k} type="button" aria-current={actif ? "page" : undefined} data-onglet={k} onClick={() => { go(); window.scrollTo({ top: 0 }); }}
              className={cn("relative flex min-h-[3.75rem] flex-col items-center justify-center gap-0.5 text-[11px]", actif ? "font-semibold text-[var(--app-ink)]" : "text-muted-foreground")}>
              <Icone className="size-5" aria-hidden="true" />{l}
              {nb > 0 && <span className="absolute left-1/2 top-1.5 ml-2 min-w-[1.1rem] rounded-full bg-[var(--app)] px-1 text-center text-[10px] font-semibold leading-[1.1rem] text-white">{nb}</span>}
            </button>
          ))}
        </nav>
      )}
      <Dialog open={nettoyer} onOpenChange={setNettoyer}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Nettoyer ?</DialogTitle>
            <DialogDescription>{aNettoyer(notes).length} note(s) réglée(s) depuis plus de 7 jours seront archivées. Elles restent dans « Archivées ».</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNettoyer(false)}>Annuler</Button>
            <Button onClick={async () => { const l = aNettoyer(notes); await act.modifierPlusieurs(l.map((n) => n.id), { archive: true }); setNettoyer(false); toast.success(l.length ? `${l.length} note(s) archivée(s)` : "Rien à nettoyer"); }}>Nettoyer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const AUTRE = "__autre__";
/** Choix de la personne : un membre du projet, ou un nom libre (collegue sans compte). */
function ChoixPour(p: { id?: string; ariaLabel?: string; valeur: string; nom: string; onValeur: (v: string) => void; onNom: (v: string) => void; equipe: string[]; personne: (id: string | null) => string | null;
  noms: string[]; disabled?: boolean; title?: string; libelleVide: string; prefixe: string; classe: string; classeNom: string }) {
  return (
    <>
      <select id={p.id} className={p.classe} aria-label={p.ariaLabel} value={p.valeur} disabled={p.disabled} title={p.title} onChange={(e) => p.onValeur(e.target.value)}>
        <option value="">{p.libelleVide}</option>
        {p.equipe.map((id) => <option key={id} value={id}>{p.prefixe}{(p.personne(id) ?? "").replace(/^./, (c) => c.toUpperCase())}</option>)}
        <option value={AUTRE}>{p.prefixe}Autre personne (sans compte)</option>
      </select>
      {p.valeur === AUTRE && !p.disabled && (
        <ChampNom className={p.classeNom} suggestions={p.noms} placeholder="Nom de la personne" ariaLabel="Nom de la personne sans compte" valeur={p.nom} onChange={p.onNom} />
      )}
    </>
  );
}

function LigneProjet({ nom, detail, n, actif, onClick, onReglages }: { nom: string; detail?: string; n: number; actif: boolean; onClick: (e: React.MouseEvent) => void; onReglages?: () => void }) {
  return (
    <li className={cn("group flex items-center gap-1 rounded-md", actif ? "bg-muted" : "hover:bg-muted/60")}>
      <button className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2 py-2.5 text-left md:py-1.5" onClick={onClick} aria-pressed={actif}>
        <span className="min-w-0">
          <span className={cn("block truncate", actif && "font-medium")}>{nom}</span>
          {detail && <span className="block text-xs text-muted-foreground">{detail}</span>}
        </span>
        <span className="text-xs tabular-nums text-muted-foreground">{n}</span>
      </button>
      {onReglages ? (
        <button className="mr-1 rounded p-3 text-muted-foreground opacity-60 md:p-1 hover:bg-background hover:text-foreground group-hover:opacity-100" onClick={onReglages} aria-label={`Projet et équipe : ${nom}`}>
          <Settings2 className="size-3.5" />
        </button>
      ) : (
        <span aria-hidden="true" className="mr-1 w-[38px] shrink-0 md:w-[22px]" />
      )}
    </li>
  );
}

function LigneNote(props: {
  n: Note; mots: string[]; projet: string; pour: string | null; auteur: string | null; glisser: boolean; enGlisse: boolean; survol: boolean;
  onDragStart: () => void; onDragOver: () => void; onDragEnd: () => void; onDrop: () => void;
  onStatut: () => void; onFlash: () => void; onModifier: () => void; onArchiver: () => void; onSupprimer: () => void; onRestaurer: () => void; onDetruire: () => void;
  onAjouterImage: (f: File[]) => void; onRetirerImage: (chemin: string) => void;
}) {
  const fichier = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState(false);
  const { n } = props;
  const ligne = useRef<HTMLLIElement>(null);
  const clignote = n.flash && n.statut !== "done" && !n.supprime_le;
  // Toutes les notes urgentes pulsent ensemble : on cale l'animation sur l'horloge commune de la page (1,6 s, comme le CSS),
  // y compris pour une note qu'on vient de marquer urgente alors que les autres clignotent deja
  useEffect(() => {
    if (!clignote) return;
    const t = document.timeline.currentTime;
    if (typeof t !== "number") return;
    for (const a of ligne.current?.getAnimations() ?? []) a.currentTime = t % 1600;
  }, [clignote]);
  const ech = etatEcheance(n.echeance);
  const retard = ech === "retard" && n.statut !== "done";
  const proche = ech === "proche" && n.statut !== "done";
  const corbeille = !!n.supprime_le;
  const btn = "inline-flex size-11 items-center justify-center rounded md:size-7 text-muted-foreground hover:bg-muted hover:text-foreground";
  return (
    <li data-note={n.id} draggable={props.glisser}
      onDragStart={(e) => { if (!props.glisser) return; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", n.id); props.onDragStart(); }}
      onDragOver={(e) => { if (!props.glisser) return; e.preventDefault(); props.onDragOver(); }}
      onDrop={(e) => { if (!props.glisser) return; e.preventDefault(); props.onDrop(); }}
      onDragEnd={props.onDragEnd}
      className={cn("group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 text-sm md:grid-cols-[1.25rem_9rem_6.5rem_minmax(0,1fr)_9.5rem_auto] md:py-2",
        retard && "bg-[color-mix(in_oklab,var(--destructive)_5%,transparent)]", props.enGlisse && "opacity-40", props.survol && "shadow-[inset_0_2px_0_var(--app)]",
        n.flash && n.statut !== "done" && !corbeille && "flash-row")}
      ref={ligne}>
      <span className={cn("text-muted-foreground/60 max-md:hidden", props.glisser ? "cursor-grab hover:text-foreground" : "opacity-30")} title={props.glisser ? "Glisser pour réordonner" : "Vue Toutes en tri manuel pour réordonner"} aria-hidden="true">
        <GripVertical className="size-3.5" />
      </span>
      <span className="min-w-0 truncate text-xs text-muted-foreground" title={props.projet}>{props.projet}</span>
      <button onClick={props.onStatut} disabled={corbeille} className="inline-flex min-h-9 w-fit items-center gap-1.5 rounded-full border border-border px-2.5 py-0.5 text-xs hover:bg-muted md:min-h-0 md:px-2"
        title="Cliquer pour passer au statut suivant" aria-label={`Statut : ${LIBELLE[n.statut]}. Passer au suivant`}>
        <span className="size-2 rounded-full" style={{ background: DOT[n.statut] }} />{LIBELLE[n.statut]}
      </button>
      <div className="col-span-2 min-w-0 md:col-span-1">
        <p className={cn("whitespace-pre-wrap break-words", n.statut === "done" && "text-muted-foreground line-through")}><Surligne texte={n.texte} mots={props.mots} /></p>
        {reponseDe(n) && (
          <p className="mt-1 flex items-start gap-1.5 rounded-md border border-[var(--st-done)]/30 bg-[color-mix(in_oklab,var(--st-done)_8%,transparent)] px-2 py-1 text-[13px] text-foreground" data-reponse>
            <span className="mt-px shrink-0 text-xs font-semibold uppercase tracking-wide text-[var(--app-ink)]">Réponse</span>
            <span className="whitespace-pre-wrap break-words"><Surligne texte={reponseDe(n)} mots={props.mots} /></span>
          </p>
        )}
        <Miniatures chemins={n.images ?? []} modifiable={!corbeille} onRetirer={props.onRetirerImage} />
        {(props.pour || props.auteur) && (
          <p className="mt-0.5 text-xs text-muted-foreground">
            {props.pour && <span className="font-medium text-[var(--app-ink)]">Pour {props.pour}</span>}
            {props.pour && props.auteur && " · "}
            {props.auteur && <>par {props.auteur}</>}
          </p>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs leading-tight tabular-nums text-muted-foreground md:col-span-1 md:flex-col md:items-end md:text-xs">
        <span className="inline-flex items-center gap-1 transition-opacity md:[@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100" title={`Créée le ${fmtDate(n.created_at)}`}><Clock className="size-3" aria-hidden="true" /> <span className="sr-only">Créée le </span><span className="md:hidden">{fmtCourt(n.created_at)}</span><span className="max-md:hidden">{fmtDate(n.created_at)}</span></span>
        {n.statut === "done" && n.regle_le ? (
          <span className="inline-flex items-center gap-1" style={{ color: "var(--st-done)" }}><Check className="size-3" /> Réglée le {fmtDate(n.regle_le)}</span>
        ) : n.echeance ? (
          <span className={cn(retard && "font-semibold text-destructive", proche && "text-[var(--st-todo)]")}>Échéance {fmtJour(n.echeance)}</span>
        ) : null}
      </div>
      <div className="flex items-center justify-end">
        {corbeille ? (
          <>
            <button className={btn} onClick={props.onRestaurer} aria-label="Restaurer la note" title="Restaurer"><RotateCcw className="size-3.5" /></button>
            <button className={cn(btn, "text-destructive hover:text-destructive")} onClick={props.onDetruire} aria-label="Supprimer définitivement" title="Supprimer définitivement"><Trash2 className="size-3.5" /></button>
          </>
        ) : (
          <>
            <button className={cn(btn, n.flash && "text-[#EA580C]")} onClick={props.onFlash} aria-pressed={n.flash} aria-label={n.flash ? "Retirer l'urgence" : "Marquer comme urgent"} title={n.flash ? "Retirer l'urgence" : "Urgent"}>
              <Zap className={cn("size-3.5", n.flash && "fill-current")} />
            </button>
            <button className={btn} onClick={props.onModifier} aria-label="Modifier la note" title="Modifier"><Pencil className="size-3.5" /></button>
            <input ref={fichier} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-label="Ajouter une image à la note" onChange={(e) => { props.onAjouterImage([...(e.target.files ?? [])]); e.target.value = ""; }} />
            {/* Ordinateur : les actions rares apparaissent au survol, la corbeille loin de l'archivage */}
            <span className="flex items-center transition-opacity max-md:hidden md:[@media(hover:hover)]:opacity-0 has-[:focus-visible]:opacity-100 group-hover:opacity-100">
              {(n.images?.length ?? 0) < MAX_IMAGES && <button className={btn} onClick={() => fichier.current?.click()} aria-label="Ajouter une image" title="Ajouter une photo ou une capture"><ImagePlus className="size-3.5" /></button>}
              <button className={btn} onClick={props.onArchiver} aria-label={n.archive ? "Désarchiver" : "Archiver"} title={n.archive ? "Désarchiver" : "Archiver"}>
                {n.archive ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />}
              </button>
              <button className={cn(btn, "ml-2 text-destructive hover:text-destructive")} onClick={props.onSupprimer} aria-label="Mettre à la corbeille" title="Corbeille"><Trash2 className="size-3.5" /></button>
            </span>
            {/* Telephone : menu « ⋯ » pour les actions rares */}
            <span className="relative md:hidden" onKeyDown={(e) => e.key === "Escape" && setMenu(false)}>
              <button className={btn} onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-haspopup="menu" aria-label="Plus d'actions" title="Plus d'actions"><MoreHorizontal className="size-4" /></button>
              {menu && (
                <>
                  <button type="button" className="fixed inset-0 z-40 cursor-default" aria-label="Fermer le menu" tabIndex={-1} onClick={() => setMenu(false)} />
                  <div role="menu" className="absolute right-0 top-full z-50 mt-1 w-52 rounded-md border border-border bg-popover p-1 text-sm shadow-md">
                    {(n.images?.length ?? 0) < MAX_IMAGES && <button role="menuitem" className="flex min-h-11 w-full items-center gap-2 rounded px-2 hover:bg-muted" onClick={() => { setMenu(false); fichier.current?.click(); }}><ImagePlus className="size-4" aria-hidden="true" />Ajouter une photo</button>}
                    <button role="menuitem" className="flex min-h-11 w-full items-center gap-2 rounded px-2 hover:bg-muted" onClick={() => { setMenu(false); props.onArchiver(); }}>{n.archive ? <ArchiveRestore className="size-4" aria-hidden="true" /> : <Archive className="size-4" aria-hidden="true" />}{n.archive ? "Désarchiver" : "Archiver"}</button>
                    <button role="menuitem" className="flex min-h-11 w-full items-center gap-2 rounded px-2 text-destructive hover:bg-muted" onClick={() => { setMenu(false); props.onSupprimer(); }}><Trash2 className="size-4" aria-hidden="true" />Corbeille</button>
                  </div>
                </>
              )}
            </span>
          </>
        )}
      </div>
    </li>
  );
}

function EditionDialog({ note, projets, equipeDe, personne, noms, onClose, onSave, versReponse = false }: {
  versReponse?: boolean;
  note: Note; projets: Projet[]; equipeDe: (pid: string | null) => string[]; personne: (id: string | null) => string | null; noms: string[];
  onClose: () => void; onSave: (c: Partial<Note>) => void;
}) {
  const [texte, setTexte] = useState(note.texte);
  const [projet, setProjet] = useState(note.projet_id ?? PERSO);
  const [statut, setStatut] = useState<Statut>(note.statut);
  const [echeance, setEcheance] = useState(note.echeance ?? "");
  const [pour, setPour] = useState(note.pour ?? (note.pour_nom ? AUTRE : ""));
  const [pourNom, setPourNom] = useState(note.pour_nom ?? "");
  const [reponse, setReponse] = useState(note.reponse ?? "");
  const equipe = equipeDe(projet);
  const nomSaisi = projet !== PERSO && pour === AUTRE ? pourNom.trim() : "";
  const nomFinal = nomSaisi ? { pour_nom: nomSaisi } : note.pour_nom ? { pour_nom: null } : {}; // n'envoie la colonne que si besoin
  const [voirHisto, setVoirHisto] = useState(false);
  const histo = useHistorique(note.id, voirHisto);
  const nomPersonne = (id: string | null) => personne(id) ?? "Un collègue";
  const nomDuProjet = (id: string | null) => { const p = projets.find((x) => x.id === id); return id ? (p ? nomProjet(p) : "un projet") : "Perso"; };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg" onOpenAutoFocus={(e) => {
        // « Ajouter une réponse » : le curseur va directement dans le champ Réponse (a la fin du texte deja ecrit), pas dans le texte de la note
        if (!versReponse) return;
        e.preventDefault();
        const place = () => { const r = document.getElementById("e-reponse") as HTMLTextAreaElement | null; if (r && document.activeElement !== r) { r.focus(); r.setSelectionRange(r.value.length, r.value.length); } };
        place(); setTimeout(place, 120);
      }}>
        <DialogHeader>
          <DialogTitle>Modifier la note</DialogTitle>
          <DialogDescription className="sr-only">Texte, projet, statut, échéance et personne</DialogDescription>
        </DialogHeader>
        <form id="form-note" className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (texte.trim()) onSave({ texte: texte.trim(), projet_id: projet === PERSO ? null : projet, statut, echeance: echeance || null, pour: projet === PERSO || pour === AUTRE ? null : pour || null, ...nomFinal, reponse: reponse.trim() || null }); }}>
          <Textarea rows={4} aria-label="Texte de la note" value={texte} onChange={(e) => setTexte(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="e-projet">Projet</Label>
              <select id="e-projet" className="field" value={projet} onChange={(e) => { setProjet(e.target.value); setPour(""); }}>
                <option value={PERSO}>Perso</option>
                {projets.map((p) => <option key={p.id} value={p.id}>{nomProjet(p)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5"><Label htmlFor="e-statut">Statut</Label>
              <select id="e-statut" className="field" value={statut} onChange={(e) => setStatut(e.target.value as Statut)}>
                {STATUTS.map((s) => <option key={s} value={s}>{LIBELLE[s]}</option>)}
              </select>
            </div>
            <div className="space-y-1.5"><Label htmlFor="e-ech">Échéance</Label><Input id="e-ech" type="date" value={echeance} onChange={(e) => setEcheance(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="e-pour">Pour</Label>
              <ChoixPour id="e-pour" valeur={pour} nom={pourNom} onValeur={setPour} onNom={setPourNom} equipe={equipe} personne={personne} noms={noms} disabled={projet === PERSO} libelleVide="Personne" prefixe="" classe="field" classeNom="mt-2" />
            </div>
          </div>
          {statut === "done" && (
            <div className="space-y-1.5">
              <Label htmlFor="e-reponse">Réponse <span className="font-normal text-muted-foreground">(facultatif)</span></Label>
              <Textarea id="e-reponse" rows={2} maxLength={500} autoFocus={versReponse} placeholder="Ce qu'il faut retenir, pour l'équipe"
                value={reponse} onChange={(e) => setReponse(e.target.value)} />
              <p className="text-xs text-muted-foreground">{reponse.length} / 500 · visible par ceux qui voient la note.</p>
            </div>
          )}
          {projet !== (note.projet_id ?? PERSO) && <p className="note-check">{projet === PERSO ? "La note deviendra perso : l'équipe ne la verra plus." : "La note sera visible par l'équipe de ce projet."}</p>}
        </form>
        <div className="text-sm">
          <button type="button" className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground" aria-expanded={voirHisto} onClick={() => setVoirHisto((v) => !v)}>
            {voirHisto ? "Masquer l'historique" : "Voir l'historique des changements"}
          </button>
          {voirHisto && (
            <div className="mt-2 max-h-44 overflow-y-auto rounded-md border border-border p-2" data-histo>
              {histo.isLoading ? <p className="text-xs text-muted-foreground">Chargement…</p>
                : histo.isError ? <p className="text-xs text-muted-foreground">L'historique n'est pas encore activé (script SQL « check-historique.sql » à lancer une fois).</p>
                : !histo.data?.length ? <p className="text-xs text-muted-foreground">Aucun changement depuis la création.</p>
                : <ul className="space-y-1.5 text-xs">{histo.data.map((e) => (
                    <li key={e.id}><span className="font-medium">{nomPersonne(e.user_id)}</span> · <span className="tabular-nums text-muted-foreground">{new Date(e.le).toLocaleString("fr-CH", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span><br />{decrire(e, nomPersonne, nomDuProjet)}</li>
                  ))}</ul>}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button type="submit" form="form-note" disabled={!texte.trim()}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
