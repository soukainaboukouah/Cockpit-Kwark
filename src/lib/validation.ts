export const KWARK_DOMAIN = '@kwark.education'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Renvoie un message d'erreur, ou null si l'adresse est acceptée. */
export function validateKwarkEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase()
  if (!email) return 'L’adresse e-mail est obligatoire.'
  if (!EMAIL_RE.test(email)) return 'L’adresse e-mail n’est pas valide.'
  if (!email.endsWith(KWARK_DOMAIN)) {
    return `Seules les adresses ${KWARK_DOMAIN} peuvent avoir un compte Cockpit Kwark.`
  }
  return null
}

export const PASSWORD_MIN_LENGTH = 8

export function validatePassword(password: string, confirmation: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`
  }
  if (password !== confirmation) return 'Les deux mots de passe ne sont pas identiques.'
  return null
}
