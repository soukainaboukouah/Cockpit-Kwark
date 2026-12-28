import { useState, type FormEvent } from "react";
import { useAuth } from "../auth/AuthProvider";
import {
  Alert,
  Avatar,
  Button,
  Card,
  Checkbox,
  ConfirmModal,
  Input,
  PageHeader,
  Select,
  useToast,
} from "../components/ui";
import { frenchError } from "../lib/errors";
import { landingChoicesFor, ROLE_LABELS } from "../lib/roles";
import { supabase } from "../lib/supabase";
import { formatHours, parseDuration } from "../lib/timesheet";
import type { LandingPage, MyProfile } from "../types";

const MIN_PASSWORD = 8;
const MAX_TARGET_MINUTES = 60 * 60;

/** « Mon profil » : identité, préférences et sécurité de la personne connectée (jamais celles d'une autre). */
export function ProfilePage() {
  const { profile } = useAuth();
  if (!profile) return null;
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Mon compte"
        title="Mon profil"
        description="Vos informations, vos préférences et la sécurité de votre compte. Seule vous pouvez les modifier."
      />
      <div className="flex items-center gap-4">
        <Avatar name={profile.full_name || profile.email} size={56} />
        <div className="min-w-0">
          <p className="truncate text-lg font-bold text-heading">
            {profile.full_name || profile.email}
          </p>
          <p className="truncate text-sm text-muted">
            {profile.job_title ? `${profile.job_title} · ` : ""}
            {ROLE_LABELS[profile.role]}
          </p>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <IdentityCard profile={profile} />
        <PreferencesCard profile={profile} />
      </div>
      <SecurityCard profile={profile} />
    </div>
  );
}

/* ------------------------------ Identité ------------------------------ */

function IdentityCard({ profile }: { profile: MyProfile }) {
  const { refreshProfile } = useAuth();
  const toast = useToast();
  const [firstName, setFirstName] = useState(profile.first_name);
  const [lastName, setLastName] = useState(profile.last_name);
  const [jobTitle, setJobTitle] = useState(profile.job_title ?? "");
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!firstName.trim() && !lastName.trim()) {
      setNameError("Indiquez au moins votre prénom ou votre nom.");
      return;
    }
    setNameError(null);
    setSaving(true);
    const { error: updateError } = await supabase
      .from("profiles")
      .update({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        job_title: jobTitle.trim() || null,
      })
      .eq("id", profile.id);
    if (updateError) {
      setError(
        frenchError(
          updateError,
          "Vos informations n’ont pas pu être enregistrées. Réessayez.",
        ),
      );
    } else {
      await refreshProfile(true);
      toast.success("Votre profil a été mis à jour.");
    }
    setSaving(false);
  };

  return (
    <Card aria-labelledby="profil-identite">
      <h2 id="profil-identite" className="text-lg font-bold text-heading">
        Identité
      </h2>
      <form onSubmit={save} noValidate className="mt-4 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Prénom"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            maxLength={60}
            autoComplete="given-name"
            error={nameError}
          />
          <Input
            label="Nom"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            maxLength={60}
            autoComplete="family-name"
          />
        </div>
        <Input
          label="Intitulé du poste"
          value={jobTitle}
          onChange={(e) => setJobTitle(e.target.value)}
          maxLength={80}
          hint="Facultatif, par exemple « Chargée de projet »."
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="E-mail"
            value={profile.email}
            disabled
            readOnly
            hint="Votre adresse ne peut pas être modifiée."
          />
          <Input
            label="Rôle"
            value={ROLE_LABELS[profile.role]}
            disabled
            readOnly
            hint="Seule une super admin peut changer un rôle."
          />
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" loading={saving}>
          Enregistrer mes informations
        </Button>
      </form>
    </Card>
  );
}

/* ------------------------------ Préférences ------------------------------ */

