import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, FileDown, GripVertical, ListChecks, MessageSquareText, Pencil, PencilLine, RotateCcw, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DESTS, LIBELLE_DEST, destDe, estRappel, etiquetteDest, filtrerDest, groupesAtelier, nomProjet, ordreApres, ordreAvant, sansAccents, type Dest, type GroupeAtelier, type Note, type Projet } from "@/lib/notes";

const CLE_REPLIS = "check:taches-ouvertes";
const libelleTache = (t: string) => (t ? `Tâche ${t}` : "Sans numéro de tâche");
const titreTache = (g: { tache: string; nom: string }) => libelleTache(g.tache) + (g.nom ? ` · ${g.nom}` : "");
/** Titre du PDF d'une tâche : les destinataires réellement présents (« atelier et montage », « atelier, montage et fournisseur »…). */
const titreSelonDest = (g: GroupeAtelier) => {
  const toutes = [...g.enAttente, ...g.reglees];
  const presents = DESTS.filter((d) => d !== "rappel" && toutes.some((n) => destDe(n) === d)).map((d) => LIBELLE_DEST[d].toLowerCase());
  if (!presents.length) return "Rappels";
  return `Questions ${presents.length > 1 ? `${presents.slice(0, -1).join(", ")} et ${presents[presents.length - 1]}` : presents[0]}`;
};
/** « 2 questions en attente (dont 1 posée) · 1 rappel · 3 réglées » */
const resume = (g: GroupeAtelier) => {
  const q = g.enAttente.filter((n) => !estRappel(n)), r = g.enAttente.length - q.length, posees = q.filter((n) => n.statut === "in_progress").length;
  const parts = [q.length ? `${plur(q.length, "question")} en attente${posees ? ` (dont ${posees} posée${posees > 1 ? "s" : ""})` : ""}` : "", r ? plur(r, "rappel") : "", !g.enAttente.length ? "Tout est réglé" : "", g.reglees.length ? plur(g.reglees.length, "réglée") : ""].filter(Boolean);
  return parts.join(" · ");
};
const plur = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;
const lireEtat = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(CLE_REPLIS) ?? "{}") ?? {}; } catch { return {}; } };

