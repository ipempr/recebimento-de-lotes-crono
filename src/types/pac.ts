export const PAC_CONTACT_ROLES = [
  'Administrativo',
  'Técnico',
  'Gerente',
  'Proprietário'
] as const;

export type PacPredefinedRole = (typeof PAC_CONTACT_ROLES)[number];

export interface PacContact {
  id: string;
  name: string;
  role: string;
  phone: string;
  email: string;
}

export interface PacRecord {
  id: string;
  name: string;
  razaoSocial?: string;
  cnpj?: string;
  contacts?: PacContact[];
}

export function formatCNPJMask(value: string): string {
  const digits = String(value || '').replace(/\D/g, '').slice(0, 14);
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

export function formatPhoneBR(value: string): string {
  const digits = String(value || '').replace(/\D/g, '').slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function buildWhatsAppHref(phone: string): string | null {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 8) return null;
  const fullNumber =
    digits.length === 10 || digits.length === 11
      ? `55${digits}`
      : digits;
  return `https://wa.me/${fullNumber}`;
}

export function buildTelHref(phone: string): string | null {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 8) return null;
  return `tel:${digits}`;
}

export function sanitizePacContacts(raw: any): PacContact[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c) => c && typeof c === 'object')
    .map((c, idx) => ({
      id: typeof c.id === 'string' && c.id.trim() ? c.id.trim() : `contact_${Date.now()}_${idx}`,
      name: String(c.name || '').trim(),
      role: String(c.role || 'Administrativo').trim() || 'Administrativo',
      phone: formatPhoneBR(String(c.phone || '')),
      email: String(c.email || '').trim()
    }))
    .filter((c) => c.name || c.phone || c.email);
}