function PreferencesCard({ profile }: { profile: MyProfile }) {
  const { refreshProfile } = useAuth();
  const toast = useToast();
  const [target, setTarget] = useState(
    formatHours(profile.weekly_target_minutes),
  );
  const [targetError, setTargetError] = useState<string | null>(null);
  const [assignmentEmail, setAssignmentEmail] = useState(
    profile.notify_assignment_email,
  );
  const [reminderEmail, setReminderEmail] = useState(
    profile.notify_reminder_email,
  );
  const [mentionEmail, setMentionEmail] = useState(
    profile.notify_mention_email,
  );
  const [landing, setLanding] = useState<LandingPage>(profile.landing_page);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const choices = landingChoicesFor(profile.role);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = parseDuration(target, MAX_TARGET_MINUTES);
    if (parsed.error !== undefined) {
      setTargetError(parsed.error);
      return;
    }
    if (parsed.minutes < 60) {
      setTargetError("L’objectif doit être d’au moins 1 heure par semaine.");
      return;
    }
    setTargetError(null);
    setSaving(true);
    const { error: updateError } = await supabase
      .from("profiles")
      .update({
        weekly_target_minutes: parsed.minutes,
        notify_assignment_email: assignmentEmail,
        notify_reminder_email: reminderEmail,
        notify_mention_email: mentionEmail,
        landing_page: landing,
      })
      .eq("id", profile.id);
    if (updateError) {
      setError(
        frenchError(
          updateError,
          "Vos préférences n’ont pas pu être enregistrées. Réessayez.",
        ),
      );
    } else {
      setTarget(formatHours(parsed.minutes));
      await refreshProfile(true);
      toast.success("Vos préférences ont été enregistrées.");
    }
    setSaving(false);
  };

  return (
    <Card aria-labelledby="profil-preferences">
      <h2 id="profil-preferences" className="text-lg font-bold text-heading">
        Préférences
      </h2>
      <form onSubmit={save} noValidate className="mt-4 space-y-5">
        <Input
          label="Objectif d’heures par semaine"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          inputMode="decimal"
          className="sm:max-w-xs"
          hint="En heures (35 par défaut). Il sert à votre feuille de temps et à « Mon travail »."
          error={targetError}
        />
        <Select
          label="Page d’arrivée après la connexion"
          value={landing}
          onChange={(v) => setLanding(v as LandingPage)}
          className="sm:max-w-xs"
          options={choices}
        />
        <fieldset className="min-w-0 space-y-3">
          <legend className="text-sm font-semibold text-ink">E-mails</legend>
          <Checkbox
            label="Recevoir un e-mail quand un ticket m’est assigné"
            checked={assignmentEmail}
            onChange={(e) => setAssignmentEmail(e.target.checked)}
          />
          {profile.role !== "collaborateur" && (
            <Checkbox
              label="Recevoir un e-mail quand on me mentionne dans une note"
              checked={mentionEmail}
              onChange={(e) => setMentionEmail(e.target.checked)}
            />
          )}
          <Checkbox
            label="Recevoir un e-mail de rappel quand je n’ai pas soumis ma semaine"
            checked={reminderEmail}
            onChange={(e) => setReminderEmail(e.target.checked)}
          />
          <p className="text-xs text-muted">
            Les notifications de la cloche restent toujours actives.
          </p>
        </fieldset>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" loading={saving}>
          Enregistrer mes préférences
        </Button>
      </form>
    </Card>
  );
}

/* ------------------------------ Sécurité ------------------------------ */

function SecurityCard({ profile }: { profile: MyProfile }) {
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{
    current?: string;
    next?: string;
    confirm?: string;
  }>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const found: typeof errors = {};
    if (!current) found.current = "Saisissez votre mot de passe actuel.";
    if (next.length < MIN_PASSWORD)
      found.next = `Le nouveau mot de passe doit contenir au moins ${MIN_PASSWORD} caractères.`;
    else if (next === current)
      found.next = "Le nouveau mot de passe doit être différent de l’actuel.";
    if (confirm !== next)
      found.confirm = "Les deux mots de passe ne sont pas identiques.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    // On vérifie d'abord l'ancien mot de passe : une session laissée ouverte ne suffit pas à le changer.
    const { error: checkError } = await supabase.auth.signInWithPassword({
      email: profile.email,
      password: current,
    });
    if (checkError) {
      setErrors({ current: "Le mot de passe actuel est incorrect." });
      setSaving(false);
      return;
    }
    const { error: updateError } = await supabase.auth.updateUser({
      password: next,
    });
    if (updateError) {
      setError(
        frenchError(
          updateError,
          "Le mot de passe n’a pas pu être changé. Réessayez.",
        ),
      );
    } else {
      setCurrent("");
      setNext("");
      setConfirm("");
      toast.success("Votre mot de passe a été changé.");
    }
    setSaving(false);
  };

  const signOutEverywhere = async () => {
    const { error: signOutError } = await supabase.auth.signOut({
      scope: "global",
    });
    if (signOutError)
      throw new Error(
        frenchError(signOutError, "La déconnexion a échoué. Réessayez."),
      );
  };

  return (
    <Card aria-labelledby="profil-securite">
      <h2 id="profil-securite" className="text-lg font-bold text-heading">
        Sécurité
      </h2>
      <div className="mt-4 grid gap-6 lg:grid-cols-2 lg:gap-10">
        <form onSubmit={changePassword} noValidate className="space-y-4">
          <h3 className="text-sm font-semibold text-ink">
            Changer mon mot de passe
          </h3>
          <Input
            label="Mot de passe actuel"
            type="password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            autoComplete="current-password"
            className="sm:max-w-sm"
            error={errors.current}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Nouveau mot de passe"
              type="password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              autoComplete="new-password"
              hint={`${MIN_PASSWORD} caractères au minimum.`}
              error={errors.next}
            />
            <Input
              label="Confirmer le nouveau mot de passe"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              error={errors.confirm}
            />
          </div>
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" loading={saving}>
            Changer le mot de passe
          </Button>
        </form>

        <div className="border-t border-line pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-10">
          <h3 className="text-sm font-semibold text-ink">
            Appareils connectés
          </h3>
          <p className="mt-1 text-sm text-muted">
            Si vous avez oublié de vous déconnecter d’un ordinateur, fermez
            toutes vos sessions d’un coup.
          </p>
          <Button
            variant="secondary"
            className="mt-3"
            onClick={() => setConfirmSignOut(true)}
          >
            Se déconnecter de tous les appareils
          </Button>
        </div>
      </div>

      <ConfirmModal
        open={confirmSignOut}
        title="Se déconnecter partout ?"
        confirmLabel="Me déconnecter partout"
        onConfirm={signOutEverywhere}
        onClose={() => setConfirmSignOut(false)}
      >
        <p>
          Vous serez déconnectée de cet appareil et de tous les autres. Il
          faudra vous reconnecter avec votre mot de passe.
        </p>
      </ConfirmModal>
    </Card>
  );
}