/** Page « Questions Tâches » : les questions a poser a l'atelier ou aux monteurs, par projet et par tache, avec export PDF. */
export function Atelier({ notes, projets, projetInitial, nomDe, auteur, onAjouter, onRepondre, onRouvrir, onPosee, onDeplacer, onModifierQuestion, onSupprimer, onSupprimerTache, onRenommerTache }: {
  notes: Note[]; projets: Projet[]; projetInitial: string; nomDe: (id: string | null) => string; auteur?: string;
  onAjouter: (q: { texte: string; projet_id: string; tache: string; tache_nom: string; destinataire: Dest; fournisseur: string }) => Promise<boolean>;
  onRepondre: (n: Note, reponse: string) => void; onRouvrir: (n: Note) => void; onPosee: (n: Note) => void; onDeplacer: (n: Note, ordre: number) => void; onModifierQuestion: (n: Note, champs: { texte: string; destinataire: Dest; fournisseur: string | null }) => void; onSupprimer: (n: Note) => void; onSupprimerTache: (g: GroupeAtelier) => Promise<void>; onRenommerTache: (g: GroupeAtelier, c: { tache: string; nom: string }) => Promise<void>;
}) {
  const [projet, setProjet] = useState(projets.some((p) => p.id === projetInitial) ? projetInitial : projets[0]?.id ?? "");
  const [tache, setTache] = useState("");
  const [texte, setTexte] = useState("");
  const [nom, setNom] = useState("");
  const [dest, setDest] = useState<Dest>("atelier");
  const [fournisseur, setFournisseur] = useState("");
  const [filtreDest, setFiltreDest] = useState<Dest[]>([]); // vide = tous les destinataires
  const [aRepondre, setARepondre] = useState<Note | null>(null);
  const [reponseSaisie, setReponseSaisie] = useState("");
  const [aEditer, setAEditer] = useState<Note | null>(null);
  const [texteEdit, setTexteEdit] = useState("");
  const [destEdit, setDestEdit] = useState<Dest>("atelier");
  const [fournEdit, setFournEdit] = useState("");
  const repondre = (n: Note) => { setARepondre(n); setReponseSaisie(n.reponse ?? ""); };
  const editer = (n: Note) => { setAEditer(n); setTexteEdit(n.texte); setDestEdit(destDe(n)); setFournEdit(n.fournisseur ?? ""); };
  const [aRenommer, setARenommer] = useState<GroupeAtelier | null>(null);
  const [nomSaisi, setNomSaisi] = useState("");
  const [numeroSaisi, setNumeroSaisi] = useState("");
  const [ouverts, setOuverts] = useState<Record<string, boolean>>(lireEtat);
  const [aSupprimer, setASupprimer] = useState<GroupeAtelier | null>(null);
  const [q, setQ] = useState("");
  const [glisse, setGlisse] = useState<string | null>(null);
  const [survol, setSurvol] = useState<string | null>(null);
  const recherche = useRef<HTMLInputElement>(null);
  const toutes = useMemo(() => groupesAtelier(notes, nomDe), [notes, nomDe]); // toutes les questions
  const tous = useMemo(() => filtrerDest(toutes, filtreDest), [toutes, filtreDest]); // apres le filtre de destinataire
  // Recherche : numero de tache, projet, questions et reponses (sans accents) ; la tache est montree entiere des qu'un mot s'y trouve
  const groupes = useMemo(() => {
    const mots = sansAccents(q).split(/\s+/).filter(Boolean);
    if (!mots.length) return tous;
    return tous.filter((g) => {
      const t = sansAccents([titreTache(g), nomDe(g.projet_id), ...[...g.enAttente, ...g.reglees].flatMap((n) => [n.texte, n.reponse ?? ""])].join(" "));
      return mots.every((m) => t.includes(m));
    });
  }, [tous, q, nomDe]);
  // « / » : place le curseur dans la recherche
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || /INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); recherche.current?.focus();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const tachesConnues = useMemo(() => [...new Set(toutes.filter((g) => g.projet_id === projet && g.tache).map((g) => g.tache))], [toutes, projet]);
  // Tache deja connue dans ce projet (meme numero) : on reprend son nom, sans le redemander
  const existante = tache.trim() ? toutes.find((g) => g.projet_id === projet && sansAccents(g.tache) === sansAccents(tache.trim())) : undefined;
  // PDF global : seulement les questions a poser sur place (atelier, montage) ; celles des fournisseurs se reglent par telephone ou mail
  const enAttente = filtrerDest(toutes, "tous").map((g) => ({ ...g, enAttente: g.enAttente.filter((n) => destDe(n) !== "fournisseur") })).filter((g) => g.enAttente.length);
  // Option du PDF global : y ajouter les questions deja reglees (avec leur reponse), toutes destinations confondues
  const [inclureReglees, setInclureReglees] = useState(false);
  const listeGlobale = inclureReglees
    ? filtrerDest(toutes, "tous").map((g) => ({ ...g, enAttente: g.enAttente.filter((n) => destDe(n) !== "fournisseur") })).filter((g) => g.enAttente.length || g.reglees.length)
    : enAttente;
  // Choix des taches du PDF global : on retient celles decochees, ainsi une nouvelle tache est cochee d'office
  const [exclues, setExclues] = useState<Set<string>>(() => new Set());
  const choisies = listeGlobale.filter((g) => !exclues.has(g.cle));
  const cocher = (cle: string, oui: boolean) => setExclues((e) => { const n = new Set(e); if (oui) n.delete(cle); else n.add(cle); return n; });
  const nbElements = (g: GroupeAtelier) => g.enAttente.length + (inclureReglees ? g.reglees.length : 0);
  // Ouverte par defaut tant qu'il reste des questions sans reponse, repliee quand tout est regle ; le choix de chacun est retenu sur ce poste
  const ouvert = (g: GroupeAtelier) => (q.trim() ? true : ouverts[g.cle] ?? g.enAttente.length > 0);
  const regler = (etat: Record<string, boolean>) => { setOuverts(etat); try { localStorage.setItem(CLE_REPLIS, JSON.stringify(etat)); } catch { /* stockage bloque */ } };
  const basculer = (g: GroupeAtelier) => regler({ ...ouverts, [g.cle]: !ouvert(g) });
  const toutOuvrir = (o: boolean) => regler(Object.fromEntries(toutes.map((g) => [g.cle, o])));

  const ajouter = async () => {
    if (!texte.trim() || !projet) return;
    if (await onAjouter({ texte: texte.trim(), projet_id: projet, tache: tache.trim(), tache_nom: existante ? existante.nom : nom.trim(), destinataire: dest, fournisseur: dest === "fournisseur" ? fournisseur.trim() : "" })) setTexte(""); // projet et tache restent : on enchaine les questions
  };

  /** « Tout » : seulement les questions en attente, a emporter. Une tache seule : toutes ses questions, les reglees avec leur reponse. */
  const pdf = async (liste: GroupeAtelier[], avecReglees = false, titrePdf?: string) => {
    if (!liste.length) return toast.error("Aucune question à exporter.");
    try {
      const { exportQuestionsPdf } = await import("@/lib/pdf-export");
      const sansQuestions = !liste.some((g) => g.enAttente.some((n) => !estRappel(n)) || (avecReglees && g.reglees.some((n) => !estRappel(n))));
      await exportQuestionsPdf(liste.map((g) => ({ projet: nomDe(g.projet_id), tache: g.tache, nom: g.nom,
        questions: g.enAttente.filter((n) => !estRappel(n)).map((n) => ({ texte: n.texte, dest: etiquetteDest(n) })),
        rappels: [...g.enAttente.filter(estRappel).map((n) => ({ texte: n.texte })), ...(avecReglees ? g.reglees.filter(estRappel).map((n) => ({ texte: n.texte, fait: true })) : [])],
        reglees: avecReglees ? g.reglees.filter((n) => !estRappel(n)).map((n) => ({ question: `${n.texte}  (${etiquetteDest(n)})`, reponse: n.reponse ?? "" })) : [] })), { auteur, titre: titrePdf ?? (sansQuestions ? "Rappels" : "Questions Tâches") });
    } catch { toast.error("Le PDF n'a pas pu être créé (polices non chargées)."); }
  };

  return (
    <section className="min-w-0 space-y-4 max-lg:order-2" aria-label="Questions Tâches">
      <div className="panel p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="card-title flex items-center gap-1.5"><ListChecks className="size-4" aria-hidden="true" />Questions Tâches</h2>
            <p className="mt-1 text-xs text-muted-foreground" style={{ textWrap: "balance" }}>Questions pour l'atelier, les monteurs ou un fournisseur, par tâche. Exportez en PDF, cochez la case une fois la question posée, puis saisissez la réponse.</p>
          </div>
          <div className="shrink-0">
            <Popover>
              <PopoverTrigger asChild>
                <Button size="sm" className="gap-1.5" disabled={!toutes.length} title="Choisir les tâches à mettre dans le PDF"><FileDown className="size-4" aria-hidden="true" />PDF<ChevronDown className="size-3.5 opacity-70" aria-hidden="true" /></Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 p-3" aria-label="Tâches à imprimer">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">Tâches à imprimer</p>
                  <div className="flex gap-2 text-xs">
                    <button type="button" className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" onClick={() => setExclues(new Set())}>Tout</button>
                    <button type="button" className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" onClick={() => setExclues(new Set(listeGlobale.map((g) => g.cle)))}>Aucun</button>
                  </div>
                </div>
                {listeGlobale.length ? (
                  <ul className="mt-2 max-h-64 space-y-0.5 overflow-y-auto">
                    {listeGlobale.map((g) => (
                      <li key={g.cle}>
                        <label className="flex cursor-pointer items-start gap-2 rounded-sm px-1.5 py-1 text-sm hover:bg-accent">
                          <input type="checkbox" className="mt-0.5 size-3.5 shrink-0 accent-[var(--primary)]" checked={!exclues.has(g.cle)} onChange={(e) => cocher(g.cle, e.target.checked)} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{titreTache(g)}</span>
                            <span className="block truncate text-xs text-muted-foreground">{nomDe(g.projet_id)}</span>
                          </span>
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground" title="Questions et rappels">{nbElements(g)}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-2 text-xs text-muted-foreground">Aucune question en attente.</p>}
                <label className="mt-2 flex cursor-pointer items-center gap-1.5 border-t pt-2 text-xs text-muted-foreground"><input type="checkbox" className="size-3.5 accent-[var(--primary)]" checked={inclureReglees} onChange={(e) => setInclureReglees(e.target.checked)} />Inclure les questions déjà réglées</label>
                <Button size="sm" className="mt-3 w-full gap-1.5" disabled={!choisies.length} onClick={() => void pdf(choisies, inclureReglees)}><FileDown className="size-4" aria-hidden="true" />{`Télécharger le PDF (${plur(choisies.length, "tâche")})`}</Button>
              </PopoverContent>
            </Popover>
          </div>
        </div>
        {projets.length === 0 ? (
          <p className="note-check mt-3">Créez d'abord un projet (« + Nouveau projet ») : les questions sont rangées par projet et par tâche.</p>
        ) : (
          <form className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)]" onSubmit={(e) => { e.preventDefault(); void ajouter(); }}>
            <select className="field" aria-label="Projet" value={projet} onChange={(e) => setProjet(e.target.value)}>
              {projets.map((p) => <option key={p.id} value={p.id}>{nomProjet(p)}</option>)}
            </select>
            <Input value={tache} maxLength={60} onChange={(e) => setTache(e.target.value)} placeholder="N° tâche" aria-label="Numéro de tâche" />
            {existante ? (
              <p className="self-center truncate text-xs text-muted-foreground" title="La question s'ajoute à cette tâche">Tâche existante{existante.nom ? <> : <strong className="text-foreground">{existante.nom}</strong></> : ""}</p>
            ) : (
              <Input value={nom} maxLength={80} onChange={(e) => setNom(e.target.value)} placeholder="Nom (facultatif)" aria-label="Nom de la tâche" />
            )}
            {tachesConnues.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs sm:col-span-3" aria-label="Tâches de ce projet">
                <span className="text-muted-foreground">Tâches du projet :</span>
                {tachesConnues.map((t) => (
                  <button key={t} type="button" aria-pressed={tache === t} onClick={() => setTache(t)}
                    className={`min-h-8 rounded-full border border-border px-3 hover:bg-muted ${tache === t ? "bg-muted font-medium" : ""}`}>{t}</button>
                ))}
              </div>
            )}
            <div className="grid gap-2 sm:col-span-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
              <select className="field" aria-label="Destinataire" value={dest} onChange={(e) => setDest(e.target.value as Dest)}>
                {DESTS.map((d) => <option key={d} value={d}>{LIBELLE_DEST[d]}</option>)}
              </select>
              {dest === "fournisseur"
                ? <Input value={fournisseur} maxLength={60} onChange={(e) => setFournisseur(e.target.value)} placeholder="Chez qui ? (ex. Schüco)" aria-label="Nom du fournisseur" />
                : <p className="self-center text-xs text-muted-foreground">{dest === "atelier" ? "À demander à l'atelier" : dest === "montage" ? "À demander aux monteurs" : "Remarque à ne pas oublier, sans réponse attendue"}</p>}
            </div>
            <div className="flex gap-2 sm:col-span-3">
              <Input className="min-w-0 flex-1" value={texte} maxLength={500} onChange={(e) => setTexte(e.target.value)} placeholder={dest === "rappel" ? "Votre rappel, Entrée pour ajouter" : "Votre question, Entrée pour ajouter"} aria-label={dest === "rappel" ? "Votre rappel" : "Votre question"} />
              <Button type="submit" disabled={!texte.trim()}>{dest === "rappel" ? "Ajouter le rappel" : "Ajouter la question"}</Button>
            </div>
          </form>
        )}
      </div>

      {toutes.length > 0 && (
        <div className="panel flex flex-wrap items-center gap-2 p-3">
          <div className="flex flex-wrap items-center gap-1.5 text-sm" role="group" aria-label="Filtrer par destinataire">
            {(["tous", ...DESTS] as const).map((d) => (
              <button key={d} type="button" data-filtre aria-pressed={d === "tous" ? !filtreDest.length : filtreDest.includes(d)} title={d === "tous" ? undefined : "Clic (ou Ctrl + clic) : ajoute ou retire ce destinataire"}
                onClick={() => setFiltreDest((f) => (d === "tous" ? [] : f.includes(d) ? f.filter((x) => x !== d) : [...f, d]))}
                className={`min-h-9 rounded-full border border-border px-3 hover:bg-muted ${(d === "tous" ? !filtreDest.length : filtreDest.includes(d)) ? "bg-muted font-medium text-foreground" : "text-muted-foreground"}`}>{d === "tous" ? "Tous" : LIBELLE_DEST[d]}</button>
            ))}
          </div>
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input ref={recherche} className="pl-9 pr-8" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQ("")}
              placeholder="Rechercher une tâche, une question" aria-label="Rechercher une tâche" />
            <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-border px-1.5 font-mono text-[10px] text-muted-foreground">/</kbd>
          </div>
        </div>
      )}

      {groupes.length > 1 && !q.trim() && (
        <div className="flex justify-end gap-3 text-xs text-muted-foreground">
          <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => toutOuvrir(true)}>Tout déplier</button>
          <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => toutOuvrir(false)}>Tout replier</button>
        </div>
      )}

      {groupes.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
          <MessageSquareText className="mx-auto mb-2 size-7 opacity-50" aria-hidden="true" />{q.trim() ? `Aucune tâche ne correspond à « ${q.trim()} ».` : "Aucune question pour le moment."}
        </div>
      ) : groupes.map((g) => {
        const o = ouvert(g);
        const corps = `corps-${g.cle.replace(/[^a-z0-9]/gi, "")}`;
        return (
          <section key={g.cle} className="panel overflow-hidden" data-tache={g.tache} aria-label={`${nomDe(g.projet_id)} · ${titreTache(g)}`}>
            <header className="flex items-center gap-2 px-3 py-1.5">
              <button type="button" className="flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted" aria-expanded={o} aria-controls={corps} onClick={() => basculer(g)}>
                {o ? <ChevronDown className="size-4 shrink-0" aria-hidden="true" /> : <ChevronRight className="size-4 shrink-0" aria-hidden="true" />}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{titreTache(g)} <span className="font-normal text-muted-foreground">· {nomDe(g.projet_id)}</span></span>
                  <span className="block text-xs text-muted-foreground">{resume(g)}</span>
                </span>
              </button>
              <Button size="sm" variant="outline" className="w-[7.5rem] shrink-0 gap-1.5" onClick={() => void pdf([g], true, titreSelonDest(g))} aria-label={`PDF de ${libelleTache(g.tache)}`}><FileDown className="size-3.5" aria-hidden="true" />PDF</Button>
              <button type="button" className="inline-flex size-10 shrink-0 md:size-8 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => { setARenommer(g); setNomSaisi(g.nom); setNumeroSaisi(g.tache); }} aria-label={`Modifier ${libelleTache(g.tache)}`} title="Modifier le numéro ou le nom de la tâche"><PencilLine className="size-3.5" /></button>
              <button type="button" className="inline-flex size-10 shrink-0 md:size-8 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-destructive" onClick={() => setASupprimer(g)} aria-label={`Supprimer ${libelleTache(g.tache)} et ses questions`} title="Supprimer la tâche et ses questions"><Trash2 className="size-3.5" /></button>
            </header>
            {o && (
              <ul id={corps} className="divide-y divide-border border-t border-border">
                {g.enAttente.map((n, i) => (
                  <li key={n.id} className={`flex items-start gap-2 px-3 py-2.5 text-sm ${glisse === n.id ? "opacity-40" : ""} ${survol === n.id && glisse !== n.id ? "shadow-[inset_0_2px_0_var(--app)]" : ""}`} data-question={n.id} draggable
                    onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", n.id); setGlisse(n.id); }}
                    onDragOver={(e) => { if (glisse && g.enAttente.some((x) => x.id === glisse)) { e.preventDefault(); setSurvol(n.id); } }}
                    onDragEnd={() => { setGlisse(null); setSurvol(null); }}
                    onDrop={(e) => { e.preventDefault(); if (glisse && glisse !== n.id && g.enAttente.some((x) => x.id === glisse)) { const d = g.enAttente.find((x) => x.id === glisse); if (d) onDeplacer(d, ordreAvant(g.enAttente, n.id, d.id)); } setGlisse(null); setSurvol(null); }}>
                    <span className="mt-1 flex shrink-0 cursor-grab text-muted-foreground/60 hover:text-foreground" title="Glisser pour réordonner" aria-hidden="true"><GripVertical className="size-4" /></span>
                    {estRappel(n) ? <span className="size-6 shrink-0" aria-hidden="true" /> : <button type="button" aria-pressed={n.statut === "in_progress"} onClick={() => onPosee(n)} aria-label={n.statut === "in_progress" ? "Question posée, j'attends la réponse (cliquer pour annuler)" : "Marquer la question comme posée"}
                      title={n.statut === "in_progress" ? "Posée : j'attends la réponse" : "Marquer comme posée (j'attends la réponse)"}
                      className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded border ${n.statut === "in_progress" ? "border-[var(--st-progress)] bg-[var(--st-progress)] text-white" : "border-border hover:bg-muted"}`}>
                      {n.statut === "in_progress" && <Check className="size-4" aria-hidden="true" />}
                    </button>}
                    <div className="min-w-0 flex-1">
                      <span className={`mb-0.5 inline-block rounded-full border px-2 text-xs font-medium uppercase tracking-wide ${destDe(n) === "rappel" ? "border-orange-400/60 bg-orange-100 text-orange-900 dark:border-orange-500/50 dark:bg-orange-950 dark:text-orange-200" : destDe(n) === "fournisseur" ? "border-[var(--st-waiting)]/40 text-[var(--st-waiting)]" : destDe(n) === "montage" ? "border-[var(--st-progress)]/40 text-[var(--st-progress)]" : "border-pink-500/50 text-pink-700 dark:text-pink-300"}`} data-dest={destDe(n)}>{etiquetteDest(n)}</span>
                      <p className="whitespace-pre-wrap break-words">{n.texte}</p>
                      {n.statut === "in_progress" && <p className="text-xs text-muted-foreground">Posée · j'attends la réponse</p>}
                    </div>
                    <span className="flex shrink-0 flex-col">
                      <button type="button" disabled={i === 0} className="inline-flex h-5 w-8 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 max-md:h-6 max-md:w-10" aria-label="Monter la question" title="Monter" onClick={() => onDeplacer(n, ordreAvant(g.enAttente, g.enAttente[i - 1].id, n.id))}><ArrowUp className="size-3.5" /></button>
                      <button type="button" disabled={i === g.enAttente.length - 1} className="inline-flex h-5 w-8 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 max-md:h-6 max-md:w-10" aria-label="Descendre la question" title="Descendre" onClick={() => onDeplacer(n, ordreApres(g.enAttente, g.enAttente[i + 1].id, n.id))}><ArrowDown className="size-3.5" /></button>
                    </span>
                    <Button size="sm" variant="outline" className="w-[7.5rem] shrink-0 gap-1.5" onClick={() => (estRappel(n) ? onRepondre(n, "") : repondre(n))}><Check className="size-3.5" aria-hidden="true" />{estRappel(n) ? "Fait" : "Répondre"}</Button>
                    <button type="button" className="inline-flex size-10 shrink-0 md:size-8 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => editer(n)} aria-label="Modifier la question" title="Modifier la question"><Pencil className="size-3.5" /></button>
                    <button type="button" className="inline-flex size-10 shrink-0 md:size-8 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-destructive" onClick={() => onSupprimer(n)} aria-label="Supprimer la question" title="Supprimer la question"><Trash2 className="size-3.5" /></button>
                  </li>
                ))}
                {g.reglees.map((n) => (
                  <li key={n.id} className="px-3 py-2.5 text-sm" data-reglee={n.id}>
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1"><span className="mb-0.5 inline-block rounded-full border border-border px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{etiquetteDest(n)}</span><p className="whitespace-pre-wrap break-words text-muted-foreground line-through">{n.texte}</p></div>
                      <button type="button" className="inline-flex size-10 shrink-0 md:size-8 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => editer(n)} aria-label="Modifier la question" title="Modifier la question"><Pencil className="size-3.5" /></button>
                      {!estRappel(n) && <button type="button" className="inline-flex size-10 shrink-0 md:size-8 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => repondre(n)} aria-label="Modifier la réponse" title="Modifier la réponse"><Pencil className="size-3.5" /></button>}
                      <button type="button" className="inline-flex size-10 shrink-0 md:size-8 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => onRouvrir(n)} aria-label="Rouvrir la question" title="Rouvrir : la question repasse en attente"><RotateCcw className="size-3.5" /></button>
                      <button type="button" className="inline-flex size-10 shrink-0 md:size-8 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-destructive" onClick={() => onSupprimer(n)} aria-label="Supprimer la question" title="Supprimer la question"><Trash2 className="size-3.5" /></button>
                    </div>
                    {n.reponse?.trim() && (
                      <p className="mt-1 flex items-start gap-1.5 rounded-md border border-[var(--st-done)]/30 bg-[color-mix(in_oklab,var(--st-done)_8%,transparent)] px-2 py-1 text-[13px]" data-reponse>
                        <span className="mt-px shrink-0 text-xs font-semibold uppercase tracking-wide text-[var(--app-ink)]">Réponse</span>
                        <span className="whitespace-pre-wrap break-words">{n.reponse.trim()}</span>
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      <Dialog open={!!aRepondre} onOpenChange={(o) => !o && setARepondre(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Répondre à la question</DialogTitle>
            <DialogDescription className="whitespace-pre-wrap break-words">{aRepondre?.texte}</DialogDescription>
          </DialogHeader>
          <form id="form-reponse" className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); const n = aRepondre; if (!n) return; setARepondre(null); onRepondre(n, reponseSaisie.trim()); }}>
            <Label htmlFor="q-reponse">Réponse <span className="font-normal text-muted-foreground">(facultatif)</span></Label>
            <textarea id="q-reponse" className="field min-h-24 w-full" maxLength={500} autoFocus value={reponseSaisie} onChange={(e) => setReponseSaisie(e.target.value)} />
            <p className="text-xs text-muted-foreground">{reponseSaisie.length} / 500 · la question passe en « réglée ».</p>
          </form>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setARepondre(null)}>Annuler</Button>
            <Button type="submit" form="form-reponse">Enregistrer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!aEditer} onOpenChange={(o) => !o && setAEditer(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Modifier la question</DialogTitle>
            <DialogDescription>Le texte et le destinataire changent aussi sur le PDF.</DialogDescription>
          </DialogHeader>
          <form id="form-question" className="space-y-3" onSubmit={(e) => { e.preventDefault(); const n = aEditer; if (!n || !texteEdit.trim()) return; setAEditer(null); onModifierQuestion(n, { texte: texteEdit.trim(), destinataire: destEdit, fournisseur: destEdit === "fournisseur" ? fournEdit.trim() || null : null }); }}>
            <div className="space-y-1.5"><Label htmlFor="q-texte">Question</Label><textarea id="q-texte" className="field min-h-24 w-full" maxLength={500} value={texteEdit} onChange={(e) => setTexteEdit(e.target.value)} autoFocus /></div>
            <div className="grid gap-2 sm:grid-cols-[9rem_minmax(0,1fr)]">
              <select className="field" aria-label="Destinataire de la question" value={destEdit} onChange={(e) => setDestEdit(e.target.value as Dest)}>
                {DESTS.map((d) => <option key={d} value={d}>{LIBELLE_DEST[d]}</option>)}
              </select>
              {destEdit === "fournisseur" && <Input value={fournEdit} maxLength={60} onChange={(e) => setFournEdit(e.target.value)} placeholder="Chez qui ?" aria-label="Fournisseur de la question" />}
            </div>
          </form>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAEditer(null)}>Annuler</Button>
            <Button type="submit" form="form-question" disabled={!texteEdit.trim()}>Enregistrer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!aRenommer} onOpenChange={(o) => !o && setARenommer(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Modifier {aRenommer ? libelleTache(aRenommer.tache).toLowerCase() : ""}</DialogTitle>
            <DialogDescription>Le numéro et le nom (facultatif) changent sur toutes les questions de la tâche, et sur le PDF.</DialogDescription>
          </DialogHeader>
          <form id="form-nom-tache" className="space-y-3" onSubmit={async (e) => { e.preventDefault(); const g = aRenommer; setARenommer(null); if (g) await onRenommerTache(g, { tache: numeroSaisi.trim(), nom: nomSaisi.trim() }); }}>
            <div className="space-y-1.5"><Label htmlFor="m-numero">Numéro de tâche</Label>
              <Input id="m-numero" autoFocus value={numeroSaisi} maxLength={60} onChange={(e) => setNumeroSaisi(e.target.value)} placeholder="Ex. 1234" /></div>
            <div className="space-y-1.5"><Label htmlFor="m-nom">Nom de la tâche <span className="font-normal text-muted-foreground">(facultatif)</span></Label>
              <Input id="m-nom" value={nomSaisi} maxLength={80} onChange={(e) => setNomSaisi(e.target.value)} placeholder="Ex. Façade nord" /></div>
            {aRenommer && numeroSaisi.trim() && sansAccents(numeroSaisi.trim()) !== sansAccents(aRenommer.tache) && toutes.some((x) => x.projet_id === aRenommer.projet_id && sansAccents(x.tache) === sansAccents(numeroSaisi.trim())) && (
              <p className="note-check">Ce numéro existe déjà dans ce projet : les questions seront regroupées avec cette tâche.</p>
            )}
          </form>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setARenommer(null)}>Annuler</Button>
            <Button type="submit" form="form-nom-tache">Enregistrer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!aSupprimer} onOpenChange={(o) => !o && setASupprimer(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Supprimer {aSupprimer ? libelleTache(aSupprimer.tache).toLowerCase() : ""} ?</DialogTitle>
            <DialogDescription>
              {aSupprimer && <>
                {plur(aSupprimer.enAttente.length + aSupprimer.reglees.length, "question")} et leurs réponses seront supprimées pour toute l'équipe du projet. C'est définitif.
                {aSupprimer.enAttente.length > 0 && <strong className="mt-2 block text-foreground">{plur(aSupprimer.enAttente.length, "question")} n'{aSupprimer.enAttente.length > 1 ? "ont" : "a"} pas encore de réponse.</strong>}
              </>}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setASupprimer(null)}>Annuler</Button>
            <Button variant="destructive" onClick={async () => { const g = aSupprimer; setASupprimer(null); if (g) await onSupprimerTache(g); }}>Supprimer la tâche</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
