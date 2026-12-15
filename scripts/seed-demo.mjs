#!/usr/bin/env node
/*
 * Données de démonstration de Cockpit Kwark (pour la soutenance et les captures).
 *
 *   npm run seed:demo      crée (ou recrée) les données de démo
 *   npm run seed:reset     efface toutes les données de démo
 *
 * Options (après « -- ») : npm run seed:demo -- --purge-projets-test
 *   --purge-projets-test     supprime d'abord tous les projets qui ne sont PAS des projets de démo
 *                            (tes projets de test), avec leurs tickets, commentaires et heures.
 *   --nouveau-mot-de-passe   génère un nouveau mot de passe pour les comptes de démo.
 *
 * Ce que le script crée :
 *   - 3 projets : GoodGrades, MetaKwark, Kwark LMS ;
 *   - 3 comptes fictifs (créés directement en base : AUCUN e-mail n'est envoyé) :
 *       demo.karim@kwark.education (membre : GoodGrades, Kwark LMS), demo.lea@kwark.education (membre : MetaKwark),
 *       demo.hugo@kwark.education (collaborateur) ;
 *   - 40 tickets sur 8 semaines (statuts, priorités, sources, catégories, suggestions de l'IA, commentaires) ;
 *   - 8 semaines d'heures pour les comptes de démo et pour le compte de la super admin.
 *
 * Sécurité :
 *   - le mot de passe des comptes de démo est GÉNÉRÉ et écrit seulement dans « demo-identifiants.local »
 *     (fichier ignoré par Git) : il n'est ni dans le code, ni dans un commit, ni affiché ;
 *   - les deux vrais comptes (la super admin et Steve) ne sont JAMAIS modifiés ni supprimés ; la seule chose
 *     ajoutée au compte de la super admin, ce sont des heures de démo (commentaire « (démo) » ou projets de démo) ;
 *   - tout ce qui est supprimé est repéré par les adresses demo.*@kwark.education ou par les projets de démo.
 *
 * Variables d'environnement (.env) : SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN.
 */
import crypto from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'

const REF = process.env.SUPABASE_PROJECT_REF
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN
if (!REF || !TOKEN) {
  console.error('❌ SUPABASE_PROJECT_REF et SUPABASE_ACCESS_TOKEN doivent être définis (.env).')
  process.exit(1)
}

const args = process.argv.slice(2)
const MODE = args.find((a) => !a.startsWith('--')) ?? 'seed'
const PURGE_TEST_PROJECTS = args.includes('--purge-projets-test')
const NEW_PASSWORD = args.includes('--nouveau-mot-de-passe')
const CREDENTIALS_FILE = 'demo-identifiants.local'
if (!['seed', 'reset'].includes(MODE)) {
  console.error('❌ Mode inconnu. Utilise « seed » ou « reset ».')
  process.exit(1)
}

async function sql(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(text)
  return JSON.parse(text)
}
const q = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`)

/* ------------------------------------------------------------------ comptes protégés et comptes de démo */
const OWNER_EMAIL = 'soukaina.boukouah@kwark.education'
const DEMO = {
  karim: { email: 'demo.karim@kwark.education', name: 'Karim Démo', role: 'membre' },
  lea: { email: 'demo.lea@kwark.education', name: 'Léa Démo', role: 'membre' },
  hugo: { email: 'demo.hugo@kwark.education', name: 'Hugo Démo', role: 'collaborateur' },
}
const DEMO_EMAILS = Object.values(DEMO).map((u) => u.email)
const DEMO_EMAILS_SQL = DEMO_EMAILS.map(q).join(', ')
const PROJECTS = {
  G: { name: 'GoodGrades', description: 'Suivi des notes et des bulletins pour les établissements partenaires.', members: ['karim'] },
  M: { name: 'MetaKwark', description: 'Univers d’apprentissage immersif de Kwark Éducation.', members: ['lea'] },
  L: { name: 'Kwark LMS', description: 'Plateforme de cours en ligne : parcours, quiz et attestations.', members: ['karim'] },
}
const OWNER_OF = { G: 'karim', L: 'karim', M: 'lea' } // personne de l'équipe qui suit chaque projet

/* ------------------------------------------------------------------ suppression des données de démo */
/** Projets de démo = projets créés par un compte de démo. */
const DEMO_PROJECTS_SQL = `select p.id from public.projects p join public.profiles u on u.id = p.created_by where u.email in (${DEMO_EMAILS_SQL})`

function deleteProjectsSql(idsSql) {
  return `
    delete from public.notifications where ticket_id in (select id from public.tickets where project_id in (${idsSql}));
    delete from public.agent_logs where ticket_id in (select id from public.tickets where project_id in (${idsSql}));
    delete from public.tickets where project_id in (${idsSql});
    delete from public.projects where id in (${idsSql});`
}

async function resetDemo() {
  await sql(`
    ${deleteProjectsSql(DEMO_PROJECTS_SQL)}
    -- Heures de démo « Hors projet » de la super admin (repérées par « (démo) » dans le commentaire).
    delete from public.time_entries where project_id is null and comment like '%(démo)'
      and user_id = (select id from public.profiles where email = ${q(OWNER_EMAIL)});
    delete from auth.users where email in (${DEMO_EMAILS_SQL});`)
  if (existsSync(CREDENTIALS_FILE)) await rm(CREDENTIALS_FILE)
}

/** Supprime les projets qui ne sont pas des projets de démo (les projets de test de la super admin). */
async function purgeTestProjects() {
  const rows = await sql(`
    select p.id, p.name,
      (select count(*) from public.tickets t where t.project_id = p.id)::int tickets,
      (select count(*) from public.time_entries e where e.project_id = p.id)::int heures
    from public.projects p
    where p.id not in (${DEMO_PROJECTS_SQL}) order by p.name`)
  if (rows.length === 0) return console.log('   Aucun projet de test à supprimer.')
  for (const r of rows) console.log(`   - « ${r.name} » (${r.tickets} ticket(s), ${r.heures} ligne(s) d’heures)`)
  const ids = rows.map((r) => q(r.id)).join(', ')
  await sql(deleteProjectsSql(ids))
  console.log(`   ✅ ${rows.length} projet(s) de test supprimé(s).`)
}

/* ------------------------------------------------------------------ dates et hasard reproductible */
const parisToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const TODAY = new Date(`${parisToday}T00:00:00Z`)
const addDays = (d, n) => new Date(d.getTime() + n * 86400000)
const iso = (d) => d.toISOString().slice(0, 10)
const TODAY_IDX = (TODAY.getUTCDay() + 6) % 7 // lundi = 0
const MONDAY0 = addDays(TODAY, -TODAY_IDX)
/** Date du jour `dayIdx` (0 = lundi) de la semaine située `weeksAgo` semaines avant la semaine en cours. */
const dayDate = (weeksAgo, dayIdx) => addDays(MONDAY0, -7 * weeksAgo + dayIdx)
const isFuture = (d) => d.getTime() > TODAY.getTime()

let seedState = 20261215
function rand() {
  seedState = (seedState + 0x6d2b79f5) | 0
  let t = Math.imul(seedState ^ (seedState >>> 15), 1 | seedState)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
const between = (a, b) => a + rand() * (b - a)
const quarter = (hours) => Math.max(15, Math.round(hours * 4) * 15) // minutes, par pas de 15

/** Horodatage réaliste (heures de bureau, jamais dans le futur). */
function stamp(date, minutesAfter = 0) {
  const hour = 8 + Math.floor(rand() * 9)
  const min = Math.floor(rand() * 60)
  let t = new Date(`${iso(date)}T${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:00Z`).getTime() + minutesAfter * 60000
  const limit = Date.now() - 3 * 60000
  if (t > limit) t = limit - Math.floor(rand() * 240) * 60000
  return new Date(t).toISOString()
}

/* ------------------------------------------------------------------ tickets de démo */
const REQUESTERS = [
  ['Camille Martin', 'camille.martin@example.org'],
  ['Julien Moreau', 'julien.moreau@example.org'],
  ['Sophie Lambert', 'sophie.lambert@example.org'],
  ['Thomas Girard', 'thomas.girard@example.org'],
  ['Nadia Benali', 'nadia.benali@example.org'],
  ['Antoine Roux', 'antoine.roux@example.org'],
  ['Élodie Faure', 'elodie.faure@example.org'],
  ['Mehdi Bouzid', 'mehdi.bouzid@example.org'],
]
const CAT_LABEL = { bug: 'un bug', question_utilisation: 'une question d’utilisation', evolution: 'une demande d’évolution', acces_compte: 'un problème d’accès ou de compte', autre: 'une demande diverse' }
const DRAFT = {
  bug: (n) => `Bonjour ${n},\n\nMerci de nous avoir signalé ce problème. Pourriez-vous nous préciser le navigateur ou l’appareil utilisé, ainsi que les étapes qui mènent à l’erreur ? Une capture d’écran nous aiderait beaucoup.\n\nCordialement,\nL’équipe Kwark`,
  question_utilisation: (n) => `Bonjour ${n},\n\nMerci pour votre question. Nous revenons vers vous avec les éléments qui vous permettront de réaliser cette opération. N’hésitez pas à nous indiquer l’écran sur lequel vous vous trouvez.\n\nCordialement,\nL’équipe Kwark`,
  evolution: (n) => `Bonjour ${n},\n\nMerci pour cette suggestion, nous l’avons transmise à l’équipe produit. Pourriez-vous nous décrire le besoin qui se cache derrière cette idée et la situation dans laquelle vous en auriez l’usage ?\n\nCordialement,\nL’équipe Kwark`,
  acces_compte: (n) => `Bonjour ${n},\n\nMerci pour votre message. Pour traiter votre demande d’accès, pourriez-vous nous confirmer l’adresse e-mail de votre compte et l’établissement concerné ?\n\nCordialement,\nL’équipe Kwark`,
  autre: (n) => `Bonjour ${n},\n\nMerci pour votre message, nous l’avons bien reçu. Pourriez-vous nous préciser votre demande afin que nous puissions la transmettre à la bonne personne ?\n\nCordialement,\nL’équipe Kwark`,
}

// [projet, titre, description, statut, priorité, source, semaines_avant, jour, assigné, demandeur, catégorie, suggestion IA, jours_avant_résolution, commentaires]
// demandeur : indice dans REQUESTERS, 'hugo' ou null (ticket interne). IA : valide | propose | ignore | echec | null.
/* eslint-disable */
const TICKETS = [
  // Il y a 7 semaines
  ['G', 'Export PDF des bulletins : accents mal affichés', 'Dans le PDF du bulletin, les « é » et les « ç » apparaissent sous forme de carrés. Constaté sur plusieurs classes.', 'fait', 'normale', 'h', 7, 0, 'karim', 0, 'bug', 'valide', 3, [['karim', 'Reproduit : la police du PDF ne contient pas les caractères accentués.'], ['karim', 'Police remplacée, export revérifié sur trois bulletins.']]],
  ['L', 'Ajouter un bouton « Reprendre où j’en étais »', 'Les apprenants voudraient revenir directement à la dernière leçon consultée depuis la page d’accueil du cours.', 'fait', 'basse', 'i', 7, 1, 'karim', null, 'evolution', null, 10, []],
  ['M', 'Décor de la salle d’accueil à mettre à jour', 'Remplacer les affiches de la rentrée précédente par la nouvelle charte graphique.', 'fait', 'normale', 'i', 7, 2, 'lea', null, 'autre', null, 5, []],
  ['L', 'Impossible de me connecter depuis hier', 'Mon mot de passe est refusé alors que je ne l’ai pas changé.', 'fait', 'haute', 'h', 7, 3, 'karim', 1, 'acces_compte', 'valide', 1, []],
  ['G', 'Renforcer la politique de mot de passe', 'Passer à 12 caractères minimum et vérifier la robustesse à la création du compte.', 'fait', 'normale', 'i', 7, 4, 'karim', null, 'autre', null, 8, []],
  // Il y a 6 semaines
  ['M', 'Avatar qui disparaît après un changement de salle', 'En passant d’une salle à l’autre, l’avatar redevient celui par défaut jusqu’au rechargement.', 'fait', 'haute', 'i', 6, 0, 'lea', null, 'bug', null, 6, []],
  ['L', 'Question : comment imprimer mon attestation ?', 'Je ne trouve pas le bouton pour télécharger l’attestation de fin de parcours.', 'fait', 'basse', 'h', 6, 1, 'karim', 'hugo', 'question_utilisation', 'valide', 1, []],
  ['G', 'Moyenne pondérée fausse pour les matières à coefficient 0', 'Une matière à coefficient 0 fait quand même bouger la moyenne générale. Plusieurs parents ont écrit.', 'fait', 'urgente', 'i', 6, 2, 'karim', null, 'bug', null, 2, [['karim', 'Cause trouvée : le coefficient 0 est traité comme « non renseigné ».'], ['karim', 'Correctif déployé, moyennes recalculées pour les classes concernées.']]],
  ['L', 'Lenteur à l’ouverture de la liste des cours', 'La liste met plus de 8 secondes à s’afficher pour les comptes qui ont beaucoup de parcours.', 'fait', 'normale', 'i', 6, 4, 'karim', null, 'bug', null, 9, []],
  // Il y a 5 semaines
  ['G', 'Demande d’accès pour une nouvelle enseignante', 'Mme Lambert rejoint l’établissement lundi, pourriez-vous lui créer un compte ?', 'fait', 'normale', 'h', 5, 0, 'karim', 3, 'acces_compte', 'valide', 1, []],
  ['M', 'Son coupé lors des présentations partagées', 'Quand un animateur partage son écran, le son de la vidéo n’est pas diffusé aux participants.', 'fait', 'haute', 'h', 5, 1, 'lea', 4, 'bug', 'valide', 7, [['lea', 'Reproduit uniquement avec le partage d’un onglet de navigateur.'], ['lea', 'Option de capture audio activée par défaut, à valider en classe test.']]],
  ['L', 'Parcours : ordre des modules non respecté', 'Un apprenant a pu ouvrir le module 4 sans avoir terminé le module 3.', 'fait', 'normale', 'i', 5, 2, 'karim', null, 'bug', null, 5, [['karim', 'Le verrouillage ne s’applique pas aux liens directs. Correction prévue dans la prochaine version.']]],
  ['G', 'Ajouter une colonne « Appréciation » dans le bulletin', 'Les enseignants veulent un champ libre d’appréciation par matière.', 'fait', 'normale', 'i', 5, 3, 'karim', null, 'evolution', null, 12, []],
  ['M', 'Question sur le nombre de participants par salle', 'Combien de personnes peuvent être présentes en même temps dans une salle de classe ?', 'fait', 'basse', 'h', 5, 3, 'lea', 'hugo', 'question_utilisation', 'valide', 1, []],
  ['L', 'Quiz : impossible de revenir à la question précédente', 'Les apprenants aimeraient pouvoir corriger une réponse avant de valider le quiz.', 'en_cours', 'basse', 'i', 5, 4, 'karim', null, 'evolution', null, 0, []],
  // Il y a 4 semaines
  ['G', 'Import CSV des élèves : doublons non détectés', 'Importer deux fois le même fichier crée des élèves en double.', 'fait', 'haute', 'i', 4, 0, 'karim', null, 'bug', null, 9, []],
  ['M', 'Signaler un comportement inapproprié dans une salle', 'Il n’existe aucun moyen de signaler un participant depuis la salle.', 'fait', 'haute', 'h', 4, 1, 'lea', 6, 'autre', 'valide', 6, []],
  ['L', 'Mot de passe oublié : l’e-mail n’arrive pas', 'Je demande la réinitialisation depuis ce matin et je ne reçois rien, même dans les courriers indésirables.', 'fait', 'haute', 'h', 4, 2, 'karim', 7, 'acces_compte', 'valide', 2, []],
  ['L', 'Certificat : afficher la date de fin de parcours', 'Ajouter la date de réussite sur l’attestation PDF.', 'a_faire', 'normale', 'i', 4, 3, null, null, 'evolution', null, 0, []],
  ['G', 'Page de connexion : message d’erreur peu clair', 'Quand l’identifiant est faux, le message ne dit pas quoi corriger.', 'en_cours', 'basse', 'i', 4, 4, 'karim', null, 'bug', null, 0, []],
  // Il y a 3 semaines
  ['M', 'Casque VR : réglage de la hauteur non mémorisé', 'À chaque connexion il faut régler à nouveau la hauteur de l’avatar.', 'a_faire', 'normale', 'h', 3, 0, 'lea', 0, 'bug', 'propose', 0, []],
  ['G', 'Synchronisation avec l’annuaire de l’établissement', 'Alimenter automatiquement les comptes élèves depuis l’annuaire du lycée partenaire.', 'bloque', 'haute', 'i', 3, 1, 'karim', null, 'evolution', null, 0, [['karim', 'En attente des accès techniques de la DSI de l’établissement partenaire.'], ['karim', 'Relance faite par e-mail, toujours sans réponse.'], ['karim', 'Point prévu avec le référent numérique de l’établissement.']]],
  ['L', 'Rapport d’activité : export Excel vide', 'Le fichier téléchargé ne contient que les en-têtes de colonnes.', 'fait', 'haute', 'h', 3, 2, 'karim', 1, 'bug', 'valide', 4, []],
  ['M', 'Documentation de prise en main à rédiger', 'Préparer une page d’aide pour les nouveaux animateurs.', 'a_faire', 'basse', 'i', 3, 3, 'lea', null, 'autre', null, 0, []],
  // Il y a 2 semaines
  ['L', 'Vidéos qui ne se lancent pas sur Safari', 'Sur Mac avec Safari, le lecteur reste noir. Chrome fonctionne normalement.', 'en_cours', 'haute', 'h', 2, 0, 'karim', 3, 'bug', 'valide', 0, [['karim', 'Problème de format vidéo non pris en charge par Safari, transcodage en cours.'], ['karim', 'Premiers cours convertis, vérification sur Safari 17.']]],
  ['M', 'Salle de conférence : limite de 30 personnes à relever', 'Pour les journées portes ouvertes il faudrait accueillir 80 personnes.', 'bloque', 'normale', 'i', 2, 1, 'lea', null, 'evolution', null, 0, [['lea', 'Dépend de la capacité des serveurs : décision attendue de la direction technique.'], ['lea', 'Test de charge reporté en attendant la réponse.']]],
  ['G', 'Question : comment corriger une note déjà publiée ?', 'Je me suis trompée de saisie et le bulletin est déjà envoyé aux familles.', 'fait', 'basse', 'h', 2, 2, 'karim', 2, 'question_utilisation', 'valide', 1, []],
  ['G', 'Notifications e-mail en double aux parents', 'Les parents reçoivent chaque notification deux fois depuis la dernière mise à jour.', 'fait', 'haute', 'i', 2, 3, 'karim', null, 'bug', null, 5, [['karim', 'Deux tâches planifiées envoyaient le même message, l’une a été retirée.'], ['karim', 'Surveillé pendant trois jours, plus aucun doublon.']]],
  ['L', 'Accessibilité : sous-titres manquants sur le module 3', 'Les vidéos du module 3 n’ont pas de sous-titres, ce qui pose problème à plusieurs apprenants.', 'a_faire', 'normale', 'h', 2, 4, null, 4, 'evolution', 'propose', 0, []],
  // Il y a 1 semaine
  ['M', 'Chat vocal : écho dans la salle commune', 'Un écho gênant dès que plus de cinq personnes parlent.', 'en_cours', 'haute', 'i', 1, 0, 'lea', null, 'bug', null, 0, [['lea', 'Écho dû à la sortie audio reprise par les micros : annulation d’écho à activer.'], ['lea', 'Test à plusieurs prévu jeudi avec l’équipe pédagogique.']]],
  ['L', 'Intégration SSO avec le fournisseur d’identité', 'Permettre aux établissements de connecter leur propre annuaire pour se connecter à la plateforme.', 'bloque', 'normale', 'i', 1, 1, 'karim', null, 'evolution', null, 0, [['karim', 'En attente des paramètres techniques du fournisseur d’identité.'], ['karim', 'Les échanges de certificats sont en cours côté établissement.']]],
  ['G', 'Besoin d’un compte pour une remplaçante', 'Une enseignante remplaçante commence demain, pouvez-vous lui ouvrir un accès ?', 'fait', 'normale', 'h', 1, 2, 'karim', 5, 'acces_compte', 'valide', 1, []],
  ['L', 'Offre exceptionnelle : boostez vos ventes', 'Profitez de notre offre de référencement. Cliquez sur le lien pour en savoir plus !', 'a_faire', 'basse', 'h', 1, 3, null, 6, null, 'ignore', 0, []],
  ['G', 'Page d’accueil : le logo est flou sur mobile', 'Sur téléphone, le logo de l’établissement est pixellisé.', 'a_faire', 'normale', 'i', 1, 4, null, null, 'bug', null, 0, []],
  // Cette semaine
  ['G', 'Les bulletins ne se génèrent plus', 'Depuis ce matin, le bouton « Générer les bulletins » tourne sans fin. Les conseils de classe sont jeudi.', 'en_cours', 'urgente', 'h', 0, 0, 'karim', 7, 'bug', 'valide', 0, [['karim', 'Je regarde les journaux : la génération est bloquée sur une classe de 3e.'], ['karim', 'Une note vide fait échouer le calcul, correctif en préparation.'], ['karim', 'Correctif en relecture, déploiement prévu dès validation.']]],
  ['L', 'Demande de formation pour les enseignants', 'Pourriez-vous organiser une session de prise en main de la plateforme pour une dizaine d’enseignants ?', 'a_faire', 'normale', 'h', 0, 0, null, 2, 'question_utilisation', 'propose', 0, []],
  ['M', 'Impossible d’entrer dans la salle depuis un Mac', 'Sur MacBook, le chargement de la salle s’arrête à 80 %.', 'a_faire', 'haute', 'h', 0, 1, 'lea', 0, 'bug', 'propose', 0, []],
  ['L', 'Mon espace affiche « accès refusé »', 'Depuis ce matin, impossible d’ouvrir mes cours, la page affiche « accès refusé ».', 'a_faire', 'urgente', 'h', 0, 1, null, 'hugo', 'acces_compte', 'propose', 0, []],
  ['G', 'Idée : tableau de bord pour les chefs d’établissement', 'Un résumé des moyennes par classe pour les chefs d’établissement serait très utile.', 'a_faire', 'basse', 'h', 0, 1, null, 3, null, 'echec', 0, []],
  ['M', 'Revue des droits d’accès des modérateurs', 'Vérifier que seuls les modérateurs actuels ont encore les droits de gestion des salles.', 'fait', 'normale', 'i', 0, 0, 'lea', null, 'autre', null, 1, [['lea', 'Liste vérifiée avec l’équipe pédagogique : deux anciens accès retirés.']]],
]
/* eslint-enable */

/** Retire les semaines/jours impossibles (dans le futur) : on ramène le jour au plus tard à aujourd'hui. */
function ticketDate(weeksAgo, day) {
  let d = dayDate(weeksAgo, day)
  while (isFuture(d)) d = addDays(d, -1)
  return d
}

/* ------------------------------------------------------------------ construction du jeu de données */
function build(ids, ownerId) {
  const projectIds = { G: crypto.randomUUID(), M: crypto.randomUUID(), L: crypto.randomUUID() }
  const tickets = []
  const comments = []
  const logs = []

  // Du plus ancien au plus récent : les numéros de tickets suivent l'ordre chronologique.
  const sorted = TICKETS.map((t, i) => ({ t, i })).sort((a, b) => b.t[6] - a.t[6] || a.t[7] - b.t[7] || a.i - b.i)
  for (const { t } of sorted) {
    const [p, title, description, status, priority, src, w, d, assignee, requester, category, ai, doneAfter, notes] = t
    const id = crypto.randomUUID()
    const day = ticketDate(w, d)
    const createdAt = stamp(day)
    let resolvedAt = null
    if (status === 'fait') {
      resolvedAt = new Date(Math.min(new Date(createdAt).getTime() + (doneAfter * 24 * 60 + 90) * 60000, Date.now() - 60000)).toISOString()
    }
    const updatedAt = resolvedAt ?? new Date(Math.min(new Date(createdAt).getTime() + Math.floor(between(2, 60)) * 3600000, Date.now() - 60000)).toISOString()
    const isHugo = requester === 'hugo'
    const req = isHugo ? [DEMO.hugo.name, DEMO.hugo.email] : requester !== null ? REQUESTERS[requester] : null
    const first = req ? req[0].split(' ')[0] : ''
    let aiFields = { ai_category: null, ai_priority: null, ai_draft: null, ai_reason: null, ai_status: null }
    let finalCategory = category
    if (ai) {
      const cat = category ?? (ai === 'ignore' ? 'autre' : pick(['bug', 'question_utilisation', 'evolution']))
      const prio = ai === 'ignore' ? 'basse' : priority
      if (ai === 'echec') aiFields = { ...aiFields, ai_status: 'echec' }
      else {
        aiFields = {
          ai_status: ai,
          ai_category: cat,
          ai_priority: prio,
          ai_draft: ai === 'ignore' ? '' : DRAFT[cat](first),
          ai_reason: ai === 'ignore' ? 'Message sans rapport avec le projet (publicité) : catégorie « autre », priorité basse, pas de réponse proposée.' : `Il s’agit de ${CAT_LABEL[cat]} ; la priorité ${prio} correspond à l’impact décrit dans la demande.`,
        }
        if (ai === 'propose' || ai === 'ignore') finalCategory = null
      }
      if (ai === 'propose' || ai === 'echec' || ai === 'ignore') finalCategory = null
    }
    tickets.push({
      id, project_id: projectIds[p], title, description, status, priority,
      source: src === 'h' ? 'helpdesk' : 'interne',
      assignee: assignee ? ids[assignee] : null,
      requester_id: isHugo ? ids.hugo : null,
      requester_name: req ? req[0] : null,
      requester_email: req ? req[1] : null,
      consent_at: src === 'h' ? createdAt : null,
      category: finalCategory, ...aiFields,
      created_at: createdAt, updated_at: updatedAt, resolved_at: resolvedAt, p, day,
    })
    // Journal de l'IA : une ligne par analyse.
    if (ai) {
      const failed = ai === 'echec'
      const inTok = Math.floor(between(900, 1300))
      const outTok = failed ? 0 : Math.floor(between(220, 420))
      logs.push({
        ticket_id: id, status: failed ? 'echec' : 'ok', duration_ms: Math.floor(between(2800, 9500)), input_tokens: inTok, output_tokens: outTok,
        cost: ((inTok * 2 + outTok * 10) / 1e6).toFixed(6), error: failed ? 'La réponse de l’IA n’était pas au bon format, même après un nouvel essai.' : null,
        created_at: new Date(new Date(createdAt).getTime() + 15000).toISOString(),
      })
    }
    // Commentaires : espacés dans le temps, après la création du ticket.
    let offset = 0
    for (const [author, body] of notes) {
      offset += Math.floor(between(180, 1700))
      const at = new Date(Math.min(new Date(createdAt).getTime() + offset * 60000, Date.now() - 60000)).toISOString()
      comments.push({ ticket_id: id, author_id: ids[author], author_name: DEMO[author].name, body, created_at: at })
    }
  }

  // Heures : 8 semaines, jours ouvrés jusqu'à aujourd'hui.
  const entries = []
  const used = new Set()
  const ticketsOf = (p) => tickets.filter((x) => x.p === p)
  const add = (userId, project, label, date, minutes, comment) => {
    const key = `${userId}|${iso(date)}|${project ?? ''}|${label ?? ''}`
    if (used.has(key) || isFuture(date)) return
    used.add(key)
    let ticket = null
    if (project && rand() < 0.4) {
      const options = ticketsOf(project).filter((x) => x.day.getTime() <= date.getTime() && (x.status !== 'fait' || new Date(x.resolved_at) >= date))
      if (options.length) ticket = pick(options).id
    }
    entries.push({ user_id: userId, project_id: project ? projectIds[project] : null, ticket_id: ticket, label, date: iso(date), minutes, comment })
  }
  for (let w = 7; w >= 0; w--) {
    for (let d = 0; d < 5; d++) {
      const date = dayDate(w, d)
      if (isFuture(date)) continue
      // Karim : GoodGrades le matin, Kwark LMS l'après-midi ; réunion le lundi, formation un vendredi sur deux.
      add(ids.karim, 'G', null, date, quarter(between(3, 4.25)), '')
      add(ids.karim, 'L', null, date, quarter(between(2, 3.25)), '')
      if (d === 0) add(ids.karim, null, 'Réunion d’équipe', date, 60, '')
      if (d === 4 && w % 2 === 0) add(ids.karim, null, 'Formation', date, 90, 'Atelier accessibilité numérique')
      // Léa : MetaKwark, un peu de veille ; réunion le lundi.
      add(ids.lea, 'M', null, date, quarter(between(5, 6.25)), '')
      if (d === 0) add(ids.lea, null, 'Réunion d’équipe', date, 60, '')
      else if (rand() < 0.35) add(ids.lea, null, 'Veille', date, quarter(between(0.5, 1)), 'Veille technologique')
      // Hugo (collaborateur) : trois jours par semaine, sur un projet au choix ; formation le vendredi.
      if (d >= 1 && d <= 3) add(ids.hugo, pick(['G', 'M', 'L']), null, date, quarter(between(2, 3.5)), '')
      if (d === 4 && w % 3 === 0) add(ids.hugo, null, 'Formation', date, 90, '')
      // Super admin : administration et pilotage trois jours par semaine.
      if (ownerId && (d === 0 || d === 2 || d === 3)) {
        add(ownerId, null, 'Administration', date, quarter(between(1, 2)), 'Suivi administratif (démo)')
        add(ownerId, pick(['G', 'M', 'L']), null, date, quarter(between(1.5, 3)), '')
      }
      if (ownerId && d === 0) add(ownerId, null, 'Réunion d’équipe', date, 60, 'Point hebdomadaire (démo)')
    }
  }
  return { projectIds, tickets, comments, logs, entries }
}

/* ------------------------------------------------------------------ écriture en base (un seul lot : tout ou rien) */
const TICKET_TRIGGERS = ['tickets_before_write', 'tickets_notify_helpdesk', 'tickets_set_ai_pending']

function insertSql(data, ids, ownerId, password) {
  const out = []
  // Comptes de démo (créés directement en base : aucun e-mail n'est envoyé).
  for (const [key, u] of Object.entries(DEMO)) {
    out.push(`insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
      values (${q(ids[key])}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${q(u.email)}, extensions.crypt(${q(password)}, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', ${q(JSON.stringify({ full_name: u.name }))}::jsonb, now(), now(), '', '', '', '', '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
      values (gen_random_uuid(), ${q(ids[key])}, ${q(ids[key])}, 'email', jsonb_build_object('sub', ${q(ids[key])}, 'email', ${q(u.email)}, 'email_verified', true), now(), now(), now());
    update public.profiles set role = ${q(u.role)}, full_name = ${q(u.name)} where id = ${q(ids[key])};`)
  }
  // Projets et membres (créés par un compte de démo : c'est ce qui les identifie pour le nettoyage).
  for (const [k, p] of Object.entries(PROJECTS)) {
    out.push(`insert into public.projects (id, name, description, created_by) values (${q(data.projectIds[k])}, ${q(p.name)}, ${q(p.description)}, ${q(ids.karim)});`)
    for (const m of p.members) out.push(`insert into public.project_members (project_id, user_id) values (${q(data.projectIds[k])}, ${q(ids[m])});`)
  }
  // Tickets, commentaires, journal de l'IA : on suspend les automatismes (dates passées, aucune notification).
  for (const t of TICKET_TRIGGERS) out.push(`alter table public.tickets disable trigger ${t};`)
  out.push('alter table public.ticket_comments disable trigger ticket_comments_before_write;')
  out.push(`insert into public.tickets (id, project_id, title, description, status, priority, source, assignee_id, requester_id, requester_name, requester_email, consent_at, category, ai_category, ai_priority, ai_draft, ai_reason, ai_status, created_at, updated_at, resolved_at) values
    ${data.tickets.map((t) => `(${q(t.id)}, ${q(t.project_id)}, ${q(t.title)}, ${q(t.description)}, ${q(t.status)}, ${q(t.priority)}, ${q(t.source)}, ${q(t.assignee)}, ${q(t.requester_id)}, ${q(t.requester_name)}, ${q(t.requester_email)}, ${q(t.consent_at)}, ${q(t.category)}, ${q(t.ai_category)}, ${q(t.ai_priority)}, ${q(t.ai_draft)}, ${q(t.ai_reason)}, ${q(t.ai_status)}, ${q(t.created_at)}, ${q(t.updated_at)}, ${q(t.resolved_at)})`).join(',\n    ')};`)
  if (data.comments.length)
    out.push(`insert into public.ticket_comments (ticket_id, author_id, author_name, body, created_at, updated_at) values
    ${data.comments.map((c) => `(${q(c.ticket_id)}, ${q(c.author_id)}, ${q(c.author_name)}, ${q(c.body)}, ${q(c.created_at)}, ${q(c.created_at)})`).join(',\n    ')};`)
  if (data.logs.length)
    out.push(`insert into public.agent_logs (ticket_id, model, prompt_version, status, duration_ms, input_tokens, output_tokens, estimated_cost, error, created_at) values
    ${data.logs.map((l) => `(${q(l.ticket_id)}, 'claude-sonnet-5-5', 'triage-v2', ${q(l.status)}, ${l.duration_ms}, ${l.input_tokens}, ${l.output_tokens}, ${l.cost}, ${q(l.error)}, ${q(l.created_at)})`).join(',\n    ')};`)
  for (const t of TICKET_TRIGGERS) out.push(`alter table public.tickets enable trigger ${t};`)
  out.push('alter table public.ticket_comments enable trigger ticket_comments_before_write;')
  // Heures : les contrôles de la base (pas de 15 min, 24 h par jour…) restent actifs.
  if (data.entries.length)
    out.push(`insert into public.time_entries (user_id, project_id, ticket_id, activity_label, work_date, duration_minutes, comment) values
    ${data.entries.map((e) => `(${q(e.user_id)}, ${q(e.project_id)}, ${q(e.ticket_id)}, ${q(e.label)}, ${q(e.date)}, ${e.minutes}, ${q(e.comment)})`).join(',\n    ')};`)
  return out.join('\n')
}

async function readPassword() {
  if (!NEW_PASSWORD && existsSync(CREDENTIALS_FILE)) {
    const m = (await readFile(CREDENTIALS_FILE, 'utf8')).match(/Mot de passe[^:\n]*: (\S+)/)
    if (m) return m[1]
  }
  return crypto.randomBytes(12).toString('base64url') + 'aA1'
}

async function main() {
  if (MODE === 'reset') {
    console.log('🧹 Suppression des données de démo…')
    await resetDemo()
    console.log('✅ Données de démo supprimées (comptes demo.*, projets de démo, leurs tickets, commentaires et heures).')
    return
  }

  // Le mot de passe doit être lu AVANT le nettoyage (qui supprime le fichier).
  const password = await readPassword()

  console.log('🧹 Nettoyage des anciennes données de démo…')
  await resetDemo()

  if (PURGE_TEST_PROJECTS) {
    console.log('🗑️  Suppression des projets de test (hors projets de démo) :')
    await purgeTestProjects()
  }
  // Un projet existant qui porte le nom d'un projet de démo bloquerait la création : on le dit clairement.
  const clash = await sql(`select name from public.projects where name in (${Object.values(PROJECTS).map((p) => q(p.name)).join(', ')})`)
  if (clash.length) {
    console.error(`❌ Un projet nommé « ${clash.map((c) => c.name).join('», «')} » existe déjà et n'est pas un projet de démo. Relance avec --purge-projets-test pour le supprimer, ou renomme-le.`)
    process.exit(1)
  }
  const others = await sql(`select name from public.projects order by name`)
  if (others.length) console.log(`ℹ️  Projets existants conservés : ${others.map((o) => o.name).join(', ')} (option --purge-projets-test pour les supprimer).`)

  const ids = { karim: crypto.randomUUID(), lea: crypto.randomUUID(), hugo: crypto.randomUUID() }
  const [owner] = await sql(`select id from public.profiles where email = ${q(OWNER_EMAIL)}`)
  const data = build(ids, owner?.id ?? null)

  console.log('🌱 Création des comptes, projets, tickets, commentaires et heures de démo…')
  await sql(insertSql(data, ids, owner?.id ?? null, password))

  await writeFile(
    CREDENTIALS_FILE,
    [
      'Comptes de démonstration - Cockpit Kwark',
      'Fichier local ignoré par Git : ne le committe jamais et ne colle pas son contenu dans un message.',
      '',
      `Mot de passe (identique pour les 3 comptes) : ${password}`,
      '',
      ...Object.values(DEMO).map((u) => `${u.email}   ${u.role === 'membre' ? 'membre' : 'collaborateur'}`),
      '',
      'demo.karim : projets GoodGrades et Kwark LMS',
      'demo.lea   : projet MetaKwark',
      'demo.hugo  : collaborateur (Helpdesk, Mes demandes, Ma feuille de temps)',
      '',
    ].join('\n'),
    { mode: 0o600 },
  )

  const [stats] = await sql(`
    select (select count(*) from public.tickets)::int tickets,
           (select count(*) from public.tickets where status = 'bloque')::int bloques,
           (select count(*) from public.ticket_comments)::int commentaires,
           (select count(*) from public.time_entries)::int heures,
           (select count(*) from public.agent_logs)::int analyses`)
  console.log(`✅ Données de démo créées : 3 projets, ${stats.tickets} tickets (dont ${stats.bloques} bloqués), ${stats.commentaires} commentaires, ${stats.heures} lignes d'heures, ${stats.analyses} analyses de l'IA.`)
  console.log(`🔑 Identifiants : ${CREDENTIALS_FILE} (fichier local, ignoré par Git).`)
}

main().catch((e) => {
  console.error('❌', e.message)
  process.exit(1)
})
