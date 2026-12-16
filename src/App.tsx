/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { 
  collection, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  setDoc,
  doc, 
  query, 
  orderBy, 
  Timestamp,
  getDoc,
  getDocFromServer,
  deleteDoc,
  getDocs,
  getDocsFromServer,
  writeBatch,
  where,
  limit
} from 'firebase/firestore';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  User
} from 'firebase/auth';
import { db, auth } from './firebase';
import { 
  Plus, 
  Search, 
  Filter, 
  LogOut, 
  Settings, 
  ChevronRight, 
  Calendar, 
  User as UserIcon, 
  CheckCircle2, 
  Clock, 
  AlertCircle,
  AlertTriangle,
  Trash2,
  Edit3,
  X,
  Check,
  BarChart3,
  TrendingUp,
  History,
  FileSpreadsheet,
  Download,
  Upload,
  Loader2,
  ChevronDown,
  Copy,
  Sparkles,
  BookOpen,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  FileCheck,
  RefreshCw,
  UserCheck,
  UserX,
  LayoutDashboard,
  Bell,
  Menu,
  Table2,
  LayoutGrid,
  Cloud,
  HardDrive,
  SlidersHorizontal,
  Building2,
  Phone,
  Users,
  Camera,
  PanelLeftClose,
  PanelLeftOpen,
  Megaphone
} from 'lucide-react';
import { format, addDays, differenceInDays, isAfter, isBefore, startOfDay, parse } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { read, utils, writeFile } from 'xlsx';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  LineChart,
  Line,
  AreaChart,
  Area
} from 'recharts';
import NotificationsPanel from './components/NotificationsPanel';
import NotificationTemplatesManager from './components/NotificationTemplatesManager';
import NotificationRulesPanel from './components/NotificationRulesPanel';
import ProductivityWeightsPanel from './components/ProductivityWeightsPanel';
import TachographReadingPanel from './components/TachographReadingPanel';
import DatabaseBackupPanel from './components/DatabaseBackupPanel';
import PacDetailsModal from './components/PacDetailsModal';
import { SystemTutorial } from './components/SystemTutorial';
import { ConfigPasswordGate } from './components/ConfigPasswordGate';
import UserManagementPanel, { UserProfile } from './components/UserManagementPanel';
import AnnouncementPopupModal from './components/AnnouncementPopupModal';
import AnnouncementsManagerPanel from './components/AnnouncementsManagerPanel';
import {
  AnnouncementBanner,
  ANNOUNCEMENTS_STORAGE_KEY,
  ANNOUNCEMENTS_SEEDED_KEY,
  ROBERTO_BANNER_ID,
  createDefaultRobertoBanner,
  isAnnouncementCurrentlyVisible,
  sortAnnouncements,
  sanitizeAnnouncementInput,
  readDismissedBannerIds,
  addDismissedBannerId,
  clearDismissedBannerIds
} from './types/announcements';
import {
  NotificationRulesConfig,
  DEFAULT_NOTIFICATION_RULES,
  NOTIFICATION_RULES_STORAGE_KEY,
  sanitizeNotificationRules
} from './types/notificationRules';
import {
  ProductivityWeightsConfig,
  DEFAULT_PRODUCTIVITY_WEIGHTS,
  PRODUCTIVITY_WEIGHTS_STORAGE_KEY,
  sanitizeProductivityWeights,
  formatWeightPercent
} from './types/productivityWeights';
import {
  PacContact,
  PacRecord,
  sanitizePacContacts
} from './types/pac';

export { DEFAULT_NOTIFICATION_RULES, sanitizeNotificationRules };
export type { NotificationRulesConfig };

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Resize and compress uploaded branding images (logo / signatures) to minimize Firestore document size
async function compressImageFile(file: File, maxWidth: number, maxHeight: number): Promise<string> {
  const readAsDataUrl = (f: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve((reader.result as string) || '');
      reader.onerror = () => reject(new Error('Falha ao ler imagem.'));
      reader.readAsDataURL(f);
    });

  const originalDataUrl = await readAsDataUrl(file);
  if (file.type === 'image/svg+xml' || typeof document === 'undefined') {
    return originalDataUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        const scale = Math.min(1, maxWidth / width, maxHeight / height);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(originalDataUrl);
          return;
        }
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const webpUrl = canvas.toDataURL('image/webp', 0.85);
        const pngUrl = canvas.toDataURL('image/png');
        const candidate = webpUrl.startsWith('data:image/webp') && webpUrl.length < pngUrl.length ? webpUrl : pngUrl;
        resolve(candidate.length < originalDataUrl.length ? candidate : originalDataUrl);
      } catch {
        resolve(originalDataUrl);
      }
    };
    img.onerror = () => resolve(originalDataUrl);
    img.src = originalDataUrl;
  });
}

// Helper to parse "yyyy-MM-dd" date strings into local Date objects at noon to avoid timezone timezone-shifting bugs.
function parseLocalDate(dateStr: string): Date {
  if (!dateStr) return new Date();
  const parts = dateStr.split('-');
  if (parts.length !== 3) return new Date(dateStr);
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  return new Date(year, month - 1, day, 12, 0, 0);
}

// Types
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: any;
}

interface Batch {
  id: string;
  pac: string;
  periodoInicial: Timestamp;
  periodoFinal: Timestamp;
  numEnsaios: number;
  status: string;
  recebidoPor: string;
  recebidoEm: Timestamp;
  lidoPor?: string;
  lidoEm?: Timestamp;
  conferidoPor?: string;
  conferidoEm?: Timestamp;
  ensaioForaDoPrazo?: boolean;
  nonConformities?: any[];
}

interface ConfigItem {
  id: string;
  name: string;
  color?: string;
  rule?: any;
  templates?: any;
  razaoSocial?: string;
  cnpj?: string;
  contacts?: PacContact[];
}

class LocalTimestamp {
  seconds: number;
  nanoseconds: number;
  constructor(seconds: number, nanoseconds: number) {
    this.seconds = seconds;
    this.nanoseconds = nanoseconds;
  }
  toDate() {
    return new Date(this.seconds * 1000);
  }
  toMillis() {
    return this.seconds * 1000;
  }
  isEqual(other: any) {
    return other && other.seconds === this.seconds && other.nanoseconds === this.nanoseconds;
  }
  toJSON() {
    return { seconds: this.seconds, nanoseconds: this.nanoseconds, type: 'timestamp' };
  }
  valueOf() {
    return `Timestamp(seconds=${this.seconds}, nanoseconds=${this.nanoseconds})`;
  }
  static now() {
    return new LocalTimestamp(Math.floor(Date.now() / 1000), 0);
  }
  static fromDate(date: Date) {
    return new LocalTimestamp(Math.floor(date.getTime() / 1000), 0);
  }
  static fromMillis(ms: number) {
    return new LocalTimestamp(Math.floor(ms / 1000), 0);
  }
}

function parseLocalTimestamp(raw: any): any {
  if (!raw) return null;
  if (typeof raw.toDate === 'function') return raw;
  if (typeof raw === 'object' && raw.seconds !== undefined) {
    return new LocalTimestamp(raw.seconds, raw.nanoseconds || 0);
  }
  if (typeof raw === 'string') {
    return LocalTimestamp.fromDate(new Date(raw));
  }
  if (typeof raw === 'number') {
    return LocalTimestamp.fromMillis(raw);
  }
  return LocalTimestamp.now();
}

function toSafeDate(ts: any): Date | null {
  if (!ts) return null;
  if (typeof ts.toDate === 'function') {
    try {
      const d = ts.toDate();
      return d instanceof Date && !isNaN(d.getTime()) ? d : null;
    } catch {
      return null;
    }
  }
  if (ts instanceof Date) {
    return !isNaN(ts.getTime()) ? ts : null;
  }
  if (typeof ts === 'object' && typeof ts.seconds === 'number') {
    const d = new Date(ts.seconds * 1000);
    return !isNaN(d.getTime()) ? d : null;
  }
  if (typeof ts === 'string' || typeof ts === 'number') {
    const d = new Date(ts);
    return !isNaN(d.getTime()) ? d : null;
  }
  return null;
}

// Regra Oficial de Prazo de Entrega do PAC (padrão 10d + 7d Correios = 17d, configurável em Configurações -> Regras de Notificação):
export const PRAZO_BASE_PAC_DIAS = DEFAULT_NOTIFICATION_RULES.prazoBaseDias;
export const TOLERANCIA_CORREIOS_DIAS = DEFAULT_NOTIFICATION_RULES.toleranciaCorreiosDias;
export const PRAZO_MAXIMO_ENTREGA_PAC_DIAS = PRAZO_BASE_PAC_DIAS + TOLERANCIA_CORREIOS_DIAS; // 17 dias padrão

let globalNotificationRules: NotificationRulesConfig = (() => {
  try {
    const saved = typeof window !== 'undefined' ? localStorage.getItem(NOTIFICATION_RULES_STORAGE_KEY) : null;
    return saved ? sanitizeNotificationRules(JSON.parse(saved)) : { ...DEFAULT_NOTIFICATION_RULES };
  } catch {
    return { ...DEFAULT_NOTIFICATION_RULES };
  }
})();

export function setGlobalNotificationRules(rules: NotificationRulesConfig) {
  globalNotificationRules = sanitizeNotificationRules(rules);
}

export function getGlobalNotificationRules(): NotificationRulesConfig {
  return globalNotificationRules;
}

export interface DeadlineExtension {
  id: string;
  name: string;
  startDate: string; // yyyy-MM-dd
  endDate: string;   // yyyy-MM-dd
  mode: 'add_days' | 'disregard'; // 'add_days' = Adicionar dias ao prazo | 'disregard' = Desconsiderar prazo no período
  customDays?: number;
  active: boolean;
  createdAt?: string;
}

let globalDeadlineExtensions: DeadlineExtension[] = (() => {
  try {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('lotes_deadline_extensions') : null;
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
})();

export function setGlobalDeadlineExtensions(exts: DeadlineExtension[]) {
  globalDeadlineExtensions = Array.isArray(exts) ? exts : [];
}

export function getGlobalDeadlineExtensions(): DeadlineExtension[] {
  return globalDeadlineExtensions;
}

export function evaluatePacDeliveryDeadline(
  periodoInicial: any,
  recebidoEm: any,
  manualFlag?: any,
  extensionsOverride?: DeadlineExtension[],
  rulesOverride?: NotificationRulesConfig
) {
  const activeRules = rulesOverride ? sanitizeNotificationRules(rulesOverride) : globalNotificationRules;
  const baseDays = activeRules.prazoBaseDias;
  const correiosDays = activeRules.toleranciaCorreiosDias;
  const baseMaxDays = baseDays + correiosDays;

  const pInicialDate = toSafeDate(periodoInicial);
  const recebidoEmDate = toSafeDate(recebidoEm);
  const activeExtensions = (extensionsOverride || globalDeadlineExtensions).filter(
    e => e && e.active !== false && e.startDate && e.endDate
  );

  let addedExtensionDays = 0;
  let isDisregardedByRecess = false;
  const appliedExtensions: Array<{
    id: string;
    name: string;
    mode: 'add_days' | 'disregard';
    daysAdded: number;
    startDate: string;
    endDate: string;
  }> = [];

  if (pInicialDate && activeExtensions.length > 0) {
    const batchStart = startOfDay(pInicialDate);
    const baseMaxEnd = addDays(batchStart, baseMaxDays);
    const batchCheckEnd = recebidoEmDate
      ? (isAfter(startOfDay(recebidoEmDate), baseMaxEnd) ? startOfDay(recebidoEmDate) : baseMaxEnd)
      : baseMaxEnd;

    activeExtensions.forEach(ext => {
      const extStart = startOfDay(parseLocalDate(ext.startDate));
      const extEnd = startOfDay(parseLocalDate(ext.endDate));
      if (isNaN(extStart.getTime()) || isNaN(extEnd.getTime())) return;

      const overlaps = !isAfter(batchStart, extEnd) && !isBefore(batchCheckEnd, extStart);
      if (overlaps) {
        const intervalDays = Math.max(1, differenceInDays(extEnd, extStart) + 1);
        const daysToAdd = ext.mode === 'add_days'
          ? (typeof ext.customDays === 'number' && ext.customDays > 0 ? ext.customDays : intervalDays)
          : 0;

        if (ext.mode === 'disregard') {
          isDisregardedByRecess = true;
        } else if (ext.mode === 'add_days') {
          addedExtensionDays += daysToAdd;
        }

        appliedExtensions.push({
          id: ext.id,
          name: ext.name,
          mode: ext.mode,
          daysAdded: daysToAdd,
          startDate: ext.startDate,
          endDate: ext.endDate
        });
      }
    });
  }

  const effectiveMaxDays = baseMaxDays + addedExtensionDays;
  const baseDeadlineDate = pInicialDate ? addDays(startOfDay(pInicialDate), baseDays) : null;
  const maxDeadlineDate = pInicialDate ? addDays(startOfDay(pInicialDate), effectiveMaxDays) : null;
  const elapsedDays = (pInicialDate && recebidoEmDate)
    ? differenceInDays(startOfDay(recebidoEmDate), startOfDay(pInicialDate))
    : null;

  const isOver17Days = !isDisregardedByRecess && elapsedDays !== null && elapsedDays > effectiveMaxDays;
  const isWithinCorreiosTolerance = !isDisregardedByRecess && elapsedDays !== null && elapsedDays > baseDays && elapsedDays <= effectiveMaxDays;
  const isExemptByCheckbox = manualFlag === false || manualFlag === 'false';

  let isLate = false;
  if (isExemptByCheckbox || isDisregardedByRecess) {
    // Quando o checkbox do lote está desmarcado (manualFlag === false) ou há recesso isentando o período, o lote fica isento do atraso
    isLate = false;
  } else if (addedExtensionDays > 0 && elapsedDays !== null) {
    isLate = elapsedDays > effectiveMaxDays;
  } else if (elapsedDays !== null && elapsedDays <= effectiveMaxDays) {
    // Dentro do prazo configurado (base + Correios), não penaliza o PAC mesmo que tenha flag antiga
    isLate = false;
  } else {
    isLate = Boolean(manualFlag === true || manualFlag === 'true' || isOver17Days);
  }

  const daysOverLimit = isOver17Days && elapsedDays !== null
    ? elapsedDays - effectiveMaxDays
    : 0;

  return {
    pInicialDate,
    recebidoEmDate,
    baseDeadlineDate,
    maxDeadlineDate,
    baseDays,
    correiosDays,
    baseMaxDays,
    effectiveMaxDays,
    addedExtensionDays,
    isDisregardedByRecess,
    isExemptByCheckbox,
    appliedExtensions,
    elapsedDays,
    isOver17Days,
    isWithinCorreiosTolerance,
    isLate,
    daysOverLimit
  };
}

interface AuthErrorDetails {
  code: string;
  title: string;
  message: string;
  actionHtml?: string;
}

function parseAuthError(err: any): AuthErrorDetails {
  const code = err?.code || '';
  const message = err?.message || String(err);
  
  if (code === 'auth/unauthorized-domain' || message.includes('unauthorized-domain') || message.includes('domain is not authorized')) {
    const currentDomain = window.location.hostname;
    return {
      code: 'auth/unauthorized-domain',
      title: 'Domínio Não Autorizado',
      message: `O domínio atual (${currentDomain}) não está na lista de domínios autorizados no Firebase.`,
      actionHtml: `
        <div class="mt-3 text-sm space-y-2 text-[#0F4C5C]">
          <p>Para corrigir, siga os passos abaixo no seu painel do Firebase (ID do Projeto: <strong class="select-all bg-slate-50 px-1 rounded">ai-studio-applet-webapp-71b30</strong>):</p>
          <ol class="list-decimal list-inside space-y-2 pl-1 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs text-left">
            <li>Acesse o link direto do console Firebase: <br/>
              <a href="https://console.firebase.google.com/project/ai-studio-applet-webapp-71b30/authentication/settings" target="_blank" rel="noopener noreferrer" class="underline font-bold text-blue-600 hover:text-blue-800 break-all">
                Abrir Painel de Configurações
              </a>
            </li>
            <li>Encontre a seção de <strong>"Domínios autorizados"</strong> (Authorized domains).</li>
            <li>Clique em <strong>"Adicionar domínio"</strong>.</li>
            <li>Insira este domínio exatamente: <code class="bg-white border border-slate-200 px-1.5 py-0.5 rounded text-red-600 font-mono text-xs select-all font-bold">${currentDomain}</code> e clique em <strong>Adicionar</strong>.</li>
            <li>Caso precise carregar no editor ou painel de desenvolvimento, verifique se também adicionou: <br/><code class="bg-white border border-slate-200 px-1.5 py-0.5 rounded font-mono text-xs select-all font-bold">ais-dev-2wvwziemydj4o6k52si3ec-323441203869.us-east1.run.app</code>.</li>
          </ol>
          <p class="text-xs text-slate-600">Após realizar este passo no console do Firebase, basta atualizar esta página e tentar o login novamente!</p>
        </div>
      `
    };
  }
  
  if (code === 'auth/operation-not-allowed' || message.includes('operation-not-allowed')) {
    return {
      code: 'auth/operation-not-allowed',
      title: 'Login Google Desabilitado',
      message: 'O provedor de login com Google não foi ativado no painel de controle do Firebase.',
      actionHtml: `
        <div class="mt-3 text-sm space-y-2 text-[#0F4C5C]">
          <p>Para ativar o login social:</p>
          <ol class="list-decimal list-inside space-y-2 pl-1 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs text-left">
            <li>Acesse o link: <br/>
              <a href="https://console.firebase.google.com/project/ai-studio-applet-webapp-71b30/authentication/providers" target="_blank" rel="noopener noreferrer" class="underline font-bold text-blue-600 hover:text-blue-800 break-all">
                Abrir Métodos de Login no Firebase
              </a>
            </li>
            <li>Clique em <strong>"Adicionar novo provedor"</strong> e selecione <strong>Google</strong>.</li>
            <li>Ative o provedor, selecione um <strong>e-mail de suporte</strong> do projeto e clique em <strong>Salvar</strong>.</li>
          </ol>
        </div>
      `
    };
  }

  if (code === 'auth/popup-blocked') {
    return {
      code,
      title: 'Popup Bloqueado pelo Navegador',
      message: 'A janela pop-up de login do Google foi bloqueada pelo seu navegador.',
      actionHtml: `
        <div class="mt-3 text-sm space-y-1 text-[#0F4C5C] text-left">
          <p>Como resolver:</p>
          <ul class="list-disc list-inside space-y-1 pl-1 text-xs">
            <li>Procure pelo ícone de popup bloqueado na barra de endereços (geralmente no canto superior direito) e selecione <strong>Sempre permitir popups deste site</strong>.</li>
            <li>Após habilitar, tente clicar em <strong>"Entrar com Google"</strong> novamente.</li>
            <li>Ou utilize o <strong>Acesso Demonstrativo Local</strong> abaixo para usar offline!</li>
          </ul>
        </div>
      `
    };
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      code,
      title: 'Login Cancelado',
      message: 'A janela de login com o Google foi fechada antes de o login ser concluído.',
      actionHtml: `
        <div class="mt-3 text-sm text-[#0F4C5C] text-xs text-left">
          <p>Por favor, clique em <strong>"Entrar com Google"</strong> novamente para tentar outra vez.</p>
        </div>
      `
    };
  }

  return {
    code,
    title: 'Erro de Autenticação',
    message: message || 'Não foi possível efetuar o login usando a Conta Google.',
    actionHtml: `
      <div class="mt-3 text-xs text-slate-700 text-left">
        <p class="font-mono text-[11px] bg-slate-50 p-2 rounded border border-slate-200 text-red-600 break-all">Código: ${code || 'Desconhecido'}<br/>Mensagem: ${message}</p>
        <p class="mt-2 text-xs">Tente novamente ou use o <strong>Acesso Demonstrativo Local</strong> para testar as funcionalidades do aplicativo imediatamente.</p>
      </div>
    `
  };
}

function PendingApprovalScreen({ user, onRefresh, onLogout }: { user: any; onRefresh: () => void; onLogout: () => void }) {
  const [checking, setChecking] = useState(false);

  const handleCheckAgain = async () => {
    setChecking(true);
    await onRefresh();
    setTimeout(() => setChecking(false), 600);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-lg rounded-xl border border-slate-200 shadow-sm p-8 text-center">
        <div className="w-12 h-12 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-center text-amber-700 mx-auto mb-5">
          <Clock size={24} />
        </div>

        <p className="text-xs font-semibold text-amber-700 mb-1.5">
          Solicitação de acesso em análise
        </p>

        <h2 className="text-xl font-display font-bold text-slate-900 tracking-tight mb-2">
          Aguardando liberação do Administrador
        </h2>

        <p className="text-sm text-slate-600 leading-relaxed mb-6">
          Olá, <strong className="text-slate-900">{user?.displayName || 'Usuário'}</strong>. Sua conta <strong className="text-slate-900">{user?.email}</strong> foi registrada e aguarda aprovação de um Administrador do IPEM-PR para acesso ao sistema.
        </p>

        <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 text-left text-xs space-y-2.5 mb-6">
          <div className="flex justify-between items-center gap-3">
            <span className="text-slate-500">E-mail solicitado</span>
            <span className="font-semibold text-slate-900 font-mono truncate">{user?.email}</span>
          </div>
          <div className="flex justify-between items-center gap-3">
            <span className="text-slate-500">Situação</span>
            <span className="font-semibold text-amber-700">Pendente de liberação</span>
          </div>
          <div className="flex justify-between items-center gap-3">
            <span className="text-slate-500">Verificado em</span>
            <span className="font-medium text-slate-700 font-mono tabular-nums">{format(new Date(), "dd/MM/yyyy HH:mm")}</span>
          </div>
        </div>

        <div className="space-y-2.5">
          <button
            onClick={handleCheckAgain}
            disabled={checking}
            className="w-full py-2.5 px-4 bg-[#0F4C5C] text-white font-medium text-sm rounded-lg hover:bg-[#0B3B48] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {checking ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
            <span>Verificar se já foi aprovado</span>
          </button>

          <button
            onClick={onLogout}
            className="w-full py-2.5 px-4 bg-white border border-slate-200 text-slate-700 font-medium text-sm rounded-lg hover:bg-slate-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut size={16} />
            <span>Sair / Entrar com outra conta</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function AccessDeniedScreen({ user, onLogout }: { user: any; onLogout: () => void }) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-lg rounded-xl border border-red-200 shadow-sm p-8 text-center">
        <div className="w-12 h-12 bg-red-50 border border-red-200 rounded-xl flex items-center justify-center text-red-700 mx-auto mb-5">
          <AlertCircle size={24} />
        </div>

        <p className="text-xs font-semibold text-red-700 mb-1.5">
          Acesso não aprovado
        </p>

        <h2 className="text-xl font-display font-bold text-slate-900 tracking-tight mb-2">
          Acesso recusado ao sistema
        </h2>

        <p className="text-sm text-slate-600 leading-relaxed mb-6">
          A solicitação de acesso para a conta <strong className="text-slate-900">{user?.email}</strong> não foi aprovada pelo Administrador do sistema.
        </p>

        <button
          onClick={onLogout}
          className="w-full py-2.5 px-4 bg-red-700 text-white font-medium text-sm rounded-lg hover:bg-red-800 transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut size={16} />
          <span>Sair do Sistema</span>
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const [isLocalMode, setIsLocalMode] = useState(() => {
    return localStorage.getItem('lotes_isLocalMode') === 'true';
  });
  const [user, setUser] = useState<User | null>(null);
  const [currentUserProfile, setCurrentUserProfile] = useState<UserProfile | null>(null);
  const [userProfileLoading, setUserProfileLoading] = useState<boolean>(true);
  const [profileSyncError, setProfileSyncError] = useState<string | null>(null);
  const [profileRetryTick, setProfileRetryTick] = useState<number>(0);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [pacs, setPacs] = useState<ConfigItem[]>([]);
  const [collaborators, setCollaborators] = useState<ConfigItem[]>([]);
  const [statuses, setStatuses] = useState<ConfigItem[]>([]);
  const [nonConformitiesConfigs, setNonConformitiesConfigs] = useState<ConfigItem[]>([]);
  const [framings, setFramings] = useState<any[]>([]);
  const [nonConformityRecords, setNonConformityRecords] = useState<any[]>([]);
  const [notificationTypes, setNotificationTypes] = useState<ConfigItem[]>([]);
  const [generatedNotifications, setGeneratedNotifications] = useState<any[]>([]);
  
  interface Signature {
    id: string;
    name: string;
    role: string;
    imageUrl: string;
  }

  const [logoUrl, setLogoUrl] = useState<string>(() => {
    return localStorage.getItem('lotes_logoUrl') || '';
  });

  const [signatures, setSignatures] = useState<Signature[]>(() => {
    try {
      const saved = localStorage.getItem('lotes_signatures');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const saveLogoUrl = async (newUrl: string) => {
    setLogoUrl(newUrl);
    if (newUrl) {
      localStorage.setItem('lotes_logoUrl', newUrl);
    } else {
      localStorage.removeItem('lotes_logoUrl');
    }
    if (!isLocalMode) {
      try {
        await setDoc(doc(db, 'configs', 'branding'), { logoUrl: newUrl }, { merge: true });
      } catch (err) {
        console.error("Erro ao salvar logo no Firestore:", err);
        handleFirestoreError(err, OperationType.WRITE, 'configs/branding');
      }
    }
  };

  const saveSignatures = async (newSigs: Signature[]) => {
    setSignatures(newSigs);
    localStorage.setItem('lotes_signatures', JSON.stringify(newSigs));
    if (!isLocalMode) {
      try {
        await setDoc(doc(db, 'configs', 'branding'), { signatures: newSigs }, { merge: true });
      } catch (err) {
        console.error("Erro ao salvar assinaturas no Firestore:", err);
        handleFirestoreError(err, OperationType.WRITE, 'configs/branding');
      }
    }
  };

  const [configPassword, setConfigPassword] = useState<string>(() => {
    return localStorage.getItem('lotes_config_password') || '32512240';
  });

  const [isConfigUnlocked, setIsConfigUnlocked] = useState<boolean>(() => {
    return localStorage.getItem('lotes_config_unlocked') === 'true';
  });

  const saveConfigPassword = async (newPassword: string) => {
    setConfigPassword(newPassword);
    localStorage.setItem('lotes_config_password', newPassword);
    if (!isLocalMode) {
      try {
        await setDoc(doc(db, 'configs', 'security'), { password: newPassword }, { merge: true });
      } catch (err) {
        console.error("Erro ao salvar senha no Firestore:", err);
        handleFirestoreError(err, OperationType.WRITE, 'configs/security');
      }
    }
  };

  const [deadlineExtensions, setDeadlineExtensions] = useState<DeadlineExtension[]>(() => {
    try {
      const saved = localStorage.getItem('lotes_deadline_extensions');
      const parsed = saved ? JSON.parse(saved) : [];
      setGlobalDeadlineExtensions(parsed);
      return parsed;
    } catch {
      return [];
    }
  });

  useEffect(() => {
    setGlobalDeadlineExtensions(deadlineExtensions);
  }, [deadlineExtensions]);

  const saveDeadlineExtensions = async (newExtensions: DeadlineExtension[]) => {
    setDeadlineExtensions(newExtensions);
    setGlobalDeadlineExtensions(newExtensions);
    localStorage.setItem('lotes_deadline_extensions', JSON.stringify(newExtensions));
    if (!isLocalMode) {
      try {
        await setDoc(doc(db, 'configs', 'deadlines'), { items: newExtensions }, { merge: true });
      } catch (err) {
        console.error("Erro ao salvar ampliações de prazo no Firestore:", err);
        handleFirestoreError(err, OperationType.WRITE, 'configs/deadlines');
      }
    }
  };

  const [notificationRules, setNotificationRules] = useState<NotificationRulesConfig>(() => {
    try {
      const saved = localStorage.getItem(NOTIFICATION_RULES_STORAGE_KEY);
      const parsed = saved ? sanitizeNotificationRules(JSON.parse(saved)) : { ...DEFAULT_NOTIFICATION_RULES };
      setGlobalNotificationRules(parsed);
      return parsed;
    } catch {
      return { ...DEFAULT_NOTIFICATION_RULES };
    }
  });

  useEffect(() => {
    setGlobalNotificationRules(notificationRules);
  }, [notificationRules]);

  const saveNotificationRules = async (newRules: NotificationRulesConfig) => {
    const sanitized = sanitizeNotificationRules(newRules);
    setNotificationRules(sanitized);
    setGlobalNotificationRules(sanitized);
    localStorage.setItem(NOTIFICATION_RULES_STORAGE_KEY, JSON.stringify(sanitized));
    if (!isLocalMode) {
      try {
        await setDoc(doc(db, 'configs', 'notification_rules'), sanitized, { merge: true });
      } catch (err) {
        console.error("Erro ao salvar regras de notificação no Firestore:", err);
        handleFirestoreError(err, OperationType.WRITE, 'configs/notification_rules');
        throw err;
      }
    }
  };

  const [productivityWeights, setProductivityWeights] = useState<ProductivityWeightsConfig>(() => {
    try {
      const saved = localStorage.getItem(PRODUCTIVITY_WEIGHTS_STORAGE_KEY);
      return saved ? sanitizeProductivityWeights(JSON.parse(saved)) : { ...DEFAULT_PRODUCTIVITY_WEIGHTS };
    } catch {
      return { ...DEFAULT_PRODUCTIVITY_WEIGHTS };
    }
  });

  const [requestedConfigTab, setRequestedConfigTab] = useState<string | null>(null);

  const saveProductivityWeights = async (newWeights: ProductivityWeightsConfig) => {
    const sanitized = sanitizeProductivityWeights({
      ...newWeights,
      updatedAt: new Date().toISOString(),
      updatedBy: user?.email || 'Administrador'
    });
    setProductivityWeights(sanitized);
    localStorage.setItem(PRODUCTIVITY_WEIGHTS_STORAGE_KEY, JSON.stringify(sanitized));
    if (!isLocalMode) {
      try {
        await setDoc(doc(db, 'configs', 'productivity_weights'), sanitized, { merge: true });
      } catch (err) {
        console.error("Erro ao salvar pesos de produtividade no Firestore:", err);
        handleFirestoreError(err, OperationType.WRITE, 'configs/productivity_weights');
        throw err;
      }
    }
  };

  const handleOpenProductivityWeightsShortcut = useCallback(() => {
    setRequestedConfigTab('productivity_weights');
    setActiveTab('config');
  }, []);

  // Scheduled Popup Announcement Banners
  const [announcements, setAnnouncements] = useState<AnnouncementBanner[]>([]);
  const [announcementsLoaded, setAnnouncementsLoaded] = useState(false);
  const [dismissedBannerIds, setDismissedBannerIds] = useState<string[]>(() => readDismissedBannerIds());
  const [sessionDismissedBannerIds, setSessionDismissedBannerIds] = useState<string[]>([]);
  const [previewBanner, setPreviewBanner] = useState<AnnouncementBanner | null>(null);
  const announcementsPendingCloudSeedRef = useRef(false);

  const visiblePopupBanners = useMemo(() => {
    if (!announcementsLoaded) return [];
    return announcements.filter(
      (banner) =>
        isAnnouncementCurrentlyVisible(banner) &&
        !dismissedBannerIds.includes(banner.id) &&
        !sessionDismissedBannerIds.includes(banner.id)
    );
  }, [announcements, announcementsLoaded, dismissedBannerIds, sessionDismissedBannerIds]);

  const handleDismissBannerSession = useCallback((bannerId: string) => {
    setSessionDismissedBannerIds((prev) => (prev.includes(bannerId) ? prev : [...prev, bannerId]));
  }, []);

  const handleDismissBannerPermanently = useCallback((bannerId: string) => {
    const next = addDismissedBannerId(bannerId);
    setDismissedBannerIds(next);
    setSessionDismissedBannerIds((prev) => (prev.includes(bannerId) ? prev : [...prev, bannerId]));
  }, []);

  const handleResetDismissedBannersInBrowser = useCallback(() => {
    clearDismissedBannerIds();
    setDismissedBannerIds([]);
    setSessionDismissedBannerIds([]);
  }, []);

  const handleSaveAnnouncement = async (payload: {
    id?: string;
    title: string;
    imageUrl: string;
    startDate: string;
    endDate: string;
    active: boolean;
  }) => {
    const existing = payload.id ? announcements.find((a) => a.id === payload.id) : undefined;
    const sanitized = sanitizeAnnouncementInput({
      title: payload.title,
      imageUrl: payload.imageUrl,
      startDate: payload.startDate,
      endDate: payload.endDate,
      active: payload.active,
      createdAt: existing?.createdAt,
      createdBy: existing?.createdBy || user?.email || 'Administrador'
    });

    if (isLocalMode) {
      const nextId = payload.id || `banner_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const nextItem: AnnouncementBanner = { id: nextId, ...sanitized };
      const nextList = sortAnnouncements(
        payload.id
          ? announcements.map((a) => (a.id === payload.id ? nextItem : a))
          : [nextItem, ...announcements]
      );
      setAnnouncements(nextList);
      localStorage.setItem(ANNOUNCEMENTS_STORAGE_KEY, JSON.stringify(nextList));
      localStorage.setItem(ANNOUNCEMENTS_SEEDED_KEY, 'true');
      return;
    }

    try {
      let savedId = payload.id;
      if (savedId) {
        await setDoc(doc(db, 'announcements', savedId), sanitized, { merge: true });
      } else {
        const createdRef = await addDoc(collection(db, 'announcements'), sanitized);
        savedId = createdRef.id;
      }
      await setDoc(
        doc(db, 'configs', 'announcements_meta'),
        { seeded: true, updatedAt: new Date().toISOString() },
        { merge: true }
      ).catch(() => {});

      const nextItem: AnnouncementBanner = { id: savedId, ...sanitized };
      setAnnouncements((prev) => {
        const exists = prev.some((a) => a.id === savedId);
        const merged = exists
          ? prev.map((a) => (a.id === savedId ? nextItem : a))
          : [nextItem, ...prev];
        return sortAnnouncements(merged);
      });
    } catch (err) {
      console.error("Erro ao salvar aviso em popup:", err);
      handleFirestoreError(err, OperationType.WRITE, payload.id ? `announcements/${payload.id}` : 'announcements');
      throw err;
    }
  };

  const handleToggleAnnouncementActive = async (banner: AnnouncementBanner) => {
    await handleSaveAnnouncement({
      id: banner.id,
      title: banner.title,
      imageUrl: banner.imageUrl,
      startDate: banner.startDate,
      endDate: banner.endDate,
      active: !banner.active
    });
  };

  const handleDeleteAnnouncement = async (bannerId: string) => {
    if (isLocalMode) {
      const nextList = announcements.filter((a) => a.id !== bannerId);
      setAnnouncements(nextList);
      localStorage.setItem(ANNOUNCEMENTS_STORAGE_KEY, JSON.stringify(nextList));
      localStorage.setItem(ANNOUNCEMENTS_SEEDED_KEY, 'true');
      return;
    }

    try {
      await deleteDoc(doc(db, 'announcements', bannerId));
      await setDoc(
        doc(db, 'configs', 'announcements_meta'),
        { seeded: true, updatedAt: new Date().toISOString() },
        { merge: true }
      ).catch(() => {});
      setAnnouncements((prev) => prev.filter((a) => a.id !== bannerId));
    } catch (err) {
      console.error("Erro ao excluir aviso em popup:", err);
      handleFirestoreError(err, OperationType.DELETE, `announcements/${bannerId}`);
      throw err;
    }
  };

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('open'); // Changed default to 'open'
  const [activeTab, setActiveTab] = useState<'dashboard' | 'reading' | 'config' | 'stats' | 'notifications' | 'tutorial' | 'users'>('dashboard');
  const [dashboardViewMode, setDashboardViewMode] = useState<'table' | 'cards'>(() => {
    try {
      const saved = localStorage.getItem('lotes_dashboard_view_mode_v2');
      if (saved === 'table' || saved === 'cards') return saved;
      return 'cards';
    } catch {
      return 'cards';
    }
  });
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [userSidebarCollapsed, setUserSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('lotes_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [readingManualOverride, setReadingManualOverride] = useState<boolean | null>(null);

  useEffect(() => {
    if (activeTab !== 'reading') {
      setReadingManualOverride(null);
    }
  }, [activeTab]);

  const isDesktopSidebarCollapsed =
    activeTab === 'reading'
      ? (readingManualOverride ?? true)
      : userSidebarCollapsed;

  const handleToggleDesktopSidebar = () => {
    if (activeTab === 'reading') {
      setReadingManualOverride((prev) => !(prev ?? true));
      return;
    }
    setUserSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('lotes_sidebar_collapsed', String(next));
      } catch {
        // Ignore storage persistence errors
      }
      return next;
    });
  };

  useEffect(() => {
    try {
      localStorage.setItem('lotes_dashboard_view_mode_v2', dashboardViewMode);
    } catch {
      // Ignore storage persistence errors
    }
  }, [dashboardViewMode]);

  useEffect(() => {
    if (!isMobileSidebarOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMobileSidebarOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMobileSidebarOpen]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<Batch | null>(null);
  const [editingFocusStep, setEditingFocusStep] = useState<'lido' | 'informado' | null>(null);
  const [batchToDelete, setBatchToDelete] = useState<string | null>(null);
  const [configToDelete, setConfigToDelete] = useState<{type: string, id: string} | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [googleLoginError, setGoogleLoginError] = useState<any | null>(null);
  const [quotaFallbackNotice, setQuotaFallbackNotice] = useState(() => {
    return localStorage.getItem('lotes_quota_exceeded_fallback') === 'true';
  });

  // Dashboard Period States
  const currentYearNum = new Date().getFullYear();
  const defaultCurrentYearStart = useMemo(() => `${currentYearNum}-01-01`, [currentYearNum]);
  const defaultCurrentYearEnd = useMemo(() => `${currentYearNum}-12-31`, [currentYearNum]);

  const defaultDashStart = useMemo(() => format(new Date(currentYearNum, new Date().getMonth(), 1), 'yyyy-MM-dd'), [currentYearNum]);
  const defaultDashEnd = useMemo(() => format(new Date(currentYearNum, new Date().getMonth() + 1, 0), 'yyyy-MM-dd'), [currentYearNum]);

  // Default to current year filter (Ano Vigente) to optimize initial load and prevent lag
  const [dashStartDate, setDashStartDate] = useState<string>(defaultCurrentYearStart);
  const [dashEndDate, setDashEndDate] = useState<string>(defaultCurrentYearEnd);
  const [visibleBatchLimit, setVisibleBatchLimit] = useState<number>(30);

  // Reset pagination limit whenever filters change
  useEffect(() => {
    setVisibleBatchLimit(30);
  }, [searchTerm, statusFilter, dashStartDate, dashEndDate]);

  // Error Handler
  const handleFirestoreError = (error: unknown, operationType: OperationType, path: string | null) => {
    const errorMsg = error instanceof Error ? error.message : String(error);
    const errInfo: FirestoreErrorInfo = {
      error: errorMsg,
      authInfo: {
        userId: auth.currentUser?.uid,
        email: auth.currentUser?.email,
        emailVerified: auth.currentUser?.emailVerified,
      },
      operationType,
      path
    };
    console.error('Firestore Error: ', JSON.stringify(errInfo));

    if (isLocalMode) {
      console.warn("Firestore error in local mode (ignored):", errorMsg);
      return;
    }

    const isQuota = (errorMsg.toLowerCase().includes('quota') || 
                    errorMsg.toLowerCase().includes('exceeded') || 
                    errorMsg.toLowerCase().includes('cota') || 
                    errorMsg.toLowerCase().includes('limite') || 
                    errorMsg.toLowerCase().includes('reached')) && 
                    !errorMsg.toLowerCase().includes('permission');

    if (errorMsg.toLowerCase().includes('permission') || errorMsg.toLowerCase().includes('insufficient')) {
      const accountInfo = auth.currentUser?.email ? ` (conta: ${auth.currentUser.email}${path ? ` · recurso: ${path}` : ''})` : '';
      setError(`Acesso Negado / Permissão Insuficiente${accountInfo}: Certifique-se de que está logado com uma conta Google autorizada e acessando através de uma aba independente (fora do iFrame).`);
      return;
    }

    if (isQuota) {
      console.warn("Quota exceeded detected! Automatically switching to Local Mode to prevent disruption.");
      localStorage.setItem('lotes_isLocalMode', 'true');
      localStorage.setItem('lotes_quota_exceeded_fallback', 'true');
      
      // Save what we can
      if (batches && batches.length > 0) {
        try { localStorage.setItem('lotes_batches', JSON.stringify(batches)); } catch(e){}
      }
      if (pacs && pacs.length > 0) {
        try { localStorage.setItem('lotes_pacs', JSON.stringify(pacs)); } catch(e){}
      }
      if (collaborators && collaborators.length > 0) {
        try { localStorage.setItem('lotes_collaborators', JSON.stringify(collaborators)); } catch(e){}
      }
      if (statuses && statuses.length > 0) {
        try { localStorage.setItem('lotes_statuses', JSON.stringify(statuses)); } catch(e){}
      }
      if (nonConformitiesConfigs && nonConformitiesConfigs.length > 0) {
        try { localStorage.setItem('lotes_non_conformities_configs', JSON.stringify(nonConformitiesConfigs)); } catch(e){}
      }
      if (nonConformityRecords && nonConformityRecords.length > 0) {
        try { localStorage.setItem('lotes_non_conformities', JSON.stringify(nonConformityRecords)); } catch(e){}
      }
      if (notificationTypes && notificationTypes.length > 0) {
        try { localStorage.setItem('lotes_notification_types', JSON.stringify(notificationTypes)); } catch(e){}
      }
      if (framings && framings.length > 0) {
        try { localStorage.setItem('lotes_framings', JSON.stringify(framings)); } catch(e){}
      }
      if (generatedNotifications && generatedNotifications.length > 0) {
        try { localStorage.setItem('lotes_notifications', JSON.stringify(generatedNotifications)); } catch(e){}
      }

      window.location.reload();
      return;
    }

    setError(`Erro na operação ${operationType}: ${errInfo.error}`);
  };

  // Auth
  useEffect(() => {
    const isLocal = localStorage.getItem('lotes_isLocalMode') === 'true';
    if (isLocal) {
      setUser({
        uid: 'client-demo',
        email: 'demo@ipempr.org',
        displayName: 'Convidado Local',
        emailVerified: true
      } as any);
      setLoading(false);
      setIsLocalMode(true);
    } else {
      const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
        setError(null);
        setProfileSyncError(null);
        if (nextUser) {
          setUserProfileLoading(true);
        } else {
          setCurrentUserProfile(null);
          setUserProfileLoading(false);
        }
        setUser(nextUser);
        setLoading(false);
      });
      return () => unsubscribe();
    }
  }, []);

  const handleLogin = async () => {
    setGoogleLoginError(null);
    setError(null);
    setProfileSyncError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err: any) {
      console.error(err);
      setGoogleLoginError(err);
    }
  };

  const handleLocalLogin = () => {
    setIsLocalMode(true);
    localStorage.setItem('lotes_isLocalMode', 'true');
    setUser({
      uid: 'client-demo',
      email: 'demo@ipempr.org',
      displayName: 'Convidado Local',
      emailVerified: true
    } as any);
  };

  const enableLocalMode = () => {
    setIsLocalMode(true);
    localStorage.setItem('lotes_isLocalMode', 'true');
    setUser({
      uid: 'client-demo',
      email: user?.email || 'demo@ipempr.org',
      displayName: user?.displayName || 'Convidado Local',
      emailVerified: true
    } as any);
    setError(null);
    window.location.reload();
  };

  const handleLogout = () => {
    localStorage.removeItem('lotes_isLocalMode');
    setIsLocalMode(false);
    setCurrentUserProfile(null);
    setProfileSyncError(null);
    setError(null);
    setUserProfileLoading(false);
    signOut(auth);
    setUser(null);
  };

  // Authoritative helper to check for an Admin pre-approval doc matching this user's verified email
  const findMatchingPreApproval = useCallback(async (uid: string, normalizedEmail: string) => {
    if (!normalizedEmail) return null;
    const preDocId = `pre_${normalizedEmail.replace(/[^a-z0-9]/g, '_')}`;
    const preDocRef = doc(db, 'user_profiles', preDocId);
    try {
      const directSnap = await getDocFromServer(preDocRef);
      if (directSnap.exists()) {
        return { ref: directSnap.ref, id: directSnap.id, data: directSnap.data() as UserProfile };
      }
    } catch (e) {
      console.warn("Verificação direta de pré-aprovação:", e);
    }

    try {
      const qPre = query(collection(db, 'user_profiles'), where('email', '==', normalizedEmail));
      const preSnap = await getDocsFromServer(qPre);
      const preMatch = preSnap.docs.find((d) => d.id !== uid && (d.data() as UserProfile)?.status === 'APPROVED');
      if (preMatch) {
        return { ref: preMatch.ref, id: preMatch.id, data: preMatch.data() as UserProfile };
      }
    } catch (e) {
      console.warn("Verificação por consulta de pré-aprovação:", e);
    }
    return null;
  }, []);

  // Authoritative server check + auto-claim of pre-approvals (used on login and on PendingApprovalScreen refresh)
  const verifyUserProfileFromServer = useCallback(async (authUser: User): Promise<UserProfile | null> => {
    const profileRef = doc(db, 'user_profiles', authUser.uid);
    const normalizedEmail = (authUser.email || '').toLowerCase().trim();
    const isInitialAdmin = normalizedEmail === 'ipempr.site@gmail.com';

    let serverSnap;
    try {
      // Ensure the Firebase Auth ID token is ready on fresh sessions (e.g. right after clearing browser history/cookies)
      await authUser.getIdToken();
      serverSnap = await getDocFromServer(profileRef);
    } catch (serverErr: any) {
      const errCode = String(serverErr?.code || '').toLowerCase();
      const errMsg = String(serverErr?.message || '').toLowerCase();
      const isPermissionError =
        errCode.includes('permission-denied') ||
        errMsg.includes('permission') ||
        errMsg.includes('insufficient');

      if (isPermissionError) {
        // Force a fresh token once in case the Firestore channel attached before the new Google Auth token propagated
        try {
          await authUser.getIdToken(true);
          serverSnap = await getDocFromServer(profileRef);
        } catch (retryErr: any) {
          throw retryErr;
        }
      } else {
        // Genuine offline / transient network failure: fall back to cached doc ONLY for reading — NEVER overwrite with setDoc
        console.warn("Falha transitória ao consultar perfil no servidor, tentando cache local:", serverErr);
        try {
          const cachedSnap = await getDoc(profileRef);
          if (cachedSnap.exists()) {
            const cachedRaw = cachedSnap.data() as UserProfile;
            return { ...cachedRaw, uid: cachedRaw.uid || authUser.uid };
          }
        } catch {
          // Ignore cache error and surface retryable message below
        }
        throw serverErr;
      }
    }

    if (serverSnap.exists()) {
      const raw = serverSnap.data() as UserProfile;
      const existingProfile: UserProfile = { ...raw, uid: raw.uid || authUser.uid };

      // Self-heal: if user is PENDING but an Admin pre-approved their email under pre_<email>, automatically claim it
      if (existingProfile.status === 'PENDING' && normalizedEmail) {
        const preApproval = await findMatchingPreApproval(authUser.uid, normalizedEmail);
        if (preApproval && preApproval.data.status === 'APPROVED') {
          const upgradedRole = preApproval.data.role || existingProfile.role || 'OPERADOR';
          const upgradedApprovedBy = (preApproval.data.approvedBy || 'Pré-aprovado pelo Administrador').slice(0, 320);
          const updatedAt = Timestamp.now();
          try {
            await updateDoc(profileRef, {
              role: upgradedRole,
              status: preApproval.data.status,
              approvedBy: upgradedApprovedBy,
              updatedAt
            });
            if (preApproval.id !== authUser.uid) {
              deleteDoc(preApproval.ref).catch(() => {});
            }
            return {
              ...existingProfile,
              role: upgradedRole,
              status: preApproval.data.status,
              approvedBy: upgradedApprovedBy,
              updatedAt
            };
          } catch (upgradeErr) {
            console.warn("Não foi possível promover perfil pendente a partir da pré-aprovação:", upgradeErr);
          }
        }
      }

      return existingProfile;
    }

    // Confirmed on server: document truly does not exist yet — create initial profile once
    let initialRole: 'ADMIN' | 'OPERADOR' | 'VISUALIZADOR' = isInitialAdmin ? 'ADMIN' : 'OPERADOR';
    let initialStatus: 'PENDING' | 'APPROVED' | 'REJECTED' = isInitialAdmin ? 'APPROVED' : 'PENDING';
    let approvedBy: string | undefined = isInitialAdmin ? 'Sistema (Admin Padrão)' : undefined;
    let preDocRefToDelete: any = null;

    if (!isInitialAdmin && normalizedEmail) {
      const preApproval = await findMatchingPreApproval(authUser.uid, normalizedEmail);
      if (preApproval) {
        initialRole = preApproval.data.role || initialRole;
        initialStatus = preApproval.data.status || initialStatus;
        approvedBy = preApproval.data.approvedBy || 'Pré-aprovado pelo Administrador';
        if (preApproval.id !== authUser.uid) {
          preDocRefToDelete = preApproval.ref;
        }
      }
    }

    const initialProfile: UserProfile = {
      uid: authUser.uid,
      email: normalizedEmail,
      displayName: (authUser.displayName || authUser.email || 'Usuário').slice(0, 200),
      photoURL: (authUser.photoURL || '').slice(0, 1000),
      role: initialRole,
      status: initialStatus,
      ...(approvedBy ? { approvedBy: approvedBy.slice(0, 320) } : {}),
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now()
    };

    await setDoc(profileRef, initialProfile);
    if (preDocRefToDelete) {
      deleteDoc(preDocRefToDelete).catch(() => {});
    }
    return initialProfile;
  }, [findMatchingPreApproval]);

  // User Profile Firestore Sync (Server-authoritative bootstrap + safe real-time updates without cache-triggered writes)
  useEffect(() => {
    if (isLocalMode) {
      setCurrentUserProfile({
        uid: 'client-demo',
        email: user?.email || 'demo@ipempr.org',
        displayName: user?.displayName || 'Convidado Local',
        role: 'ADMIN',
        status: 'APPROVED'
      });
      setProfileSyncError(null);
      setUserProfileLoading(false);
      return;
    }

    if (!user) {
      setCurrentUserProfile(null);
      setProfileSyncError(null);
      setUserProfileLoading(false);
      return;
    }

    let cancelled = false;
    let unsub: (() => void) | null = null;
    setUserProfileLoading(true);
    setProfileSyncError(null);

    const bootstrapProfile = async () => {
      try {
        const verifiedProfile = await verifyUserProfileFromServer(user);
        if (cancelled) return;
        if (verifiedProfile) {
          setCurrentUserProfile(verifiedProfile);
        }
        setUserProfileLoading(false);

        // Subscribe to real-time server changes AFTER authoritative bootstrap (never write inside onSnapshot)
        const profileRef = doc(db, 'user_profiles', user.uid);
        unsub = onSnapshot(profileRef, (snap) => {
          if (cancelled) return;
          // Ignore stale/empty local cache emissions so an approved user is never falsely blocked or downgraded
          if (snap.metadata.fromCache && !snap.exists()) return;
          if (!snap.exists()) return;

          const nextRaw = snap.data() as UserProfile;
          const nextProfile: UserProfile = { ...nextRaw, uid: nextRaw.uid || user.uid };
          setCurrentUserProfile((prev) => {
            if (snap.metadata.fromCache && prev?.status === 'APPROVED' && nextProfile.status !== 'APPROVED') {
              return prev;
            }
            return nextProfile;
          });
        }, (err) => {
          console.warn("Aviso no listener em tempo real do perfil:", err);
        });
      } catch (err: any) {
        if (cancelled) return;
        console.error("Erro ao verificar/registrar perfil do usuário:", err);
        setProfileSyncError(err?.message || 'Não foi possível validar suas permissões no servidor.');
        setUserProfileLoading(false);
      }
    };

    bootstrapProfile();

    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }, [user?.uid, isLocalMode, profileRetryTick, verifyUserProfileFromServer]);

  const [pendingUsersBadgeCount, setPendingUsersBadgeCount] = useState(0);
  const [allUsersLoaded, setAllUsersLoaded] = useState(false);
  const allUsersLoadedRef = useRef(false);

  // Lightweight pending users count for Admin sidebar badge (avoids permanent onSnapshot on entire user_profiles)
  useEffect(() => {
    allUsersLoadedRef.current = false;
    setAllUsersLoaded(false);

    if (isLocalMode) {
      setAllUsers([
        {
          uid: 'client-demo',
          email: user?.email || 'demo@ipempr.org',
          displayName: user?.displayName || 'Convidado Local',
          role: 'ADMIN',
          status: 'APPROVED'
        }
      ]);
      setPendingUsersBadgeCount(0);
      setAllUsersLoaded(true);
      allUsersLoadedRef.current = true;
      return;
    }

    if (currentUserProfile?.role !== 'ADMIN' || currentUserProfile?.status !== 'APPROVED') {
      setAllUsers([]);
      setPendingUsersBadgeCount(0);
      return;
    }

    let cancelled = false;
    const fetchPendingCount = async () => {
      try {
        const qPending = query(
          collection(db, 'user_profiles'),
          where('status', '==', 'PENDING'),
          limit(50)
        );
        const snap = await getDocs(qPending);
        if (!cancelled) {
          setPendingUsersBadgeCount(snap.size);
        }
      } catch (err) {
        console.error("Erro ao verificar usuários pendentes:", err);
      }
    };
    fetchPendingCount();

    return () => {
      cancelled = true;
    };
  }, [currentUserProfile?.role, currentUserProfile?.status, user?.uid, isLocalMode]);

  const refreshAllUsersFromServer = useCallback(async () => {
    if (isLocalMode || currentUserProfile?.role !== 'ADMIN' || currentUserProfile?.status !== 'APPROVED') return;
    try {
      const q = query(collection(db, 'user_profiles'), limit(500));
      let snap;
      try {
        snap = await getDocsFromServer(q);
      } catch {
        snap = await getDocs(q);
      }
      const list: UserProfile[] = [];
      snap.forEach((d) => {
        const raw = d.data() as UserProfile;
        list.push({ ...raw, uid: d.id });
      });
      setAllUsers(list);
      setPendingUsersBadgeCount(list.filter(u => u.status === 'PENDING').length);
      allUsersLoadedRef.current = true;
      setAllUsersLoaded(true);
    } catch (err) {
      console.error("Erro ao carregar lista de usuários:", err);
    }
  }, [currentUserProfile?.role, currentUserProfile?.status, isLocalMode]);

  // Load fresh user_profiles list from server whenever Admin opens the Users tab
  useEffect(() => {
    if (isLocalMode || currentUserProfile?.role !== 'ADMIN' || currentUserProfile?.status !== 'APPROVED' || activeTab !== 'users') return;
    refreshAllUsersFromServer();
  }, [activeTab, currentUserProfile?.role, currentUserProfile?.status, isLocalMode, refreshAllUsersFromServer]);

  const handleUpdateUserStatus = async (
    targetUid: string,
    newStatus: 'APPROVED' | 'PENDING' | 'REJECTED',
    newRole: 'ADMIN' | 'OPERADOR' | 'VISUALIZADOR'
  ) => {
    const approvedBy = (currentUserProfile?.email || user?.email || 'Administrador').slice(0, 320);
    if (isLocalMode) {
      setAllUsers(prev => prev.map(u => u.uid === targetUid ? { ...u, status: newStatus, role: newRole } : u));
      return;
    }

    try {
      const updatedAt = Timestamp.now();
      const targetUser = allUsers.find(u => u.uid === targetUid);
      const normalizedEmail = (targetUser?.email || '').toLowerCase().trim();

      // Check for duplicate documents sharing the same email (e.g. a leftover pre_ doc + a real UID doc)
      if (normalizedEmail) {
        try {
          const qSameEmail = query(collection(db, 'user_profiles'), where('email', '==', normalizedEmail));
          const sameSnap = await getDocsFromServer(qSameEmail);
          const realDocs = sameSnap.docs.filter((d) => !d.id.startsWith('pre_'));
          const preDocs = sameSnap.docs.filter((d) => d.id.startsWith('pre_'));

          if (realDocs.length > 0) {
            await Promise.all(
              realDocs.map((d) =>
                setDoc(d.ref, {
                  uid: d.id,
                  status: newStatus,
                  role: newRole,
                  approvedBy,
                  updatedAt
                }, { merge: true })
              )
            );
            // Clean up any stale pre_ doc once real UID doc(s) exist
            await Promise.all(preDocs.map((d) => deleteDoc(d.ref).catch(() => {})));
            await refreshAllUsersFromServer();
            return;
          }
        } catch (dupErr) {
          console.warn("Aviso ao verificar duplicidades de perfil por e-mail:", dupErr);
        }
      }

      await setDoc(doc(db, 'user_profiles', targetUid), {
        uid: targetUid,
        status: newStatus,
        role: newRole,
        approvedBy,
        updatedAt
      }, { merge: true });
      setAllUsers(prev => prev.map(u => u.uid === targetUid ? { ...u, status: newStatus, role: newRole, approvedBy, updatedAt } : u));
    } catch (err) {
      console.error("Erro ao atualizar perfil do usuário:", err);
      handleFirestoreError(err, OperationType.UPDATE, `user_profiles/${targetUid}`);
    }
  };

  const handleAddPreApprovedUser = async (
    email: string,
    displayName: string,
    role: 'ADMIN' | 'OPERADOR' | 'VISUALIZADOR'
  ) => {
    const normalizedEmail = email.toLowerCase().trim();
    const preDocId = `pre_${normalizedEmail.replace(/[^a-z0-9]/g, '_')}`;
    const approvedBy = (currentUserProfile?.email || user?.email || 'Administrador').slice(0, 320);
    const nowTs = Timestamp.now();

    const newProfile: UserProfile = {
      uid: preDocId,
      email: normalizedEmail,
      displayName: (displayName.trim() || normalizedEmail.split('@')[0]).slice(0, 200),
      role: role,
      status: 'APPROVED',
      approvedBy,
      createdAt: nowTs,
      updatedAt: nowTs
    };

    if (isLocalMode) {
      setAllUsers(prev => [...prev.filter(u => u.email.toLowerCase().trim() !== normalizedEmail), newProfile]);
      return;
    }

    try {
      // If a real UID profile already exists for this email, approve THAT doc directly instead of creating a duplicate pre_ doc
      const qExisting = query(collection(db, 'user_profiles'), where('email', '==', normalizedEmail));
      const existingSnap = await getDocsFromServer(qExisting);
      const realUserDoc = existingSnap.docs.find((d) => !d.id.startsWith('pre_'));

      if (realUserDoc) {
        const existingData = realUserDoc.data() as UserProfile;
        const resolvedName = (displayName.trim() || existingData.displayName || normalizedEmail.split('@')[0]).slice(0, 200);
        await setDoc(realUserDoc.ref, {
          uid: realUserDoc.id,
          email: normalizedEmail,
          displayName: resolvedName,
          role,
          status: 'APPROVED',
          approvedBy,
          updatedAt: nowTs
        }, { merge: true });

        // Clean up any leftover duplicate pre_ doc for the same email
        const stalePreDocs = existingSnap.docs.filter((d) => d.id.startsWith('pre_'));
        stalePreDocs.forEach((d) => deleteDoc(d.ref).catch(() => {}));

        const updatedProfile: UserProfile = {
          ...existingData,
          uid: realUserDoc.id,
          email: normalizedEmail,
          displayName: resolvedName,
          role,
          status: 'APPROVED',
          approvedBy,
          updatedAt: nowTs
        };
        setAllUsers(prev => [...prev.filter(u => u.email.toLowerCase().trim() !== normalizedEmail), updatedProfile]);
        return;
      }

      await setDoc(doc(db, 'user_profiles', preDocId), newProfile);
      setAllUsers(prev => [...prev.filter(u => u.email.toLowerCase().trim() !== normalizedEmail), newProfile]);
    } catch (err) {
      console.error("Erro ao pré-aprovar e-mail:", err);
      handleFirestoreError(err, OperationType.WRITE, `user_profiles/${preDocId}`);
    }
  };

  const handleDeleteUserProfile = async (targetUid: string) => {
    if (isLocalMode) {
      setAllUsers(prev => prev.filter(u => u.uid !== targetUid));
      return;
    }

    try {
      await deleteDoc(doc(db, 'user_profiles', targetUid));
      setAllUsers(prev => prev.filter(u => u.uid !== targetUid));
    } catch (err) {
      console.error("Erro ao excluir perfil de usuário:", err);
      handleFirestoreError(err, OperationType.DELETE, `user_profiles/${targetUid}`);
    }
  };

  const isInitialSuperAdmin = user?.email?.toLowerCase() === 'ipempr.site@gmail.com';
  const isUserApproved = isLocalMode || isInitialSuperAdmin || (currentUserProfile?.uid === user?.uid && currentUserProfile?.status === 'APPROVED');
  const isUserAdmin = isLocalMode || isInitialSuperAdmin || (isUserApproved && currentUserProfile?.role === 'ADMIN');
  const isUserOperator = isUserApproved && currentUserProfile?.role === 'OPERADOR';
  const isUserViewer = isUserApproved && currentUserProfile?.role === 'VISUALIZADOR';

  const canEditData = isUserAdmin || isUserOperator;
  const canDeleteBatch = isUserAdmin;
  const canManageConfigs = isUserAdmin;

  const pendingUsersCount = useMemo(() => {
    if (allUsersLoaded || isLocalMode) {
      return allUsers.filter(u => u.status === 'PENDING').length;
    }
    return pendingUsersBadgeCount;
  }, [allUsers, allUsersLoaded, isLocalMode, pendingUsersBadgeCount]);

  // Lazy-load trackers for non-conformity records & generated notifications
  const ncRecordsLoadedRef = useRef(false);
  const [ncRecordsLoaded, setNcRecordsLoaded] = useState(false);
  const notificationsLoadedRef = useRef(false);
  const connectionTestedRef = useRef(false);
  const [dataRefreshTick, setDataRefreshTick] = useState(0);

  const isAuthorizedCloudSession =
    !isLocalMode &&
    !!user?.uid &&
    !userProfileLoading &&
    (isInitialSuperAdmin || (currentUserProfile?.uid === user.uid && currentUserProfile?.status === 'APPROVED'));

  const handleAfterBackupRestore = useCallback(() => {
    ncRecordsLoadedRef.current = false;
    setNcRecordsLoaded(false);
    notificationsLoadedRef.current = false;
    allUsersLoadedRef.current = false;
    setAllUsersLoaded(false);
    setDataRefreshTick((prev) => prev + 1);
  }, []);

  // Data Fetching (only runs for Local Mode or verified APPROVED users to align with server-side RBAC rules)
  useEffect(() => {
    if (!user?.uid) return;
    if (!isLocalMode && !isAuthorizedCloudSession) {
      return;
    }

    if (isLocalMode) {
      // Offline Local Mode
      const savedBatches = localStorage.getItem('lotes_batches');
      const savedPacs = localStorage.getItem('lotes_pacs');
      const savedCollabs = localStorage.getItem('lotes_collaborators');
      const savedStatuses = localStorage.getItem('lotes_statuses');

      let initialBatches: Batch[] = [];
      let initialPacs: ConfigItem[] = [];
      let initialCollabs: ConfigItem[] = [];
      let initialStatuses: ConfigItem[] = [];

      if (savedPacs) {
        initialPacs = JSON.parse(savedPacs);
      } else {
        initialPacs = [
          { id: 'p1', name: 'PAC 01 - Araucária' },
          { id: 'p2', name: 'PAC 02 - Cascavel' },
          { id: 'p3', name: 'PAC 03 - Curitiba' },
          { id: 'p4', name: 'PAC 04 - Foz do Iguaçu' },
          { id: 'p5', name: 'PAC 05 - Londrina' },
          { id: 'p6', name: 'PAC 06 - Maringá' },
          { id: 'p7', name: 'PAC 07 - Ponta Grossa' }
        ];
        localStorage.setItem('lotes_pacs', JSON.stringify(initialPacs));
      }

      if (savedCollabs) {
        initialCollabs = JSON.parse(savedCollabs);
      } else {
        initialCollabs = [
          { id: 'c1', name: 'Ana Souza' },
          { id: 'c2', name: 'Carlos Lima' },
          { id: 'c3', name: 'Gabriel Ramos' },
          { id: 'c4', name: 'Mariana Santos' },
          { id: 'c5', name: 'Paulo Henrique' },
          { id: 'c6', name: 'Renata Costa' }
        ];
        localStorage.setItem('lotes_collaborators', JSON.stringify(initialCollabs));
      }

      if (savedStatuses) {
        initialStatuses = JSON.parse(savedStatuses);
      } else {
        initialStatuses = [
          { id: 's1', name: 'ABERTO' },
          { id: 's2', name: 'ALERTA' },
          { id: 's3', name: 'ATRASO' },
          { id: 's4', name: 'EM ANDAMENTO' },
          { id: 's5', name: 'FINALIZADO' }
        ];
        localStorage.setItem('lotes_statuses', JSON.stringify(initialStatuses));
      }

      if (savedBatches) {
        const raw = JSON.parse(savedBatches);
        initialBatches = raw.map((b: any) => ({
          ...b,
          periodoInicial: parseLocalTimestamp(b.periodoInicial),
          periodoFinal: parseLocalTimestamp(b.periodoFinal),
          recebidoEm: parseLocalTimestamp(b.recebidoEm),
          lidoEm: parseLocalTimestamp(b.lidoEm),
          conferidoEm: parseLocalTimestamp(b.conferidoEm)
        }));
      } else {
        initialBatches = [
          {
            id: 'b1',
            pac: 'PAC 02 - Cascavel',
            numEnsaios: 15,
            status: 'FINALIZADO',
            recebidoPor: 'Ana Souza',
            recebidoEm: LocalTimestamp.fromMillis(Date.now() - 1000 * 60 * 60 * 24 * 15),
            lidoPor: 'Ana Souza',
            lidoEm: LocalTimestamp.fromMillis(Date.now() - 1000 * 60 * 60 * 24 * 12),
            conferidoPor: 'Carlos Lima',
            conferidoEm: LocalTimestamp.fromMillis(Date.now() - 1000 * 60 * 60 * 24 * 10),
            periodoInicial: LocalTimestamp.fromMillis(Date.now() - 1000 * 60 * 60 * 24 * 25),
            periodoFinal: LocalTimestamp.fromMillis(Date.now() - 1000 * 60 * 60 * 24 * 15)
          },
          {
            id: 'b2',
            pac: 'PAC 01 - Araucária',
            numEnsaios: 8,
            status: 'EM ANDAMENTO',
            recebidoPor: 'Carlos Lima',
            recebidoEm: LocalTimestamp.fromMillis(Date.now() - 1000 * 60 * 60 * 24 * 5),
            periodoInicial: LocalTimestamp.fromMillis(Date.now() - 1000 * 60 * 60 * 24 * 10),
            periodoFinal: LocalTimestamp.fromMillis(Date.now() - 1000 * 60 * 60 * 24 * 5)
          },
          {
            id: 'b3',
            pac: 'PAC 03 - Curitiba',
            numEnsaios: 12,
            status: 'ABERTO',
            recebidoPor: 'Gabriel Ramos',
            recebidoEm: LocalTimestamp.fromMillis(Date.now() - 1000 * 60 * 60 * 2),
            periodoInicial: LocalTimestamp.fromMillis(Date.now() - 1000 * 60 * 60 * 24 * 2),
            periodoFinal: LocalTimestamp.fromMillis(Date.now() - 1000 * 60 * 60 * 2)
          }
        ];
        localStorage.setItem('lotes_batches', JSON.stringify(initialBatches));
      }

      const savedNonConforConfigs = localStorage.getItem('lotes_non_conformities_configs');
      const savedNonConforRecords = localStorage.getItem('lotes_lote_nao_conformidades');

      let initialNonConforConfigs: ConfigItem[] = [];
      let initialNonConforRecords: any[] = [];

      if (savedNonConforConfigs) {
        initialNonConforConfigs = JSON.parse(savedNonConforConfigs);
      } else {
        initialNonConforConfigs = [
          { id: 'nc1', name: 'Placa não cadastrada' },
          { id: 'nc2', name: 'Documento ilegível' },
          { id: 'nc3', name: 'Divergência de veículo' },
          { id: 'nc4', name: 'Ensaio danificado' },
          { id: 'nc5', name: 'Lacre rompido' }
        ];
        localStorage.setItem('lotes_non_conformities_configs', JSON.stringify(initialNonConforConfigs));
      }

      if (savedNonConforRecords) {
        initialNonConforRecords = JSON.parse(savedNonConforRecords);
      } else {
        initialNonConforRecords = [];
        localStorage.setItem('lotes_lote_nao_conformidades', JSON.stringify(initialNonConforRecords));
      }

      // Load local framings (enquadramentos)
      const savedFramings = localStorage.getItem('lotes_framings');
      let initialFramings: any[] = [];
      if (savedFramings) {
        initialFramings = JSON.parse(savedFramings);
      } else {
        initialFramings = [
          { id: 'f1', number: 'Art. 12', description: 'Peso líquido abaixo do limite legal tolerado' },
          { id: 'f2', number: 'Art. 18 Sec. I', description: 'Falta de lacre de segurança' },
          { id: 'f3', number: 'Art. 22', description: 'Divergência grosseira no diâmetro nominal' }
        ];
        localStorage.setItem('lotes_framings', JSON.stringify(initialFramings));
      }

      // Load local notification types
      const savedNotificationTypes = localStorage.getItem('lotes_notification_types');
      let initialNotificationTypes: ConfigItem[] = [];
      const defaultAlertaType = { 
        id: 'nt0', 
        name: 'ALERTA 1 - ORIENTAÇÃO',
        rule: {
          active: true,
          validadeMeses: 12,
          criterioA_ativo: true,
          criterioA_ncId: '',
          criterioA_limite: 0,
          criterioB_ativo: false,
          criterioB_ncId: '',
          criterioB_limite: 0,
          operadorLogico: 'OU' as const,
          limiteNotificacoes: 1,
          proximoNivel_typeId: 'nt1',
          regraAtraso_ativa: true,
          regraAtraso_ncId: '',
          regraAtraso_limiteRepeticoes: 4
        }
      };

      if (savedNotificationTypes) {
        initialNotificationTypes = JSON.parse(savedNotificationTypes);
        // Ensure "ALERTA 1 - ORIENTAÇÃO" type exists as first option
        const existingAlerta = initialNotificationTypes.find(t => t.id === 'nt0' || t.name === 'ALERTA 1 - ORIENTAÇÃO');
        if (!existingAlerta) {
          initialNotificationTypes.unshift(defaultAlertaType);
          localStorage.setItem('lotes_notification_types', JSON.stringify(initialNotificationTypes));
        } else if (existingAlerta.rule && (existingAlerta.rule.regraAtraso_limiteRepeticoes ?? 0) < 4) {
          existingAlerta.rule.regraAtraso_limiteRepeticoes = 4;
          localStorage.setItem('lotes_notification_types', JSON.stringify(initialNotificationTypes));
        }
      } else {
        initialNotificationTypes = [
          defaultAlertaType,
          { 
            id: 'nt1', 
            name: 'Notificação de Irregularidade',
            rule: {
              active: true,
              validadeMeses: 12,
              criterioA_ativo: true,
              criterioA_ncId: '',
              criterioA_limite: 5,
              criterioB_ativo: true,
              criterioB_ncId: '',
              criterioB_limite: 10,
              operadorLogico: 'OU',
              limiteNotificacoes: 2,
              proximoNivel_typeId: 'nt2',
              regraAtraso_ativa: false,
              regraAtraso_ncId: '',
              regraAtraso_limiteRepeticoes: 2
            }
          },
          { 
            id: 'nt2', 
            name: 'Termo de Ocorrência',
            rule: {
              active: true,
              validadeMeses: 6,
              criterioA_ativo: true,
              criterioA_ncId: '',
              criterioA_limite: 10,
              criterioB_ativo: true,
              criterioB_ncId: '',
              criterioB_limite: 15,
              operadorLogico: 'E',
              limiteNotificacoes: 1,
              proximoNivel_typeId: 'nt3',
              regraAtraso_ativa: false,
              regraAtraso_ncId: '',
              regraAtraso_limiteRepeticoes: 2
            }
          },
          { 
            id: 'nt3', 
            name: 'Auto de Infração',
            rule: {
              active: true,
              validadeMeses: 6,
              criterioA_ativo: true,
              criterioA_ncId: '',
              criterioA_limite: 15,
              criterioB_ativo: false,
              criterioB_ncId: '',
              criterioB_limite: 20,
              operadorLogico: 'OU',
              limiteNotificacoes: 3,
              proximoNivel_typeId: '',
              regraAtraso_ativa: false,
              regraAtraso_ncId: '',
              regraAtraso_limiteRepeticoes: 2
            }
          }
        ];
        localStorage.setItem('lotes_notification_types', JSON.stringify(initialNotificationTypes));
      }

      // Load local generated notifications
      const savedGeneratedNotifications = localStorage.getItem('lotes_notifications');
      let initialGeneratedNotifications: any[] = [];
      if (savedGeneratedNotifications) {
        initialGeneratedNotifications = JSON.parse(savedGeneratedNotifications);
      } else {
        initialGeneratedNotifications = [];
        localStorage.setItem('lotes_notifications', JSON.stringify(initialGeneratedNotifications));
      }

      setPacs(initialPacs.sort((a, b) => a.name.localeCompare(b.name)));
      setCollaborators(initialCollabs.sort((a, b) => a.name.localeCompare(b.name)));
      setStatuses(initialStatuses.sort((a, b) => a.name.localeCompare(b.name)));
      setNonConformitiesConfigs(initialNonConforConfigs.sort((a, b) => a.name.localeCompare(b.name)));
      setFramings(initialFramings.sort((a, b) => a.number ? a.number.localeCompare(b.number) : 0));
      setNonConformityRecords(initialNonConforRecords);
      setNotificationTypes(initialNotificationTypes.sort((a, b) => a.name.localeCompare(b.name)));
      setGeneratedNotifications(initialGeneratedNotifications);
      setBatches(initialBatches);
      try {
        const savedWeights = localStorage.getItem(PRODUCTIVITY_WEIGHTS_STORAGE_KEY);
        setProductivityWeights(savedWeights ? sanitizeProductivityWeights(JSON.parse(savedWeights)) : { ...DEFAULT_PRODUCTIVITY_WEIGHTS });
      } catch {
        setProductivityWeights({ ...DEFAULT_PRODUCTIVITY_WEIGHTS });
      }
      try {
        const savedAnnouncements = localStorage.getItem(ANNOUNCEMENTS_STORAGE_KEY);
        const alreadySeededLocal = localStorage.getItem(ANNOUNCEMENTS_SEEDED_KEY) === 'true';
        if (savedAnnouncements) {
          const parsed = JSON.parse(savedAnnouncements);
          setAnnouncements(Array.isArray(parsed) ? sortAnnouncements(parsed) : []);
        } else if (!alreadySeededLocal) {
          const initialBanner = createDefaultRobertoBanner();
          setAnnouncements([initialBanner]);
          localStorage.setItem(ANNOUNCEMENTS_STORAGE_KEY, JSON.stringify([initialBanner]));
          localStorage.setItem(ANNOUNCEMENTS_SEEDED_KEY, 'true');
        } else {
          setAnnouncements([]);
        }
      } catch {
        setAnnouncements([createDefaultRobertoBanner()]);
      }
      setAnnouncementsLoaded(true);
      return;
    }

    // Run startup connectivity check at most once per session (avoids forced server reads on refreshes)
    if (!connectionTestedRef.current) {
      connectionTestedRef.current = true;
      const testConnection = async () => {
        try {
          await getDocFromServer(doc(db, 'test', 'connection'));
        } catch (error) {
          if (error instanceof Error && error.message.includes('the client is offline')) {
            setError("Erro de conexão com o Firebase. Verifique as regras de segurança.");
          }
        }
      };
      testConnection();
    }

    // Reset lazy-load trackers on session/mode change
    ncRecordsLoadedRef.current = false;
    setNcRecordsLoaded(false);
    notificationsLoadedRef.current = false;

    // Keep live real-time listener ONLY for batches (operational queue)
    const unsubBatches = onSnapshot(
      query(collection(db, 'batches'), orderBy('recebidoEm', 'desc'), limit(3000)),
      (snapshot) => setBatches(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Batch))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'batches')
    );

    // One-time reads for static/reference collections & config docs (eliminates permanent onSnapshot listeners)
    let cancelled = false;
    const loadStaticConfigs = async () => {
      const results = await Promise.allSettled([
        getDocs(query(collection(db, 'pacs'), orderBy('name'), limit(500))),
        getDocs(query(collection(db, 'collaborators'), orderBy('name'), limit(500))),
        getDocs(query(collection(db, 'statuses'), orderBy('name'), limit(200))),
        getDocs(query(collection(db, 'non_conformities_configs'), orderBy('name'), limit(500))),
        getDocs(query(collection(db, 'notification_types'), orderBy('name'), limit(200))),
        getDocs(query(collection(db, 'framings'), limit(500))),
        getDoc(doc(db, 'configs', 'branding')),
        getDoc(doc(db, 'configs', 'deadlines')),
        getDoc(doc(db, 'configs', 'notification_rules')),
        getDoc(doc(db, 'configs', 'productivity_weights')),
        getDocs(query(collection(db, 'announcements'), limit(50))),
        getDoc(doc(db, 'configs', 'announcements_meta'))
      ]);

      if (cancelled) return;

      const [
        pacsRes,
        collabsRes,
        statusesRes,
        ncConfigsRes,
        notifTypesRes,
        framingsRes,
        brandingRes,
        deadlinesRes,
        notificationRulesRes,
        productivityWeightsRes,
        announcementsRes,
        announcementsMetaRes
      ] = results;

      if (pacsRes.status === 'fulfilled') {
        setPacs(pacsRes.value.docs.map(d => ({ id: d.id, ...d.data() } as ConfigItem)));
      } else {
        handleFirestoreError(pacsRes.reason, OperationType.LIST, 'pacs');
      }

      if (collabsRes.status === 'fulfilled') {
        setCollaborators(collabsRes.value.docs.map(d => ({ id: d.id, ...d.data() } as ConfigItem)));
      } else {
        handleFirestoreError(collabsRes.reason, OperationType.LIST, 'collaborators');
      }

      if (statusesRes.status === 'fulfilled') {
        setStatuses(statusesRes.value.docs.map(d => ({ id: d.id, ...d.data() } as ConfigItem)));
      } else {
        handleFirestoreError(statusesRes.reason, OperationType.LIST, 'statuses');
      }

      if (ncConfigsRes.status === 'fulfilled') {
        setNonConformitiesConfigs(ncConfigsRes.value.docs.map(d => ({ id: d.id, ...d.data() } as ConfigItem)));
      } else {
        handleFirestoreError(ncConfigsRes.reason, OperationType.LIST, 'non_conformities_configs');
      }

      if (notifTypesRes.status === 'fulfilled') {
        setNotificationTypes(notifTypesRes.value.docs.map(d => ({ id: d.id, ...d.data() } as ConfigItem)));
      } else {
        handleFirestoreError(notifTypesRes.reason, OperationType.LIST, 'notification_types');
      }

      if (framingsRes.status === 'fulfilled') {
        setFramings(
          framingsRes.value.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .sort((a: any, b: any) => (a.number || '').localeCompare(b.number || ''))
        );
      } else {
        handleFirestoreError(framingsRes.reason, OperationType.LIST, 'framings');
      }

      if (brandingRes.status === 'fulfilled' && brandingRes.value.exists()) {
        const data = brandingRes.value.data();
        if (data) {
          if (data.logoUrl !== undefined) {
            setLogoUrl(data.logoUrl);
            if (data.logoUrl) {
              localStorage.setItem('lotes_logoUrl', data.logoUrl);
            } else {
              localStorage.removeItem('lotes_logoUrl');
            }
          }
          if (data.signatures !== undefined) {
            setSignatures(data.signatures);
            localStorage.setItem('lotes_signatures', JSON.stringify(data.signatures));
          }
        }
      } else if (brandingRes.status === 'rejected') {
        console.log('Firestore branding load warn:', brandingRes.reason);
      }

      if (deadlinesRes.status === 'fulfilled' && deadlinesRes.value.exists()) {
        const data = deadlinesRes.value.data();
        if (data && Array.isArray(data.items)) {
          setDeadlineExtensions(data.items);
          setGlobalDeadlineExtensions(data.items);
          localStorage.setItem('lotes_deadline_extensions', JSON.stringify(data.items));
        }
      } else if (deadlinesRes.status === 'rejected') {
        console.log('Firestore deadlines load warn:', deadlinesRes.reason);
      }

      if (notificationRulesRes.status === 'fulfilled' && notificationRulesRes.value.exists()) {
        const data = notificationRulesRes.value.data();
        if (data) {
          const sanitized = sanitizeNotificationRules(data);
          setNotificationRules(sanitized);
          setGlobalNotificationRules(sanitized);
          localStorage.setItem(NOTIFICATION_RULES_STORAGE_KEY, JSON.stringify(sanitized));
        }
      } else if (notificationRulesRes.status === 'rejected') {
        console.log('Firestore notification_rules load warn:', notificationRulesRes.reason);
      }

      if (productivityWeightsRes.status === 'fulfilled' && productivityWeightsRes.value.exists()) {
        const data = productivityWeightsRes.value.data();
        if (data) {
          const sanitized = sanitizeProductivityWeights(data);
          setProductivityWeights(sanitized);
          localStorage.setItem(PRODUCTIVITY_WEIGHTS_STORAGE_KEY, JSON.stringify(sanitized));
        }
      } else if (productivityWeightsRes.status === 'rejected') {
        console.log('Firestore productivity_weights load warn:', productivityWeightsRes.reason);
      }

      if (announcementsRes.status === 'fulfilled') {
        const cloudBanners: AnnouncementBanner[] = announcementsRes.value.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AnnouncementBanner, 'id'>)
        }));
        if (cloudBanners.length > 0) {
          announcementsPendingCloudSeedRef.current = false;
          setAnnouncements(sortAnnouncements(cloudBanners));
        } else {
          const alreadySeeded =
            announcementsMetaRes.status === 'fulfilled' &&
            announcementsMetaRes.value.exists() &&
            Boolean(announcementsMetaRes.value.data()?.seeded);
          if (!alreadySeeded) {
            announcementsPendingCloudSeedRef.current = true;
            setAnnouncements([createDefaultRobertoBanner()]);
          } else {
            announcementsPendingCloudSeedRef.current = false;
            setAnnouncements([]);
          }
        }
        setAnnouncementsLoaded(true);
      } else if (announcementsRes.status === 'rejected') {
        console.log('Firestore announcements load warn:', announcementsRes.reason);
      }
    };
    loadStaticConfigs();

    return () => {
      cancelled = true;
      unsubBatches();
    };
  }, [user?.uid, isLocalMode, isAuthorizedCloudSession, dataRefreshTick]);

  // Persist initial Roberto announcement once to Firestore when an Admin loads before initial seed
  useEffect(() => {
    if (!isAuthorizedCloudSession || !isUserAdmin || !announcementsLoaded) return;
    if (!announcementsPendingCloudSeedRef.current) return;
    announcementsPendingCloudSeedRef.current = false;

    const seedInitialRobertoBanner = async () => {
      try {
        const existingBanner = announcements.find((a) => a.id === ROBERTO_BANNER_ID) || createDefaultRobertoBanner();
        const { id, ...payload } = existingBanner;
        await setDoc(doc(db, 'announcements', id), payload, { merge: true });
        await setDoc(
          doc(db, 'configs', 'announcements_meta'),
          { seeded: true, seededAt: new Date().toISOString(), seededBy: user?.email || 'Administrador' },
          { merge: true }
        );
      } catch (err) {
        console.log('Firestore announcements initial seed warn:', err);
      }
    };
    seedInitialRobertoBanner();
  }, [isAuthorizedCloudSession, isUserAdmin, announcementsLoaded, announcements, user?.email]);

  // Load admin-only security config separately so role changes never tear down the main batches listener
  useEffect(() => {
    if (!isAuthorizedCloudSession || !isUserAdmin) return;
    let cancelled = false;
    getDoc(doc(db, 'configs', 'security'))
      .then((snap) => {
        if (!cancelled && snap.exists()) {
          const data = snap.data();
          if (data && data.password) {
            setConfigPassword(data.password);
            localStorage.setItem('lotes_config_password', data.password);
          }
        }
      })
      .catch((err) => {
        console.log('Firestore security load warn:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthorizedCloudSession, isUserAdmin, dataRefreshTick]);

  // Lazy-load non-conformity records & generated notifications only when entering tabs that actually need the full dataset
  const ensureNonConformityRecordsLoaded = useCallback(async () => {
    if (isLocalMode || !isAuthorizedCloudSession || ncRecordsLoadedRef.current) return;
    ncRecordsLoadedRef.current = true;
    try {
      const snap = await getDocs(query(collection(db, 'lote_nao_conformidades'), limit(3000)));
      setNonConformityRecords(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setNcRecordsLoaded(true);
    } catch (err) {
      ncRecordsLoadedRef.current = false;
      handleFirestoreError(err, OperationType.LIST, 'lote_nao_conformidades');
    }
  }, [isLocalMode, isAuthorizedCloudSession]);

  const ensureNotificationsLoaded = useCallback(async () => {
    if (isLocalMode || !isAuthorizedCloudSession || notificationsLoadedRef.current) return;
    notificationsLoadedRef.current = true;
    try {
      const snap = await getDocs(query(collection(db, 'notifications'), limit(2000)));
      setGeneratedNotifications(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    } catch (err) {
      notificationsLoadedRef.current = false;
      handleFirestoreError(err, OperationType.LIST, 'notifications');
    }
  }, [isLocalMode, isAuthorizedCloudSession]);

  useEffect(() => {
    if (isLocalMode || !isAuthorizedCloudSession) return;
    if (activeTab === 'notifications' || activeTab === 'stats') {
      ensureNonConformityRecordsLoaded();
      ensureNotificationsLoaded();
    }
  }, [activeTab, isLocalMode, isAuthorizedCloudSession, ensureNonConformityRecordsLoaded, ensureNotificationsLoaded]);

  // Run-once session + persisted guards for legacy data auto-correction (only Super Admin runs cloud migration to prevent multi-admin write collisions)
  const luizFixRanRef = useRef(localStorage.getItem('lotes_legacy_luiz_fix_v1') === 'done');
  const calixtoBatchFixRanRef = useRef(localStorage.getItem('lotes_legacy_calixto_batch_fix_v1') === 'done');
  const calixtoPacFixRanRef = useRef(localStorage.getItem('lotes_legacy_calixto_pac_fix_v1') === 'done');

  // Autocorrect batches where recebidoPor is blank or "LUIZ", replacing with "LUIZ CARLOS"
  useEffect(() => {
    if (!user || batches.length === 0) return;
    if (!isLocalMode && (!isInitialSuperAdmin || luizFixRanRef.current)) return;

    const batchesNeedFix = batches.filter(b => {
      const rec = b.recebidoPor ? b.recebidoPor.trim().toUpperCase() : '';
      return rec === '' || rec === 'LUIZ';
    });

    if (batchesNeedFix.length === 0) {
      if (!isLocalMode) {
        luizFixRanRef.current = true;
        try { localStorage.setItem('lotes_legacy_luiz_fix_v1', 'done'); } catch {}
      }
      return;
    }

    const runFix = async () => {
      if (isLocalMode) {
        const updated = batches.map(b => {
          const rec = b.recebidoPor ? b.recebidoPor.trim().toUpperCase() : '';
          if (rec === '' || rec === 'LUIZ') {
            return { ...b, recebidoPor: 'LUIZ CARLOS' };
          }
          return b;
        });
        setBatches(updated);
        localStorage.setItem('lotes_batches', JSON.stringify(updated));
      } else {
        luizFixRanRef.current = true;
        try {
          for (let i = 0; i < batchesNeedFix.length; i += 400) {
            const chunk = batchesNeedFix.slice(i, i + 400);
            const batchUpdate = writeBatch(db);
            chunk.forEach(b => {
              const docRef = doc(db, 'batches', b.id);
              batchUpdate.update(docRef, { recebidoPor: 'LUIZ CARLOS' });
            });
            await batchUpdate.commit();
          }
          try { localStorage.setItem('lotes_legacy_luiz_fix_v1', 'done'); } catch {}
        } catch (err) {
          console.error("Erro ao corrigir recebidoPor no Firestore:", err);
        }
      }
    };

    runFix();
  }, [user?.uid, batches, isLocalMode, isInitialSuperAdmin]);

  // Autocorrect batches and PAC configs where pac is "CALIXTO", replacing with "JOSÉ CALIXTO"
  useEffect(() => {
    if (!user) return;

    // 1. Check batches
    if (batches.length > 0 && (isLocalMode || (isInitialSuperAdmin && !calixtoBatchFixRanRef.current))) {
      const batchesNeedCalixtoFix = batches.filter(b => {
        const p = b.pac ? b.pac.trim().toUpperCase() : '';
        return p === 'CALIXTO' || p === 'PAC CALIXTO' || (p.includes('CALIXTO') && !p.includes('JOSÉ') && !p.includes('JOSE'));
      });

      if (batchesNeedCalixtoFix.length === 0) {
        if (!isLocalMode) {
          calixtoBatchFixRanRef.current = true;
          try { localStorage.setItem('lotes_legacy_calixto_batch_fix_v1', 'done'); } catch {}
        }
      } else {
        const runCalixtoBatchFix = async () => {
          if (isLocalMode) {
            const updated = batches.map(b => {
              const p = b.pac ? b.pac.trim().toUpperCase() : '';
              if (p === 'CALIXTO' || p === 'PAC CALIXTO' || (p.includes('CALIXTO') && !p.includes('JOSÉ') && !p.includes('JOSE'))) {
                return { ...b, pac: 'JOSÉ CALIXTO' };
              }
              return b;
            });
            setBatches(updated);
            localStorage.setItem('lotes_batches', JSON.stringify(updated));
          } else {
            calixtoBatchFixRanRef.current = true;
            try {
              for (let i = 0; i < batchesNeedCalixtoFix.length; i += 400) {
                const chunk = batchesNeedCalixtoFix.slice(i, i + 400);
                const batchUpdate = writeBatch(db);
                chunk.forEach(b => {
                  const docRef = doc(db, 'batches', b.id);
                  batchUpdate.update(docRef, { pac: 'JOSÉ CALIXTO' });
                });
                await batchUpdate.commit();
              }
              try { localStorage.setItem('lotes_legacy_calixto_batch_fix_v1', 'done'); } catch {}
            } catch (err) {
              console.error("Erro ao corrigir PAC CALIXTO em batches no Firestore:", err);
            }
          }
        };
        runCalixtoBatchFix();
      }
    }

    // 2. Check PACs configuration list
    if (pacs.length > 0 && (isLocalMode || (isInitialSuperAdmin && !calixtoPacFixRanRef.current))) {
      const pacsNeedFix = pacs.filter(p => {
        const nameUpper = p.name ? p.name.trim().toUpperCase() : '';
        return nameUpper === 'CALIXTO' || nameUpper === 'PAC CALIXTO' || (nameUpper.includes('CALIXTO') && !nameUpper.includes('JOSÉ') && !nameUpper.includes('JOSE'));
      });

      if (pacsNeedFix.length === 0) {
        if (!isLocalMode) {
          calixtoPacFixRanRef.current = true;
          try { localStorage.setItem('lotes_legacy_calixto_pac_fix_v1', 'done'); } catch {}
        }
      } else {
        const runCalixtoPacConfigFix = async () => {
          if (isLocalMode) {
            const updatedPacs = pacs.map(p => {
              const nameUpper = p.name ? p.name.trim().toUpperCase() : '';
              if (nameUpper === 'CALIXTO' || nameUpper === 'PAC CALIXTO' || (nameUpper.includes('CALIXTO') && !nameUpper.includes('JOSÉ') && !nameUpper.includes('JOSE'))) {
                return { ...p, name: 'JOSÉ CALIXTO' };
              }
              return p;
            });
            setPacs(updatedPacs);
            localStorage.setItem('lotes_pacs', JSON.stringify(updatedPacs));
          } else {
            calixtoPacFixRanRef.current = true;
            try {
              const fixIds = new Set(pacsNeedFix.map(p => p.id));
              for (let i = 0; i < pacsNeedFix.length; i += 400) {
                const chunk = pacsNeedFix.slice(i, i + 400);
                const batchUpdate = writeBatch(db);
                chunk.forEach(p => {
                  const docRef = doc(db, 'pacs', p.id);
                  batchUpdate.update(docRef, { name: 'JOSÉ CALIXTO' });
                });
                await batchUpdate.commit();
              }
              setPacs(prev =>
                prev
                  .map(p => (fixIds.has(p.id) ? { ...p, name: 'JOSÉ CALIXTO' } : p))
                  .sort((a, b) => a.name.localeCompare(b.name))
              );
              try { localStorage.setItem('lotes_legacy_calixto_pac_fix_v1', 'done'); } catch {}
            } catch (err) {
              console.error("Erro ao corrigir PAC CALIXTO em pacs no Firestore:", err);
            }
          }
        };
        runCalixtoPacConfigFix();
      }
    }
  }, [user?.uid, batches, pacs, isLocalMode, isInitialSuperAdmin]);

  // Filtered Batches
  const filteredBatches = useMemo(() => {
    const searchLower = searchTerm.toLowerCase().trim();
    const startDateObj = dashStartDate ? startOfDay(parseLocalDate(dashStartDate)) : null;
    const endDateObj = dashEndDate ? startOfDay(parseLocalDate(dashEndDate)) : null;
    const now = new Date();

    return batches.filter(b => {
      const matchesSearch = !searchLower ||
        (b.pac && b.pac.toLowerCase().includes(searchLower)) ||
        (b.status && b.status.toLowerCase().includes(searchLower)) ||
        (b.recebidoPor && b.recebidoPor.toLowerCase().includes(searchLower));
      
      if (!matchesSearch) return false;

      const isFinished = !!b.conferidoPor && b.conferidoPor.trim() !== '';
      const pacDelivery = evaluatePacDeliveryDeadline(b.periodoInicial, b.recebidoEm, b.ensaioForaDoPrazo, deadlineExtensions, notificationRules);
      const periodoInicialDate = pacDelivery.pInicialDate;
      const deadline = pacDelivery.maxDeadlineDate; // Prazo base + tolerância Correios + ampliações de recesso/feriado
      // Regra Dashboard: sinalizar alerta/atraso SOMENTE quando passar da data de tolerância (deadline) e não estiver isento pelo checkbox
      const hasPassedToleranceDate = !pacDelivery.isExemptByCheckbox && (pacDelivery.isLate || (!isFinished && !pacDelivery.isDisregardedByRecess && deadline ? isAfter(startOfDay(now), deadline) : false));
      const isOverdue = hasPassedToleranceDate;
      const isWarning = hasPassedToleranceDate;

      // Status Filter Logic
      if (statusFilter === 'open' && isFinished) return false;
      if (statusFilter === 'finished' && !isFinished) return false;
      if (statusFilter === 'ATRASO' && !isOverdue) return false;
      if (statusFilter === 'ALERTA' && !isWarning) return false;
      if (statusFilter === 'EM DIA' && (hasPassedToleranceDate || isFinished)) return false;

      // Dashboard Period Filter
      const dateObj = isFinished 
        ? periodoInicialDate 
        : (toSafeDate(b.recebidoEm) || periodoInicialDate);

      if (dateObj) {
        if (startDateObj && dateObj < startDateObj) return false;
        if (endDateObj && startOfDay(dateObj) > endDateObj) return false;
      }

      return true;
    });
  }, [batches, searchTerm, statusFilter, dashStartDate, dashEndDate, deadlineExtensions, notificationRules]);

  // Statistics for Dashboard overview cards (respects the selected Dashboard period filter)
  const stats = useMemo(() => {
    let onTimeCount = 0;
    let lateCount = 0;
    let totalEnsaiosFinished = 0;
    let totalEnsaiosOpen = 0;
    let totalEnsaiosReceived = 0;

    const startDateObj = dashStartDate ? startOfDay(parseLocalDate(dashStartDate)) : null;
    const endDateObj = dashEndDate ? startOfDay(parseLocalDate(dashEndDate)) : null;

    batches.forEach(b => {
      const hasInformado = b.conferidoPor && b.conferidoPor.trim() !== '';
      const pacDelivery = evaluatePacDeliveryDeadline(b.periodoInicial, b.recebidoEm, b.ensaioForaDoPrazo);
      const periodoInicialDate = pacDelivery.pInicialDate;
      const recebidoEmDate = pacDelivery.recebidoEmDate;

      if (hasInformado) {
        // Check if finished batch is within dashboard period filter (using periodoInicial)
        let match = true;
        if (periodoInicialDate) {
          if (startDateObj && periodoInicialDate < startDateObj) match = false;
          if (endDateObj && startOfDay(periodoInicialDate) > endDateObj) match = false;
        }

        if (match) {
          totalEnsaiosFinished += (b.numEnsaios || 0);
          
          // On time vs Late (Regra PAC: 10 dias + 7 dias Correios = 17 dias da data inicial até o recebimento)
          if (pacDelivery.isLate) {
            lateCount++;
          } else {
            onTimeCount++;
          }
        }
      } else {
        // Check if open batch is within dashboard period filter (using recebidoEm)
        let matchOpen = true;
        const openDate = recebidoEmDate || periodoInicialDate;
        if (openDate) {
          if (startDateObj && openDate < startDateObj) matchOpen = false;
          if (endDateObj && startOfDay(openDate) > endDateObj) matchOpen = false;
        } else {
          matchOpen = false;
        }

        if (matchOpen) {
          totalEnsaiosOpen += (b.numEnsaios || 0);
        }
      }

      // Check if batch is within dashboard period filter using recebidoEm and has recebidoPor filled
      let matchReceived = true;
      if (recebidoEmDate) {
        if (startDateObj && recebidoEmDate < startDateObj) matchReceived = false;
        if (endDateObj && startOfDay(recebidoEmDate) > endDateObj) matchReceived = false;
      }

      if (matchReceived && b.recebidoPor && b.recebidoPor.trim() !== '') {
        totalEnsaiosReceived += (b.numEnsaios || 0);
      }
    });

    const totalFinished = onTimeCount + lateCount;

    return {
      onTimeCount,
      lateCount,
      totalFinished,
      totalEnsaiosFinished,
      totalEnsaiosOpen,
      totalEnsaiosReceived
    };
  }, [batches, dashStartDate, dashEndDate]);

  const handleDeleteBatch = async (id: string) => {
    if (isLocalMode) {
      const updated = batches.filter(b => b.id !== id);
      setBatches(updated);
      localStorage.setItem('lotes_batches', JSON.stringify(updated));
      setBatchToDelete(null);
      return;
    }
    try {
      await deleteDoc(doc(db, 'batches', id));
      setBatchToDelete(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `batches/${id}`);
    }
  };

  const handleUpdateConfig = async (type: string, id: string, name: string, extraFields?: any) => {
    if (isLocalMode) {
      if (type === 'pacs') {
        const updated = pacs.map(p => p.id === id ? { ...p, name, ...(extraFields || {}) } : p).sort((a, b) => a.name.localeCompare(b.name));
        setPacs(updated);
        localStorage.setItem('lotes_pacs', JSON.stringify(updated));
      } else if (type === 'collaborators') {
        const updated = collaborators.map(c => c.id === id ? { ...c, name } : c).sort((a, b) => a.name.localeCompare(b.name));
        setCollaborators(updated);
        localStorage.setItem('lotes_collaborators', JSON.stringify(updated));
      } else if (type === 'statuses') {
        const updated = statuses.map(s => s.id === id ? { ...s, name } : s).sort((a, b) => a.name.localeCompare(b.name));
        setStatuses(updated);
        localStorage.setItem('lotes_statuses', JSON.stringify(updated));
      } else if (type === 'non_conformities_configs') {
        const updated = nonConformitiesConfigs.map(s => s.id === id ? { ...s, name, ...(extraFields || {}) } : s).sort((a, b) => a.name.localeCompare(b.name));
        setNonConformitiesConfigs(updated);
        localStorage.setItem('lotes_non_conformities_configs', JSON.stringify(updated));
      } else if (type === 'notification_types') {
        const updated = notificationTypes.map(s => s.id === id ? { ...s, name } : s).sort((a, b) => a.name.localeCompare(b.name));
        setNotificationTypes(updated);
        localStorage.setItem('lotes_notification_types', JSON.stringify(updated));
      }
      return;
    }
    try {
      await updateDoc(doc(db, type, id), { name, ...(extraFields || {}) });
      if (type === 'pacs') {
        setPacs(prev => prev.map(p => p.id === id ? { ...p, name, ...(extraFields || {}) } : p).sort((a, b) => a.name.localeCompare(b.name)));
      } else if (type === 'collaborators') {
        setCollaborators(prev => prev.map(c => c.id === id ? { ...c, name } : c).sort((a, b) => a.name.localeCompare(b.name)));
      } else if (type === 'statuses') {
        setStatuses(prev => prev.map(s => s.id === id ? { ...s, name } : s).sort((a, b) => a.name.localeCompare(b.name)));
      } else if (type === 'non_conformities_configs') {
        setNonConformitiesConfigs(prev => prev.map(s => s.id === id ? { ...s, name, ...(extraFields || {}) } : s).sort((a, b) => a.name.localeCompare(b.name)));
      } else if (type === 'notification_types') {
        setNotificationTypes(prev => prev.map(s => s.id === id ? { ...s, name } : s).sort((a, b) => a.name.localeCompare(b.name)));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `${type}/${id}`);
    }
  };

  // Modal Ficha Cadastral e Contatos do PAC (Dashboard + Gerenciar PACs)
  const [pacModalState, setPacModalState] = useState<{
    pacId?: string;
    fallbackName?: string;
    mode: 'view' | 'edit';
  } | null>(null);

  const activeModalPac = useMemo<PacRecord | null>(() => {
    if (!pacModalState) return null;
    if (pacModalState.pacId) {
      const byId = pacs.find((p) => p.id === pacModalState.pacId);
      if (byId) return byId as PacRecord;
    }
    if (pacModalState.fallbackName) {
      const target = pacModalState.fallbackName.trim().toLowerCase();
      const byName = pacs.find((p) => (p.name || '').trim().toLowerCase() === target);
      if (byName) return byName as PacRecord;
    }
    return null;
  }, [pacModalState, pacs]);

  const handleOpenPacFromDashboard = (pacIdentifier: string) => {
    const trimmed = (pacIdentifier || '').trim();
    if (!trimmed) return;
    const normalized = trimmed.toLowerCase();
    const matched = pacs.find(
      (p) =>
        p.id === trimmed ||
        p.name === trimmed ||
        (p.name || '').trim().toLowerCase() === normalized
    );
    setPacModalState({
      pacId: matched?.id,
      fallbackName: matched ? undefined : trimmed,
      mode: 'view'
    });
  };

  const handleOpenPacEditor = (pac: PacRecord | null, mode: 'view' | 'edit' = 'edit') => {
    const effectiveMode = mode === 'edit' && !canEditData ? 'view' : mode;
    setPacModalState({
      pacId: pac?.id,
      fallbackName: '',
      mode: effectiveMode
    });
  };

  const handleSavePacModal = async (payload: {
    id?: string;
    name: string;
    razaoSocial: string;
    cnpj: string;
    contacts: PacContact[];
  }): Promise<PacRecord | void> => {
    if (!canEditData) return;
    const trimmedName = payload.name.trim();
    if (!trimmedName) return;
    const cleanContacts = sanitizePacContacts(payload.contacts);
    const pacFields = {
      razaoSocial: payload.razaoSocial.trim(),
      cnpj: payload.cnpj.trim(),
      contacts: cleanContacts
    };

    if (payload.id) {
      await handleUpdateConfig('pacs', payload.id, trimmedName, pacFields);
      const updatedRecord: PacRecord = {
        id: payload.id,
        name: trimmedName,
        ...pacFields
      };
      setPacModalState({ pacId: payload.id, mode: 'view' });
      return updatedRecord;
    }

    // Creating a new PAC record (either from "Novo PAC" or registering an unlinked Dashboard PAC)
    if (isLocalMode) {
      const newPac: PacRecord = {
        id: 'local-cfg-' + Date.now() + '-' + Math.random().toString(36).substring(2, 9),
        name: trimmedName,
        ...pacFields
      };
      const sorted = [...pacs, newPac].sort((a, b) => a.name.localeCompare(b.name));
      setPacs(sorted);
      localStorage.setItem('lotes_pacs', JSON.stringify(sorted));
      setPacModalState({ pacId: newPac.id, mode: 'view' });
      return newPac;
    }

    try {
      const dataToAdd = {
        name: trimmedName,
        ...pacFields
      };
      const docRef = await addDoc(collection(db, 'pacs'), dataToAdd);
      const createdPac: PacRecord = { id: docRef.id, ...dataToAdd };
      setPacs((prev) => [...prev, createdPac].sort((a, b) => a.name.localeCompare(b.name)));
      setPacModalState({ pacId: createdPac.id, mode: 'view' });
      return createdPac;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'pacs');
      throw error;
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC]">
        <div className="animate-spin rounded-full h-9 w-9 border-2 border-slate-200 border-t-[#0F4C5C]"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4">
        <div className="max-w-md w-full bg-white rounded-xl border border-slate-200 p-8 sm:p-10 shadow-sm">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-lg bg-[#0F4C5C] text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
              IP
            </div>
            <div>
              <h1 className="text-xl font-display font-bold tracking-tight text-slate-900">Gestão de Lotes</h1>
              <p className="text-xs text-slate-500">Controle de Ensaios · IPEM-PR</p>
            </div>
          </div>

          <p className="text-slate-600 mb-6 leading-relaxed text-sm">
            Acompanhe o recebimento, os prazos regulamentares e as notificações dos lotes de ensaio em uma única interface.
          </p>

          {googleLoginError && (() => {
            const parsed = parseAuthError(googleLoginError);
            return (
              <div className="mb-5 bg-red-50 border border-red-200 text-left p-4 rounded-lg relative">
                <button 
                  onClick={() => setGoogleLoginError(null)} 
                  className="absolute top-3 right-3 text-slate-400 hover:text-red-700 transition-colors cursor-pointer"
                  title="Fechar"
                >
                  <X size={16} />
                </button>
                <div className="flex gap-2.5 items-start text-red-800 pr-5">
                  <AlertCircle size={18} className="shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-semibold text-sm leading-snug">{parsed.title}</h3>
                    <p className="text-xs mt-1 text-red-700 leading-normal">{parsed.message}</p>
                  </div>
                </div>
                {parsed.actionHtml && (
                  <div dangerouslySetInnerHTML={{ __html: parsed.actionHtml }} />
                )}
              </div>
            );
          })()}

          <div className="mb-6 p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-left space-y-1.5">
            <div className="flex items-center gap-2 text-amber-800">
              <AlertTriangle size={14} className="shrink-0" />
              <span className="text-xs font-semibold">Aviso de Navegação em iFrame</span>
            </div>
            <p className="text-[11px] text-amber-900/90 leading-relaxed">
              Quando aberto no painel embutido do AI Studio, o login Google pode ser bloqueado pelo navegador. Para usar a Nuvem, abra o app em uma nova aba e clique em <strong>Entrar com Google</strong>.
            </p>
          </div>

          <button 
            onClick={handleLogin}
            className="w-full bg-[#0F4C5C] text-white rounded-lg py-3 px-4 font-medium text-sm hover:bg-[#0B3B48] transition-colors flex items-center justify-center gap-2.5 mb-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40"
          >
            <img src="https://www.google.com/favicon.ico" className="w-4 h-4 bg-white rounded-full p-0.5" alt="Google" />
            <span>Entrar com Google</span>
          </button>

          <div className="relative flex py-3 items-center">
            <div className="flex-grow border-t border-slate-200"></div>
            <span className="shrink mx-3 text-[11px] text-slate-400 font-medium">ou</span>
            <div className="flex-grow border-t border-slate-200"></div>
          </div>

          <button 
            onClick={handleLocalLogin}
            className="w-full bg-white border border-slate-300 text-slate-700 rounded-lg py-3 px-4 font-medium text-sm hover:bg-slate-50 hover:text-slate-900 transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <HardDrive size={16} className="text-slate-500" />
            <span>Entrar em Modo Local (Demonstração)</span>
          </button>

          <p className="text-[11px] text-slate-500 mt-5 leading-relaxed bg-slate-50 p-3.5 rounded-lg border border-slate-200 text-left">
            <strong className="text-slate-700">Modo Local Offline:</strong> permite cadastrar e editar lotes, gerar notificações em PDF, gerenciar modelos e visualizar indicadores salvando os dados no navegador.
          </p>
        </div>
      </div>
    );
  }

  if (!isLocalMode && (userProfileLoading || (!isInitialSuperAdmin && !profileSyncError && currentUserProfile?.uid !== user.uid))) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-6 text-center">
        <Loader2 size={32} className="animate-spin text-[#0F4C5C] mb-3" />
        <h3 className="text-base font-display font-semibold text-slate-900">Verificando autorizações de acesso</h3>
        <p className="text-xs text-slate-500 mt-1 font-mono">{user.email}</p>
      </div>
    );
  }

  if (!isLocalMode && profileSyncError && !isInitialSuperAdmin && currentUserProfile?.status !== 'APPROVED') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
        <div className="bg-white w-full max-w-lg rounded-xl border border-amber-200 shadow-sm p-8 text-center">
          <div className="w-12 h-12 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-center text-amber-700 mx-auto mb-5">
            <AlertTriangle size={24} />
          </div>
          <p className="text-xs font-semibold text-amber-700 mb-1.5">Falha temporária de conexão</p>
          <h2 className="text-xl font-display font-bold text-slate-900 tracking-tight mb-2">
            Não foi possível confirmar seu acesso agora
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">
            Houve uma instabilidade ao consultar suas permissões na nuvem para <strong className="text-slate-900">{user.email}</strong>. Se sua conta já foi aprovada, tente novamente em alguns segundos.
          </p>
          <p className="text-[11px] font-mono text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3 mb-6 break-words">
            {profileSyncError}
          </p>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => setProfileRetryTick((t) => t + 1)}
              className="w-full py-2.5 px-4 bg-[#0F4C5C] text-white font-medium text-sm rounded-lg hover:bg-[#0B3B48] transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw size={16} />
              <span>Tentar novamente</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full py-2.5 px-4 bg-white border border-slate-200 text-slate-700 font-medium text-sm rounded-lg hover:bg-slate-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut size={16} />
              <span>Sair / Entrar com outra conta</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!isLocalMode && currentUserProfile?.status === 'PENDING' && !isInitialSuperAdmin) {
    return (
      <PendingApprovalScreen 
        user={user} 
        onRefresh={async () => {
          try {
            const refreshed = await verifyUserProfileFromServer(user);
            if (refreshed) {
              setCurrentUserProfile(refreshed);
              setError(null);
            }
          } catch (err) {
            console.warn("Erro ao revalidar aprovação:", err);
          }
        }} 
        onLogout={handleLogout} 
      />
    );
  }

  if (!isLocalMode && currentUserProfile?.status === 'REJECTED' && !isInitialSuperAdmin) {
    return (
      <AccessDeniedScreen 
        user={user} 
        onLogout={handleLogout} 
      />
    );
  }

  const navMeta: Record<typeof activeTab, { section: string; title: string }> = {
    dashboard: { section: 'Operação', title: 'Gestão de Lotes' },
    reading: { section: 'Operação', title: 'Leitura de Disco / Fita' },
    stats: { section: 'Operação', title: 'Estatísticas e Desempenho' },
    notifications: { section: 'Operação', title: 'Notificações Regulatórias' },
    config: {
      section: isUserAdmin ? 'Administração' : 'Cadastros',
      title: isUserAdmin ? 'Configurações do Sistema' : 'Gerenciar PACs'
    },
    users: { section: 'Administração', title: 'Controle de Acessos' },
    tutorial: { section: 'Suporte', title: 'Tutorial do Sistema' },
  };

  const currentNavMeta = navMeta[activeTab];

  const handleSelectTab = (tab: typeof activeTab) => {
    if (tab !== activeTab) {
      setReadingManualOverride(null);
    }
    setActiveTab(tab);
    setIsMobileSidebarOpen(false);
  };

  const renderCompactTooltip = (label: string) => (
    <span
      role="tooltip"
      className="pointer-events-none hidden lg:block absolute left-full top-1/2 -translate-y-1/2 ml-2.5 z-50 px-2.5 py-1.5 rounded-md bg-slate-900 text-white text-xs font-medium shadow-md whitespace-nowrap opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150"
    >
      {label}
    </span>
  );

  const renderSidebarContent = (compact: boolean = false) => (
    <>
      {/* Brand */}
      <div className={cn(
        "h-16 border-b border-slate-200 flex items-center shrink-0",
        compact ? "px-2 justify-center" : "px-4 justify-between"
      )}>
        {compact ? (
          <button
            type="button"
            onClick={handleToggleDesktopSidebar}
            title="Expandir menu lateral"
            aria-label="Expandir menu lateral"
            className="group relative w-10 h-10 rounded-lg bg-[#0F4C5C] hover:bg-[#0B3B48] text-white flex items-center justify-center font-display font-bold text-xs tracking-tight transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40"
          >
            <span>IP</span>
            {renderCompactTooltip('Expandir menu')}
          </button>
        ) : (
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0F4C5C] text-white flex items-center justify-center font-display font-bold text-xs tracking-tight shrink-0">
              IP
            </div>
            <div className="min-w-0">
              <h1 className="text-[15px] font-display font-bold tracking-tight text-slate-900 truncate leading-tight">
                Lotes Ensaio
              </h1>
              <p className="text-[11px] text-slate-500 truncate leading-tight">
                IPEM-PR · Gestão Operacional
              </p>
            </div>
          </div>
        )}

        {!compact && (
          <>
            <button
              type="button"
              onClick={handleToggleDesktopSidebar}
              className="hidden lg:flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40"
              title="Recolher menu lateral"
              aria-label="Recolher menu lateral"
              aria-expanded={!isDesktopSidebarCollapsed}
            >
              <PanelLeftClose size={17} />
            </button>
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(false)}
              className="lg:hidden min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="Fechar menu"
            >
              <X size={20} />
            </button>
          </>
        )}
      </div>

      {/* Navigation */}
      <nav
        className={cn(
          "flex-1 py-4 space-y-4",
          compact ? "px-2 overflow-visible" : "px-3 overflow-y-auto space-y-5"
        )}
        aria-label="Navegação principal"
      >
        <div>
          {!compact && (
            <p className="px-3 mb-1.5 text-[11px] font-medium text-slate-400">Operação</p>
          )}
          <div className="space-y-1 lg:space-y-0.5">
            <button
              type="button"
              onClick={() => handleSelectTab('dashboard')}
              title={compact ? 'Recebimento de Lotes' : undefined}
              aria-label="Recebimento de Lotes"
              className={cn(
                "group relative w-full min-h-[44px] flex items-center rounded-lg text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40",
                compact ? "lg:h-10 lg:min-h-0 justify-center px-0" : "lg:min-h-0 gap-2.5 px-3 py-2.5 lg:py-2",
                activeTab === 'dashboard'
                  ? "bg-[#ECF6F8] text-[#0F4C5C] font-semibold"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium"
              )}
            >
              <LayoutDashboard size={18} className="shrink-0" />
              {!compact && <span>Recebimento de Lotes</span>}
              {compact && renderCompactTooltip('Recebimento de Lotes')}
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab('reading')}
              title={compact ? 'Leitura de Disco / Fita' : undefined}
              aria-label="Leitura de Disco / Fita"
              className={cn(
                "group relative w-full min-h-[44px] flex items-center rounded-lg text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40",
                compact ? "lg:h-10 lg:min-h-0 justify-center px-0" : "lg:min-h-0 gap-2.5 px-3 py-2.5 lg:py-2",
                activeTab === 'reading'
                  ? "bg-[#ECF6F8] text-[#0F4C5C] font-semibold"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium"
              )}
            >
              <Camera size={18} className="shrink-0" />
              {!compact && <span>Leitura de Disco / Fita</span>}
              {compact && renderCompactTooltip('Leitura de Disco / Fita')}
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab('stats')}
              title={compact ? 'Estatísticas' : undefined}
              aria-label="Estatísticas"
              className={cn(
                "group relative w-full min-h-[44px] flex items-center rounded-lg text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40",
                compact ? "lg:h-10 lg:min-h-0 justify-center px-0" : "lg:min-h-0 gap-2.5 px-3 py-2.5 lg:py-2",
                activeTab === 'stats'
                  ? "bg-[#ECF6F8] text-[#0F4C5C] font-semibold"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium"
              )}
            >
              <BarChart3 size={18} className="shrink-0" />
              {!compact && <span>Estatísticas</span>}
              {compact && renderCompactTooltip('Estatísticas')}
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab('notifications')}
              title={compact ? 'Notificações' : undefined}
              aria-label="Notificações"
              className={cn(
                "group relative w-full min-h-[44px] flex items-center rounded-lg text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40",
                compact ? "lg:h-10 lg:min-h-0 justify-center px-0" : "lg:min-h-0 gap-2.5 px-3 py-2.5 lg:py-2",
                activeTab === 'notifications'
                  ? "bg-[#ECF6F8] text-[#0F4C5C] font-semibold"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium"
              )}
            >
              <Bell size={18} className="shrink-0" />
              {!compact && <span>Notificações</span>}
              {compact && renderCompactTooltip('Notificações')}
            </button>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4">
          {!compact && (
            <p className="px-3 mb-1.5 text-[11px] font-medium text-slate-400">
              {isUserAdmin ? 'Administração' : canEditData ? 'Cadastros & Suporte' : 'Suporte'}
            </p>
          )}
          <div className="space-y-1 lg:space-y-0.5">
            {(isUserAdmin || canEditData) && (
              <button
                type="button"
                onClick={() => handleSelectTab('config')}
                title={compact ? (isUserAdmin ? 'Configurações' : 'Gerenciar PACs') : undefined}
                aria-label={isUserAdmin ? 'Configurações' : 'Gerenciar PACs'}
                className={cn(
                  "group relative w-full min-h-[44px] flex items-center rounded-lg text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40",
                  compact ? "lg:h-10 lg:min-h-0 justify-center px-0" : "lg:min-h-0 gap-2.5 px-3 py-2.5 lg:py-2",
                  activeTab === 'config'
                    ? "bg-[#ECF6F8] text-[#0F4C5C] font-semibold"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium"
                )}
              >
                {isUserAdmin ? <Settings size={18} className="shrink-0" /> : <Building2 size={18} className="shrink-0" />}
                {!compact && <span>{isUserAdmin ? 'Configurações' : 'Gerenciar PACs'}</span>}
                {compact && renderCompactTooltip(isUserAdmin ? 'Configurações' : 'Gerenciar PACs')}
              </button>
            )}

            {isUserAdmin && (
              <button
                type="button"
                onClick={() => handleSelectTab('users')}
                title={compact ? (pendingUsersCount > 0 ? `Acessos (${pendingUsersCount} pendentes)` : 'Acessos') : undefined}
                aria-label={pendingUsersCount > 0 ? `Acessos (${pendingUsersCount} pendentes)` : 'Acessos'}
                className={cn(
                  "group relative w-full min-h-[44px] flex items-center rounded-lg text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40",
                  compact ? "lg:h-10 lg:min-h-0 justify-center px-0" : "lg:min-h-0 justify-between gap-2 px-3 py-2.5 lg:py-2",
                  activeTab === 'users'
                    ? "bg-[#ECF6F8] text-[#0F4C5C] font-semibold"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium"
                )}
              >
                {compact ? (
                  <>
                    <ShieldCheck size={18} className="shrink-0" />
                    {pendingUsersCount > 0 && (
                      <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[10px] font-mono font-bold flex items-center justify-center tabular-nums">
                        {pendingUsersCount}
                      </span>
                    )}
                    {renderCompactTooltip(pendingUsersCount > 0 ? `Acessos (${pendingUsersCount} pendentes)` : 'Acessos')}
                  </>
                ) : (
                  <>
                    <span className="flex items-center gap-2.5">
                      <ShieldCheck size={18} className="shrink-0" />
                      <span>Acessos</span>
                    </span>
                    {pendingUsersCount > 0 && (
                      <span className="bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded-md tabular-nums">
                        {pendingUsersCount}
                      </span>
                    )}
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSelectTab('tutorial')}
              title={compact ? 'Tutorial' : undefined}
              aria-label="Tutorial"
              className={cn(
                "group relative w-full min-h-[44px] flex items-center rounded-lg text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40",
                compact ? "lg:h-10 lg:min-h-0 justify-center px-0" : "lg:min-h-0 gap-2.5 px-3 py-2.5 lg:py-2",
                activeTab === 'tutorial'
                  ? "bg-[#ECF6F8] text-[#0F4C5C] font-semibold"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium"
              )}
            >
              <BookOpen size={18} className="shrink-0" />
              {!compact && <span>Tutorial</span>}
              {compact && renderCompactTooltip('Tutorial')}
            </button>
          </div>
        </div>
      </nav>

      {/* Session & Sync Footer */}
      <div className={cn(
        "border-t border-slate-200 bg-slate-50/70 shrink-0",
        compact ? "p-2 space-y-2 flex flex-col items-center" : "p-3 space-y-2.5"
      )}>
        {!compact && (
          <div className="px-2 pt-0.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-900 truncate">{user.displayName}</p>
              {currentUserProfile?.role && (
                <span className="text-[10px] font-semibold text-[#0F4C5C] shrink-0">
                  {currentUserProfile.role}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">{user.email}</p>
          </div>
        )}

        {isLocalMode ? (
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem('lotes_isLocalMode');
              localStorage.removeItem('lotes_quota_exceeded_fallback');
              window.location.reload();
            }}
            className={cn(
              "group relative rounded-lg bg-amber-50 text-amber-800 border border-amber-200 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-200 text-[11px] font-medium transition-colors cursor-pointer",
              compact ? "w-10 h-9 flex items-center justify-center" : "w-full flex items-center justify-between gap-2 px-2.5 py-1.5"
            )}
            title="Modo Local — Clique para reativar o banco de dados na Nuvem"
            aria-label="Modo Local — Clique para usar Nuvem"
          >
            {compact ? (
              <>
                <HardDrive size={15} className="shrink-0" />
                {renderCompactTooltip('Modo Local · Usar Nuvem')}
              </>
            ) : (
              <>
                <span className="flex items-center gap-1.5 truncate">
                  <HardDrive size={13} className="shrink-0" />
                  <span className="truncate">Modo Local</span>
                </span>
                <span className="text-[10px] font-semibold shrink-0 underline">Usar Nuvem</span>
              </>
            )}
          </button>
        ) : (
          <div
            className={cn(
              "group relative rounded-lg bg-emerald-50/70 border border-emerald-200/70 text-[11px] font-medium text-emerald-800",
              compact ? "w-10 h-9 flex items-center justify-center" : "flex items-center gap-1.5 px-2.5 py-1.5"
            )}
            title={compact ? `Sincronizado na Nuvem (${user.displayName})` : undefined}
          >
            <Cloud size={compact ? 15 : 13} className="shrink-0" />
            {!compact && <span className="truncate">Sincronizado na Nuvem</span>}
            {compact && renderCompactTooltip(`Sincronizado na Nuvem · ${user.displayName}`)}
          </div>
        )}

        <button
          type="button"
          onClick={handleLogout}
          className={cn(
            "group relative rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-white border border-slate-200 bg-white/80 transition-colors cursor-pointer",
            compact ? "w-10 h-9 flex items-center justify-center" : "w-full flex items-center justify-center gap-2 px-3 py-2"
          )}
          title="Sair da conta"
          aria-label="Sair da conta"
        >
          <LogOut size={15} />
          {!compact && <span>Sair da conta</span>}
          {compact && renderCompactTooltip('Sair da conta')}
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] font-sans flex overflow-x-clip">
      {/* Fixed Desktop Sidebar (Collapsible Icon Rail) */}
      <aside
        className={cn(
          "hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-slate-200 z-30 transition-[width] duration-200 ease-out",
          isDesktopSidebarCollapsed ? "lg:w-[68px]" : "lg:w-[248px]"
        )}
      >
        {renderSidebarContent(isDesktopSidebarCollapsed)}
      </aside>

      {/* Mobile Slide-Over Sidebar (Always Expanded) */}
      {isMobileSidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex" role="dialog" aria-modal="true" aria-label="Menu de navegação">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px] animate-in fade-in duration-150"
            onClick={() => setIsMobileSidebarOpen(false)}
          />
          <aside className="relative w-[276px] max-w-[85vw] bg-white h-full border-r border-slate-200 shadow-xl flex flex-col z-50 animate-in slide-in-from-left duration-200">
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Workspace Column */}
      <div
        className={cn(
          "flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ease-out",
          isDesktopSidebarCollapsed ? "lg:pl-[68px]" : "lg:pl-[248px]"
        )}
      >
        {/* Sticky Contextual Top Bar */}
        <header className="sticky top-0 z-20 h-14 sm:h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0 cursor-pointer"
              aria-label="Abrir navegação"
            >
              <Menu size={21} />
            </button>
            <button
              type="button"
              onClick={handleToggleDesktopSidebar}
              className="hidden lg:flex h-9 w-9 -ml-1.5 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40"
              title={isDesktopSidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              aria-label={isDesktopSidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              aria-expanded={!isDesktopSidebarCollapsed}
            >
              {isDesktopSidebarCollapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
            </button>
            <div className="min-w-0">
              <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-400 font-medium leading-none mb-1">
                <span>{currentNavMeta.section}</span>
                <ChevronRight size={12} />
                <span className="text-slate-500 truncate">{currentNavMeta.title}</span>
              </div>
              <h2 className="text-[15px] sm:text-lg font-display font-bold tracking-tight text-slate-900 truncate leading-tight">
                {currentNavMeta.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {activeTab === 'dashboard' && (
              canEditData ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingBatch(null);
                    setEditingFocusStep(null);
                    setIsModalOpen(true);
                  }}
                  className="min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 sm:gap-2 bg-[#0F4C5C] text-white px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium hover:bg-[#0B3B48] transition-colors shadow-xs whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40"
                >
                  <Plus size={16} />
                  <span className="sm:hidden">Novo Lote</span>
                  <span className="hidden sm:inline">Receber Novo Lote</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 bg-slate-100 border border-slate-200 px-2.5 sm:px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0">
                  <Lock size={13} />
                  <span className="hidden sm:inline">Modo Leitura</span>
                  <span className="sm:hidden">Leitura</span>
                </span>
              )
            )}
          </div>
        </header>

        <main className={cn("flex-1 w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6", activeTab === 'reading' ? "max-w-[1600px]" : "max-w-[1440px]")}>
        {error && (() => {
          const isQuota = (error.toLowerCase().includes('quota') || error.toLowerCase().includes('exceeded') || error.toLowerCase().includes('cota') || error.toLowerCase().includes('limite')) && !error.toLowerCase().includes('permission');
          return (
            <div className={cn(
              "mb-6 rounded-xl p-4 sm:p-5 border",
              isQuota ? "bg-amber-50 border-amber-200 text-amber-950" : "bg-red-50 border-red-200 text-red-950"
            )}>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <AlertCircle size={18} className={cn("shrink-0 mt-0.5", isQuota ? "text-amber-700" : "text-red-700")} />
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold">
                      {isQuota ? "Uso da Cota Diária do Banco de Dados Cloud Excedida" : "Erro de Conexão / Operação no Servidor"}
                    </h3>
                    <p className="text-xs leading-relaxed max-w-4xl opacity-90">
                      {isQuota ? (
                        <>
                          O servidor do banco de dados na nuvem (Firestore) atingiu os limites diários do plano gratuito para este projeto. 
                          Para continuar utilizando todas as funcionalidades sem perder dados, ative o <strong>Modo de Armazenamento Local</strong> no seu navegador.
                        </>
                      ) : (
                        <>
                          Ocorreu um problema ao conectar ou sincronizar as informações com a nuvem. Você pode continuar trabalhando de forma offline mudando para o Modo de Armazenamento Local.
                        </>
                      )}
                    </p>
                    <p className={cn("text-[11px] leading-normal mt-1 border-t pt-1 font-mono", isQuota ? "text-amber-800/80 border-amber-200" : "text-red-800/80 border-red-200")}>
                      Detalhes técnicos: {error}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                  <button
                    onClick={enableLocalMode}
                    className={cn(
                      "px-3.5 py-2 text-white font-medium text-xs rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer",
                      isQuota ? "bg-amber-700 hover:bg-amber-800" : "bg-red-700 hover:bg-red-800"
                    )}
                  >
                    <HardDrive size={13} /> Ativar Modo Local
                  </button>
                  <button 
                    onClick={() => setError(null)} 
                    className="p-2 hover:bg-black/5 rounded-lg transition-colors cursor-pointer"
                    title="Ignorar"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {quotaFallbackNotice && (
          <div className="mb-6 rounded-xl p-4 sm:p-5 bg-amber-50 border border-amber-200 text-amber-950">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertTriangle size={18} className="shrink-0 mt-0.5 text-amber-700" />
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold">
                    Modo Local de Segurança Ativado Automaticamente
                  </h3>
                  <p className="text-xs leading-relaxed max-w-4xl text-amber-900/90">
                    O servidor Firestore atingiu os limites diários do plano gratuito. Para manter seu trabalho sem interrupção, o sistema ativou o <strong>Modo de Armazenamento Local</strong> de backup no seu navegador.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 self-end md:self-center shrink-0">
                <button 
                  onClick={() => {
                    localStorage.removeItem('lotes_quota_exceeded_fallback');
                    localStorage.removeItem('lotes_isLocalMode');
                    setQuotaFallbackNotice(false);
                    setIsLocalMode(false);
                    window.location.reload();
                  }} 
                  className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Reativar Nuvem (Firebase)
                </button>
                <button 
                  onClick={() => {
                    localStorage.removeItem('lotes_quota_exceeded_fallback');
                    setQuotaFallbackNotice(false);
                  }} 
                  className="px-3.5 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Entendi
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'dashboard' ? (
          <>
            {/* Clean 4-KPI Strip (Single Elevation) */}
            <section className="bg-white rounded-xl border border-slate-200 mb-5 sm:mb-6 overflow-hidden" aria-label="Indicadores principais do período">
              <div className="grid grid-cols-2 lg:grid-cols-4">
                <div className="p-3.5 sm:p-5 border-b border-r border-slate-200 lg:border-b-0">
                  <p className="text-[11px] sm:text-xs font-medium text-slate-500">Total Recebido</p>
                  <p className="text-xl sm:text-[28px] font-mono font-semibold text-slate-900 tabular-nums mt-1 leading-tight">
                    {stats.totalEnsaiosReceived.toLocaleString('pt-BR')}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">Ensaios no período</p>
                </div>
                <div className="p-3.5 sm:p-5 border-b border-slate-200 lg:border-b-0 lg:border-r">
                  <p className="text-[11px] sm:text-xs font-medium text-slate-500">Total em Aberto</p>
                  <p className="text-xl sm:text-[28px] font-mono font-semibold text-amber-700 tabular-nums mt-1 leading-tight">
                    {stats.totalEnsaiosOpen.toLocaleString('pt-BR')}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">Ensaios pendentes</p>
                </div>
                <div className="p-3.5 sm:p-5 border-r border-slate-200">
                  <p className="text-[11px] sm:text-xs font-medium text-slate-500">Finalizados</p>
                  <p className="text-xl sm:text-[28px] font-mono font-semibold text-emerald-700 tabular-nums mt-1 leading-tight">
                    {stats.totalEnsaiosFinished.toLocaleString('pt-BR')}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">Ensaios concluídos</p>
                </div>
                <div className="p-3.5 sm:p-5">
                  <p className="text-[11px] sm:text-xs font-medium text-slate-500">No Prazo</p>
                  <p className="text-xl sm:text-[28px] font-mono font-semibold text-[#0F4C5C] tabular-nums mt-1 leading-tight">
                    {stats.totalFinished > 0 ? Math.round((stats.onTimeCount / stats.totalFinished) * 100) : 0}%
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                    {stats.onTimeCount} de {stats.totalFinished} lotes finalizados
                  </p>
                </div>
              </div>
            </section>

            {/* Unified Filter & View Toolbar */}
            <section className="bg-white rounded-xl border border-slate-200 mb-5 sm:mb-6" aria-label="Filtros e visualização de lotes">
              {/* Row 1: Period & Unboxed Count */}
              <div className="px-3.5 sm:px-5 py-3.5 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 min-w-0">
                  <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 min-w-0">
                      <label htmlFor="dash-start-date" className="text-[11px] sm:text-xs font-medium text-slate-500">De</label>
                      <input
                        id="dash-start-date"
                        type="date"
                        className="w-full sm:w-auto min-w-0 px-2.5 py-2 sm:py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono tabular-nums text-slate-800 focus:bg-white focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20 focus:outline-none"
                        value={dashStartDate}
                        onChange={(e) => setDashStartDate(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 min-w-0">
                      <label htmlFor="dash-end-date" className="text-[11px] sm:text-xs font-medium text-slate-500">Até</label>
                      <input
                        id="dash-end-date"
                        type="date"
                        className="w-full sm:w-auto min-w-0 px-2.5 py-2 sm:py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono tabular-nums text-slate-800 focus:bg-white focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20 focus:outline-none"
                        value={dashEndDate}
                        onChange={(e) => setDashEndDate(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="h-5 w-px bg-slate-200 hidden sm:block mx-0.5" />
                  <div className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1.5 -mx-1 px-1 py-0.5 sm:mx-0 sm:px-0 sm:py-0">
                    <button
                      type="button"
                      onClick={() => {
                        setDashStartDate(defaultCurrentYearStart);
                        setDashEndDate(defaultCurrentYearEnd);
                      }}
                      className={cn(
                        "min-h-[36px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                        dashStartDate === defaultCurrentYearStart && dashEndDate === defaultCurrentYearEnd
                          ? "bg-[#ECF6F8] text-[#0F4C5C] font-semibold"
                          : "bg-slate-50 sm:bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      )}
                      title="Ano Vigente"
                    >
                      Ano Vigente ({currentYearNum})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDashStartDate(defaultDashStart);
                        setDashEndDate(defaultDashEnd);
                      }}
                      className={cn(
                        "min-h-[36px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                        dashStartDate === defaultDashStart && dashEndDate === defaultDashEnd
                          ? "bg-[#ECF6F8] text-[#0F4C5C] font-semibold"
                          : "bg-slate-50 sm:bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      )}
                      title="Mês Atual"
                    >
                      Este Mês
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const thirtyDaysAgo = format(addDays(new Date(), -30), 'yyyy-MM-dd');
                        const today = format(new Date(), 'yyyy-MM-dd');
                        setDashStartDate(thirtyDaysAgo);
                        setDashEndDate(today);
                      }}
                      className="min-h-[36px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 text-xs font-medium rounded-lg bg-slate-50 sm:bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      title="Últimos 30 Dias"
                    >
                      30 Dias
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDashStartDate(`${currentYearNum - 1}-01-01`);
                        setDashEndDate(`${currentYearNum - 1}-12-31`);
                      }}
                      className={cn(
                        "min-h-[36px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                        dashStartDate === `${currentYearNum - 1}-01-01` && dashEndDate === `${currentYearNum - 1}-12-31`
                          ? "bg-[#ECF6F8] text-[#0F4C5C] font-semibold"
                          : "bg-slate-50 sm:bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      )}
                      title="Ano Passado"
                    >
                      {currentYearNum - 1}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDashStartDate('');
                        setDashEndDate('');
                      }}
                      className={cn(
                        "min-h-[36px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                        !dashStartDate && !dashEndDate
                          ? "bg-amber-50 text-amber-800 border border-amber-200 font-semibold"
                          : "bg-slate-50 sm:bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      )}
                      title="Mostrar todos os registros"
                    >
                      Todo Histórico
                    </button>
                  </div>
                </div>

                <p className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                  Exibindo <strong className="font-mono text-slate-900 tabular-nums">{filteredBatches.length}</strong> de <span className="font-mono tabular-nums">{batches.length}</span> lotes · Data inicial
                </p>
              </div>

              {/* Row 2: Search, Status Filter & View Switcher */}
              <div className="px-3.5 sm:px-5 py-3 flex flex-col md:flex-row items-stretch md:items-center gap-2.5 sm:gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
                  <input 
                    type="text" 
                    placeholder="Buscar por PAC, status ou colaborador..."
                    className="w-full min-h-[42px] sm:min-h-0 pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0F4C5C] focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20 transition-colors"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="relative flex-1 md:w-52 shrink-0">
                    <Filter className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={15} />
                    <select 
                      className="w-full min-h-[42px] sm:min-h-0 pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:bg-white focus:border-[#0F4C5C] focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20 appearance-none cursor-pointer"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                    >
                      <option value="open">Em Aberto</option>
                      <option value="finished">Finalizados</option>
                      <option value="all">Todos os Lotes</option>
                      <option value="EM DIA">Em Dia (Aberto)</option>
                      <option value="ALERTA">Alerta (Aberto)</option>
                      <option value="ATRASO">Atrasado (Aberto)</option>
                    </select>
                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={15} />
                  </div>

                  <div
                    className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg shrink-0"
                    role="group"
                    aria-label="Formato de visualização dos lotes"
                  >
                    <button
                      type="button"
                      onClick={() => setDashboardViewMode('cards')}
                      className={cn(
                        "min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                        dashboardViewMode === 'cards'
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      )}
                      title="Visualização em Cards Operacionais"
                    >
                      <LayoutGrid size={14} />
                      <span>Cards</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDashboardViewMode('table')}
                      className={cn(
                        "min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                        dashboardViewMode === 'table'
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      )}
                      title="Visualização em Tabela Compacta"
                    >
                      <Table2 size={14} />
                      <span>Tabela</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Batches View: Operational Cards (Default) OR Compact Table */}
            {filteredBatches.length === 0 ? (
              <div className="text-center py-16 px-6 bg-white rounded-xl border border-dashed border-slate-300">
                <Clock className="mx-auto mb-3 text-slate-300" size={36} />
                <p className="text-sm font-medium text-slate-700">Nenhum lote encontrado para os filtros aplicados.</p>
                <p className="text-xs text-slate-500 mt-1">Ajuste o período, o status ou a busca para visualizar outros registros.</p>
                {canEditData && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBatch(null);
                      setEditingFocusStep(null);
                      setIsModalOpen(true);
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3B48] transition-colors cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Receber Novo Lote</span>
                  </button>
                )}
              </div>
            ) : dashboardViewMode === 'table' ? (
              <BatchTable
                batches={filteredBatches.slice(0, visibleBatchLimit)}
                deadlineExtensions={deadlineExtensions}
                canEdit={canEditData}
                canDelete={canDeleteBatch}
                onSelectPac={handleOpenPacFromDashboard}
                onEdit={(batch: Batch) => {
                  setEditingBatch(batch);
                  setEditingFocusStep(null);
                  setIsModalOpen(true);
                }}
                onDelete={(id: string) => setBatchToDelete(id)}
              />
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {filteredBatches.slice(0, visibleBatchLimit).map((batch) => (
                  <BatchCard 
                    key={batch.id} 
                    batch={batch} 
                    deadlineExtensions={deadlineExtensions}
                    canEdit={canEditData}
                    canDelete={canDeleteBatch}
                    onSelectPac={handleOpenPacFromDashboard}
                    onEdit={() => {
                      setEditingBatch(batch);
                      setEditingFocusStep(null);
                      setIsModalOpen(true);
                    }}
                    onEditStep={(step: 'lido' | 'informado') => {
                      setEditingBatch(batch);
                      setEditingFocusStep(step);
                      setIsModalOpen(true);
                    }}
                    onDelete={() => setBatchToDelete(batch.id)}
                  />
                ))}
              </div>
            )}

            {filteredBatches.length > visibleBatchLimit && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5 mt-4 bg-white rounded-xl border border-slate-200">
                <p className="text-xs text-slate-500 text-center sm:text-left">
                  Mostrando <strong className="font-mono text-slate-900 tabular-nums">{visibleBatchLimit}</strong> de <strong className="font-mono text-slate-900 tabular-nums">{filteredBatches.length}</strong> lotes filtrados
                </p>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVisibleBatchLimit(prev => prev + 30)}
                    className="min-h-[42px] sm:min-h-0 px-4 py-2 bg-[#0F4C5C] text-white font-medium text-xs rounded-lg hover:bg-[#0B3B48] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Carregar +{Math.min(30, filteredBatches.length - visibleBatchLimit)} lotes
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleBatchLimit(filteredBatches.length)}
                    className="min-h-[42px] sm:min-h-0 px-3.5 py-2 bg-white border border-slate-200 text-slate-700 font-medium text-xs rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Exibir todos ({filteredBatches.length})
                  </button>
                </div>
              </div>
            )}
          </>
        ) : activeTab === 'reading' ? (
          <TachographReadingPanel />
        ) : activeTab === 'stats' ? (
          <StatsPanel
            batches={batches}
            collaborators={collaborators}
            pacs={pacs}
            nonConformityRecords={nonConformityRecords}
            nonConformitiesConfigs={nonConformitiesConfigs}
            generatedNotifications={generatedNotifications}
            notificationTypes={notificationTypes}
            isLocalMode={isLocalMode}
            productivityWeights={productivityWeights}
            isUserAdmin={isUserAdmin}
            onEditProductivityWeights={isUserAdmin ? handleOpenProductivityWeightsShortcut : undefined}
          />
        ) : activeTab === 'notifications' ? (
          <NotificationsPanel 
            batches={batches}
            pacs={pacs}
            nonConformityRecords={nonConformityRecords}
            nonConformitiesConfigs={nonConformitiesConfigs}
            notificationTypes={notificationTypes}
            generatedNotifications={generatedNotifications}
            setGeneratedNotifications={setGeneratedNotifications}
            isLocalMode={isLocalMode}
            handleFirestoreError={handleFirestoreError}
            logoUrl={logoUrl}
            signatures={signatures}
            notificationRules={notificationRules}
            deadlineExtensions={deadlineExtensions}
          />
        ) : activeTab === 'config' ? (
          isUserAdmin ? (
            !isConfigUnlocked ? (
              <ConfigPasswordGate 
                correctPassword={configPassword}
                onUnlock={() => {
                  setIsConfigUnlocked(true);
                  localStorage.setItem('lotes_config_unlocked', 'true');
                }}
                onCancel={() => setActiveTab('dashboard')}
              />
            ) : (
              <ConfigPanel 
                pacs={pacs} 
                collaborators={collaborators} 
                statuses={statuses}
                nonConformitiesConfigs={nonConformitiesConfigs}
                nonConformityRecords={nonConformityRecords}
                notificationTypes={notificationTypes}
                framings={framings}
                setFramings={setFramings}
                handleFirestoreError={handleFirestoreError}
                onUpdate={handleUpdateConfig}
                setConfigToDelete={setConfigToDelete}
                isLocalMode={isLocalMode}
                batches={batches}
                setBatches={setBatches}
                setPacs={setPacs}
                setCollaborators={setCollaborators}
                setStatuses={setStatuses}
                setNonConformitiesConfigs={setNonConformitiesConfigs}
                setNotificationTypes={setNotificationTypes}
                logoUrl={logoUrl}
                saveLogoUrl={saveLogoUrl}
                signatures={signatures}
                saveSignatures={saveSignatures}
                configPassword={configPassword}
                saveConfigPassword={saveConfigPassword}
                deadlineExtensions={deadlineExtensions}
                saveDeadlineExtensions={saveDeadlineExtensions}
                notificationRules={notificationRules}
                saveNotificationRules={saveNotificationRules}
                productivityWeights={productivityWeights}
                saveProductivityWeights={saveProductivityWeights}
                requestedConfigTab={requestedConfigTab}
                onClearRequestedConfigTab={() => setRequestedConfigTab(null)}
                isConfigUnlocked={isConfigUnlocked}
                setIsConfigUnlocked={setIsConfigUnlocked}
                setActiveTab={setActiveTab}
                isUserAdmin={true}
                canEditData={true}
                operatorPacOnlyMode={false}
                onOpenPacModal={handleOpenPacEditor}
                currentUserEmail={user?.email}
                onBackupRestored={handleAfterBackupRestore}
                onNeedNonConformityRecords={ensureNonConformityRecordsLoaded}
                announcements={announcements}
                onSaveAnnouncement={handleSaveAnnouncement}
                onToggleAnnouncementActive={handleToggleAnnouncementActive}
                onDeleteAnnouncement={handleDeleteAnnouncement}
                onPreviewAnnouncement={(banner: AnnouncementBanner) => setPreviewBanner(banner)}
                onResetDismissedBannersInBrowser={handleResetDismissedBannersInBrowser}
                dismissedBannersCount={dismissedBannerIds.length}
              />
            )
          ) : canEditData ? (
            <ConfigPanel 
              pacs={pacs} 
              collaborators={collaborators} 
              statuses={statuses}
              nonConformitiesConfigs={nonConformitiesConfigs}
              nonConformityRecords={nonConformityRecords}
              notificationTypes={notificationTypes}
              framings={framings}
              setFramings={setFramings}
              handleFirestoreError={handleFirestoreError}
              onUpdate={handleUpdateConfig}
              setConfigToDelete={setConfigToDelete}
              isLocalMode={isLocalMode}
              batches={batches}
              setBatches={setBatches}
              setPacs={setPacs}
              setCollaborators={setCollaborators}
              setStatuses={setStatuses}
              setNonConformitiesConfigs={setNonConformitiesConfigs}
              setNotificationTypes={setNotificationTypes}
              logoUrl={logoUrl}
              saveLogoUrl={saveLogoUrl}
              signatures={signatures}
              saveSignatures={saveSignatures}
              configPassword={configPassword}
              saveConfigPassword={saveConfigPassword}
              deadlineExtensions={deadlineExtensions}
              saveDeadlineExtensions={saveDeadlineExtensions}
              notificationRules={notificationRules}
              saveNotificationRules={saveNotificationRules}
              isConfigUnlocked={true}
              setIsConfigUnlocked={setIsConfigUnlocked}
              setActiveTab={setActiveTab}
              isUserAdmin={false}
              canEditData={true}
              operatorPacOnlyMode={true}
              onOpenPacModal={handleOpenPacEditor}
            />
          ) : (
            <div className="bg-white p-10 rounded-xl border border-slate-200 text-center space-y-3">
              <Building2 size={36} className="mx-auto text-[#0F4C5C]" />
              <h3 className="text-lg font-display font-bold text-slate-900">Acesso somente para consulta</h3>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                A edição de cadastros de PACs é permitida apenas para Administradores e Operadores. Para consultar contatos de um PAC, clique diretamente no nome do PAC em Recebimento de Lotes.
              </p>
            </div>
          )
        ) : activeTab === 'users' ? (
          isUserAdmin ? (
            <UserManagementPanel 
              currentUser={user}
              currentUserProfile={currentUserProfile}
              allUsers={allUsers}
              isLocalMode={isLocalMode}
              onUpdateUserStatus={handleUpdateUserStatus}
              onAddPreApprovedUser={handleAddPreApprovedUser}
              onDeleteUserProfile={handleDeleteUserProfile}
              onRefreshUsers={refreshAllUsersFromServer}
            />
          ) : (
            <div className="bg-white p-10 rounded-xl border border-red-200 text-center space-y-3">
              <AlertCircle size={36} className="mx-auto text-red-600" />
              <h3 className="text-lg font-display font-bold text-slate-900">Acesso Restrito</h3>
              <p className="text-sm text-slate-600">
                A gestão de usuários é exclusiva para contas com nível de permissão Administrador.
              </p>
            </div>
          )
        ) : (
          <SystemTutorial
            currentUserRole={isUserAdmin ? 'ADMIN' : isUserOperator ? 'OPERADOR' : 'VISUALIZADOR'}
            isUserAdmin={isUserAdmin}
            canEditData={canEditData}
            onNavigateTab={handleSelectTab}
            productivityWeights={productivityWeights}
            notificationRules={notificationRules}
            logoUrl={logoUrl}
          />
        )}
        </main>
      </div>

      {/* Scheduled Announcement Popup Overlay */}
        {previewBanner ? (
          <AnnouncementPopupModal
            banners={[previewBanner]}
            previewMode={true}
            onDismissSession={() => setPreviewBanner(null)}
            onDismissPermanently={() => setPreviewBanner(null)}
            onCloseAll={() => setPreviewBanner(null)}
          />
        ) : visiblePopupBanners.length > 0 ? (
          <AnnouncementPopupModal
            banners={visiblePopupBanners}
            onDismissSession={handleDismissBannerSession}
            onDismissPermanently={handleDismissBannerPermanently}
          />
        ) : null}

      {/* Modals */}
        {isModalOpen && (
          <BatchModal 
            isOpen={isModalOpen}
            onClose={() => {
              setIsModalOpen(false);
              setEditingFocusStep(null);
            }}
            batch={editingBatch}
            focusStep={editingFocusStep}
            pacs={pacs}
            collaborators={collaborators}
            statuses={statuses}
            nonConformitiesConfigs={nonConformitiesConfigs}
            nonConformityRecords={nonConformityRecords}
            setNonConformityRecords={setNonConformityRecords}
            ncRecordsLoaded={ncRecordsLoaded}
            handleFirestoreError={handleFirestoreError}
            isLocalMode={isLocalMode}
            onSaveLocalBatch={(localBatch: any, batchNCs: any[]) => {
              let updated;
              let batchId = '';
              if (editingBatch) {
                batchId = editingBatch.id;
                updated = batches.map(b => b.id === editingBatch.id ? { ...b, ...localBatch, nonConformities: batchNCs } : b);
              } else {
                batchId = 'local-' + Date.now() + '-' + Math.random().toString(36).substring(2, 9);
                updated = [{ ...localBatch, id: batchId, nonConformities: batchNCs }, ...batches];
              }
              updated.sort((a, b) => (toSafeDate(b.recebidoEm)?.getTime() || 0) - (toSafeDate(a.recebidoEm)?.getTime() || 0));
              setBatches(updated);
              localStorage.setItem('lotes_batches', JSON.stringify(updated));

              // Save lote_nao_conformidades in local storage
              const savedNCRecords = localStorage.getItem('lotes_lote_nao_conformidades');
              let ncRecords = savedNCRecords ? JSON.parse(savedNCRecords) : [];
              // Filter out old ones for this batch ID
              ncRecords = ncRecords.filter((nc: any) => nc.recebimento_lote_id !== batchId);
              // Map and add new ones
              const newNCObjects = batchNCs.map(item => ({
                id: item.id.startsWith('nc-') ? item.id : 'ncLocal-' + Date.now() + '-' + Math.random().toString(36).substring(2, 9),
                recebimento_lote_id: batchId,
                nao_conformidade_id: item.nao_conformidade_id,
                pac_id: localBatch.pac,
                placas: item.placas
              }));
              const updatedNCs = [...ncRecords, ...newNCObjects];
              localStorage.setItem('lotes_lote_nao_conformidades', JSON.stringify(updatedNCs));
              setNonConformityRecords(updatedNCs);
            }}
          />
        )}

        {batchToDelete && (
          <ConfirmModal 
            title="Excluir Lote"
            message="Tem certeza que deseja excluir este lote? Esta ação não pode ser desfeita."
            onConfirm={() => handleDeleteBatch(batchToDelete)}
            onCancel={() => setBatchToDelete(null)}
          />
        )}

        {configToDelete && (
          <ConfirmModal 
            title="Excluir Item"
            message="Tem certeza que deseja excluir este item das configurações?"
            onConfirm={async () => {
              const { type, id } = configToDelete;
              if (!isUserAdmin) {
                setConfigToDelete(null);
                return;
              }
              if (isLocalMode) {
                if (type === 'pacs') {
                  const updated = pacs.filter(p => p.id !== id);
                  setPacs(updated);
                  localStorage.setItem('lotes_pacs', JSON.stringify(updated));
                } else if (type === 'collaborators') {
                  const updated = collaborators.filter(c => c.id !== id);
                  setCollaborators(updated);
                  localStorage.setItem('lotes_collaborators', JSON.stringify(updated));
                } else if (type === 'statuses') {
                  const updated = statuses.filter(s => s.id !== id);
                  setStatuses(updated);
                  localStorage.setItem('lotes_statuses', JSON.stringify(updated));
                } else if (type === 'non_conformities_configs') {
                  const updated = nonConformitiesConfigs.filter(s => s.id !== id);
                  setNonConformitiesConfigs(updated);
                  localStorage.setItem('lotes_non_conformities_configs', JSON.stringify(updated));
                } else if (type === 'notification_types') {
                  const updated = notificationTypes.filter(s => s.id !== id);
                  setNotificationTypes(updated);
                  localStorage.setItem('lotes_notification_types', JSON.stringify(updated));
                }
                setConfigToDelete(null);
                return;
              }
              try {
                await deleteDoc(doc(db, type, id));
                if (type === 'pacs') {
                  setPacs(prev => prev.filter(p => p.id !== id));
                } else if (type === 'collaborators') {
                  setCollaborators(prev => prev.filter(c => c.id !== id));
                } else if (type === 'statuses') {
                  setStatuses(prev => prev.filter(s => s.id !== id));
                } else if (type === 'non_conformities_configs') {
                  setNonConformitiesConfigs(prev => prev.filter(s => s.id !== id));
                } else if (type === 'notification_types') {
                  setNotificationTypes(prev => prev.filter(s => s.id !== id));
                }
                setConfigToDelete(null);
              } catch (err) {
                handleFirestoreError(err, OperationType.DELETE, `${type}/${id}`);
              }
            }}
            onCancel={() => setConfigToDelete(null)}
          />
        )}

        {pacModalState && (
          <PacDetailsModal
            isOpen={!!pacModalState}
            onClose={() => setPacModalState(null)}
            pac={activeModalPac}
            fallbackPacName={pacModalState.fallbackName}
            initialMode={pacModalState.mode}
            canEdit={canEditData}
            onSave={handleSavePacModal}
          />
        )}
      </div>
    );
}

function ConfirmModal({ title, message, onConfirm, onCancel }: any) {
  const [isConfirming, setIsConfirming] = useState(false);
  const confirmingRef = useRef(false);

  const handleConfirmClick = async () => {
    if (confirmingRef.current) return;
    confirmingRef.current = true;
    setIsConfirming(true);
    try {
      await onConfirm?.();
    } finally {
      confirmingRef.current = false;
      setIsConfirming(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[1px]">
      <div className="bg-white w-full max-w-md rounded-xl border border-slate-200 shadow-xl p-6">
        <h3 className="text-lg font-display font-bold tracking-tight text-slate-900 mb-2">{title}</h3>
        <p className="text-sm text-slate-600 leading-relaxed mb-6">{message}</p>
        <div className="flex justify-end gap-2.5">
          <button 
            type="button"
            disabled={isConfirming}
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancelar
          </button>
          <button 
            type="button"
            disabled={isConfirming}
            onClick={handleConfirmClick}
            className="px-4 py-2 bg-red-700 text-white rounded-lg text-sm font-medium hover:bg-red-800 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center gap-1.5"
          >
            {isConfirming && <Loader2 size={14} className="animate-spin" />}
            <span>{isConfirming ? 'Excluindo...' : 'Excluir'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function BatchTable({ batches, deadlineExtensions, onEdit, onDelete, onSelectPac, canEdit = true, canDelete = true }: any) {
  const formatPeriod = (ts?: any) => {
    const d = toSafeDate(ts);
    return d ? format(d, "dd/MM/yyyy", { locale: ptBR }) : '-';
  };
  const formatShortDate = (ts?: any) => {
    const d = toSafeDate(ts);
    return d ? format(d, "dd/MM/yy", { locale: ptBR }) : '';
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
              <th className="py-3 px-4">PAC · Período</th>
              <th className="py-3 px-4 text-right">Ensaios</th>
              <th className="py-3 px-4">Recebimento · Limite</th>
              <th className="py-3 px-4">Fluxo Interno</th>
              <th className="py-3 px-4">Situação</th>
              <th className="py-3 px-4 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-sm">
            {batches.map((batch: Batch) => {
              const isFinished = !!batch.conferidoPor && batch.conferidoPor.trim() !== '';
              const pacDelivery = evaluatePacDeliveryDeadline(batch.periodoInicial, batch.recebidoEm, batch.ensaioForaDoPrazo, deadlineExtensions);
              const pInicialDate = pacDelivery.pInicialDate || new Date();
              const deadline = pacDelivery.maxDeadlineDate || addDays(startOfDay(pInicialDate), PRAZO_MAXIMO_ENTREGA_PAC_DIAS);
              const isPacLate = pacDelivery.isLate;
              const hasPassedToleranceDate = !pacDelivery.isExemptByCheckbox && (isPacLate || (!isFinished && !pacDelivery.isDisregardedByRecess && isAfter(startOfDay(new Date()), deadline)));
              const isOverdue = !isFinished && hasPassedToleranceDate;
              const isLido = !!batch.lidoPor && batch.lidoPor.trim() !== '';
              const isInformado = isFinished;

              const dynamicStatus = isFinished
                ? 'Finalizado'
                : hasPassedToleranceDate
                  ? 'Fora da Tolerância'
                  : batch.status;

              return (
                <tr
                  key={batch.id}
                  className={cn(
                    "transition-colors hover:bg-slate-50/90",
                    isOverdue ? "bg-red-50/25" : hasPassedToleranceDate ? "bg-amber-50/25" : ""
                  )}
                >
                  {/* PAC & Period */}
                  <td className="py-3 px-4 align-middle">
                    <div className="flex flex-col items-start">
                      <button
                        type="button"
                        onClick={() => onSelectPac?.(batch.pac)}
                        title="Abrir ficha cadastral e contatos do PAC"
                        className="text-left group/pac inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/30 rounded"
                      >
                        <span className="font-display font-semibold text-slate-900 group-hover/pac:text-[#0F4C5C] group-hover/pac:underline underline-offset-2 transition-colors leading-snug">
                          {batch.pac}
                        </span>
                        <Phone
                          size={12}
                          className="text-slate-400 group-hover/pac:text-[#0F4C5C] transition-colors shrink-0"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEdit(batch)}
                        title="Abrir detalhes do lote"
                        className="text-xs text-slate-500 hover:text-slate-800 font-mono tabular-nums mt-0.5 cursor-pointer focus-visible:outline-none"
                      >
                        {formatPeriod(batch.periodoInicial)} – {formatPeriod(batch.periodoFinal)}
                      </button>
                    </div>
                  </td>

                  {/* Ensaios */}
                  <td className="py-3 px-4 align-middle text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    {batch.numEnsaios}
                  </td>

                  {/* Recebimento & Limite */}
                  <td className="py-3 px-4 align-middle whitespace-nowrap">
                    <p className="text-xs font-medium text-slate-800 font-mono tabular-nums">
                      {formatPeriod(batch.recebidoEm)}
                      <span className="text-slate-400 font-sans font-normal"> · {batch.recebidoPor || '-'}</span>
                    </p>
                    {pacDelivery.maxDeadlineDate && (
                      <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                        Limite {pacDelivery.effectiveMaxDays}d: {format(pacDelivery.maxDeadlineDate, 'dd/MM/yyyy')}
                      </p>
                    )}
                  </td>

                  {/* Fluxo Interno */}
                  <td className="py-3 px-4 align-middle">
                    <div className="flex flex-col gap-1 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", isLido ? "bg-emerald-600" : "bg-slate-300")} />
                        <span className="text-slate-500 w-10 shrink-0">Lido:</span>
                        <span className={cn("truncate max-w-[160px]", isLido ? "text-slate-800 font-medium" : "text-slate-400")}>
                          {isLido ? `${batch.lidoPor}${formatShortDate(batch.lidoEm) ? ` · ${formatShortDate(batch.lidoEm)}` : ''}` : 'Pendente'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", isInformado ? "bg-emerald-600" : "bg-slate-300")} />
                        <span className="text-slate-500 w-10 shrink-0">Inf.:</span>
                        <span className={cn("truncate max-w-[160px]", isInformado ? "text-slate-800 font-medium" : "text-slate-400")}>
                          {isInformado ? `${batch.conferidoPor}${formatShortDate(batch.conferidoEm) ? ` · ${formatShortDate(batch.conferidoEm)}` : ''}` : 'Pendente'}
                        </span>
                      </div>
                    </div>
                  </td>

                  {/* Situação */}
                  <td className="py-3 px-4 align-middle">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 whitespace-nowrap">
                        {isOverdue ? (
                          <span
                            className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-md"
                            title={`Alerta acionado somente após passar a data de tolerância (${pacDelivery.effectiveMaxDays}d da data inicial).`}
                          >
                            <AlertCircle size={12} />
                            <span>Atrasado</span>
                          </span>
                        ) : hasPassedToleranceDate ? (
                          <span
                            className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md"
                            title={`Recebido fora da tolerância (${pacDelivery.effectiveMaxDays}d da data inicial).`}
                          >
                            <AlertTriangle size={12} />
                            <span>Fora da Tolerância</span>
                          </span>
                        ) : isFinished ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                            <CheckCircle2 size={12} />
                            <span>Finalizado</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                            <span>{dynamicStatus}</span>
                          </span>
                        )}
                      </div>

                      {hasPassedToleranceDate && (
                        <p className="text-[11px] text-amber-800 font-mono tabular-nums">
                          {pacDelivery.elapsedDays !== null
                            ? `${pacDelivery.elapsedDays}d / Limite ${pacDelivery.effectiveMaxDays}d`
                            : `Limite ${format(deadline, 'dd/MM/yyyy')}`}
                        </p>
                      )}

                      {!hasPassedToleranceDate && pacDelivery.appliedExtensions && pacDelivery.appliedExtensions.length > 0 && (
                        <p
                          className="text-[11px] text-teal-700 font-medium truncate max-w-[200px]"
                          title={`Prazo ampliado/abonado: ${pacDelivery.appliedExtensions.map((e: any) => e.name).join(', ')}`}
                        >
                          {pacDelivery.isDisregardedByRecess
                            ? `Recesso: ${pacDelivery.appliedExtensions[0].name}`
                            : `+${pacDelivery.addedExtensionDays}d (${pacDelivery.appliedExtensions[0].name})`}
                        </p>
                      )}
                    </div>
                  </td>

                  {/* Ações */}
                  <td className="py-3 px-4 align-middle text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEdit(batch)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-[#0F4C5C] hover:bg-[#ECF6F8] transition-colors cursor-pointer"
                        title={canEdit ? "Editar Lote" : "Visualizar Detalhes"}
                      >
                        {canEdit ? <Edit3 size={16} /> : <Eye size={16} />}
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => onDelete(batch.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                          title="Excluir Lote"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function BatchCard({ batch, deadlineExtensions, onEdit, onEditStep, onDelete, onSelectPac, canEdit = true, canDelete = true }: any) {
  const formatDate = (ts?: any) => {
    const d = toSafeDate(ts);
    return d ? format(d, "dd/MM/yyyy HH:mm", { locale: ptBR }) : '-';
  };
  const formatPeriod = (ts?: any) => {
    const d = toSafeDate(ts);
    return d ? format(d, "dd/MM/yyyy", { locale: ptBR }) : '-';
  };

  // Deadline Logic (Regra PAC: 10 dias da data inicial + 7 dias Correios + ampliações de recesso/feriado)
  // No Dashboard, o sinal de ALERTA/ATRASO só aparece quando o lote passa da data de tolerância!
  const isFinished = !!batch.conferidoPor && batch.conferidoPor.trim() !== '';
  const pacDelivery = evaluatePacDeliveryDeadline(batch.periodoInicial, batch.recebidoEm, batch.ensaioForaDoPrazo, deadlineExtensions);
  const pInicialDate = pacDelivery.pInicialDate || new Date();
  const deadline = pacDelivery.maxDeadlineDate || addDays(startOfDay(pInicialDate), PRAZO_MAXIMO_ENTREGA_PAC_DIAS);
  const isPacLate = pacDelivery.isLate;
  const hasPassedToleranceDate = !pacDelivery.isExemptByCheckbox && (isPacLate || (!isFinished && !pacDelivery.isDisregardedByRecess && isAfter(startOfDay(new Date()), deadline)));
  const isOverdue = !isFinished && hasPassedToleranceDate;

  const statusPillLabel = isFinished
    ? 'FINALIZADO'
    : hasPassedToleranceDate
      ? 'ALERTA • FORA DO PRAZO'
      : (batch.status || 'ABERTO').toUpperCase();

  return (
    <div className={cn(
      "rounded-2xl p-4 sm:p-6 border transition-all",
      hasPassedToleranceDate && !isFinished
        ? "bg-red-50/35 border-red-200/90 hover:border-red-300"
        : hasPassedToleranceDate
          ? "bg-amber-50/25 border-amber-200/90 hover:border-amber-300"
          : "bg-white border-slate-200 hover:border-slate-300"
    )}>
      <div className="flex flex-col lg:flex-row gap-4 lg:gap-6">
        {/* Main Left Area: PAC + Alerts + Actions + 4-Column Structured Grid */}
        <div className="flex-1 min-w-0 flex flex-col justify-between gap-4">
          {/* Top Row: PAC identity & inline tolerance alerts on left, Status & Actions on right */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0">
              <div className="min-w-0">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 leading-none mb-1">
                  PAC
                </span>
                <button
                  type="button"
                  onClick={() => onSelectPac?.(batch.pac)}
                  title="Abrir ficha cadastral e contatos do PAC"
                  className="group/pac inline-flex items-center gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/30 rounded"
                >
                  <h3 className="text-base sm:text-lg font-display font-bold tracking-tight text-slate-900 group-hover/pac:text-[#0F4C5C] group-hover/pac:underline underline-offset-4 uppercase leading-tight break-words transition-colors">
                    {batch.pac}
                  </h3>
                  <Phone
                    size={14}
                    className="text-slate-400 group-hover/pac:text-[#0F4C5C] transition-colors shrink-0"
                  />
                </button>
              </div>

              {hasPassedToleranceDate && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-900 bg-amber-50 border border-amber-300 px-2.5 py-1 rounded-full whitespace-nowrap"
                    title={`Alerta acionado somente após passar a data de tolerância (${pacDelivery.effectiveMaxDays}d da data inicial).`}
                  >
                    <AlertTriangle size={12} className="text-amber-600 shrink-0" />
                    <span>
                      {pacDelivery.elapsedDays !== null
                        ? `ALERTA • FORA DA TOLERÂNCIA (${pacDelivery.elapsedDays}d / Limite ${pacDelivery.effectiveMaxDays}d)`
                        : `ALERTA • FORA DA TOLERÂNCIA (Limite ${format(deadline, 'dd/MM/yyyy')})`}
                    </span>
                  </span>

                  {isOverdue && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 bg-red-100/90 border border-red-200/70 px-2.5 py-1 rounded-full whitespace-nowrap">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>ATRASADO</span>
                    </span>
                  )}
                </div>
              )}

              {!hasPassedToleranceDate && pacDelivery.appliedExtensions && pacDelivery.appliedExtensions.length > 0 && (
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F4C5C] bg-[#ECF6F8] border border-[#0F4C5C]/20 px-2.5 py-1 rounded-full"
                  title={`Prazo ampliado/abonado por período de recesso ou feriado: ${pacDelivery.appliedExtensions.map((e: any) => e.name).join(', ')}`}
                >
                  <Calendar size={12} className="shrink-0" />
                  <span>
                    {pacDelivery.isDisregardedByRecess
                      ? `Prazo desconsiderado (${pacDelivery.appliedExtensions[0].name})`
                      : `Prazo +${pacDelivery.addedExtensionDays}d (${pacDelivery.appliedExtensions[0].name})`}
                  </span>
                </span>
              )}
            </div>

            {/* Status Pill & Action Icons */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
              <span className={cn(
                "inline-flex items-center justify-center text-[11px] font-bold uppercase tracking-wide px-3 py-1 rounded-full border whitespace-nowrap",
                hasPassedToleranceDate && !isFinished
                  ? "bg-red-100/85 text-red-700 border-red-200/80"
                  : isFinished
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-slate-100 text-slate-700 border-slate-200/80"
              )}>
                {statusPillLabel}
              </span>

              <button
                type="button"
                onClick={onEdit}
                className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-2 flex items-center justify-center hover:bg-[#ECF6F8] rounded-lg text-slate-600 hover:text-[#0F4C5C] transition-colors cursor-pointer"
                title={canEdit ? "Editar Lote" : "Visualizar Detalhes"}
                aria-label={canEdit ? "Editar Lote" : "Visualizar Detalhes"}
              >
                {canEdit ? <Edit3 size={17} /> : <Eye size={17} />}
              </button>

              {canDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-2 flex items-center justify-center hover:bg-red-50 rounded-lg text-red-500 hover:text-red-700 transition-colors cursor-pointer"
                  title="Excluir Lote"
                  aria-label="Excluir Lote"
                >
                  <Trash2 size={17} />
                </button>
              )}
            </div>
          </div>

          {/* 4-Column Structured Metadata Row (matches team reference image) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 pt-1">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Período</p>
              <p className="text-xs sm:text-[13px] font-mono tabular-nums font-medium text-slate-900 mt-1">
                {formatPeriod(batch.periodoInicial)} - {formatPeriod(batch.periodoFinal)}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Nº Ensaios</p>
              <p className="text-xs sm:text-[13px] font-mono tabular-nums font-semibold text-slate-900 mt-1">
                {batch.numEnsaios}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Recebido Por</p>
              <p className="text-xs sm:text-[13px] font-medium text-slate-900 uppercase mt-1 truncate">
                {batch.recebidoPor || '-'}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Recebido Em</p>
              <p className="text-xs sm:text-[13px] font-mono tabular-nums font-medium text-slate-900 mt-1">
                {formatDate(batch.recebidoEm)}
              </p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                Limite PAC (10d+7d): <strong className="font-semibold text-slate-700">{pacDelivery.maxDeadlineDate ? format(pacDelivery.maxDeadlineDate, 'dd/MM/yyyy') : '-'}</strong>
              </p>
            </div>
          </div>
        </div>

        {/* Right Side: Interactive Click-to-Edit LIDO & INFORMADO Step Boxes */}
        <div className="lg:w-72 flex flex-col sm:flex-row lg:flex-col justify-center gap-2.5 border-t lg:border-t-0 lg:border-l border-slate-200/80 pt-3.5 lg:pt-0 lg:pl-6 shrink-0">
          <WorkflowStep
            label="LIDO"
            user={batch.lidoPor}
            date={batch.lidoEm}
            canEdit={canEdit}
            onClick={() => (onEditStep ? onEditStep('lido') : onEdit?.())}
          />
          <WorkflowStep
            label="INFORMADO"
            user={batch.conferidoPor}
            date={batch.conferidoEm}
            canEdit={canEdit}
            onClick={() => (onEditStep ? onEditStep('informado') : onEdit?.())}
          />
        </div>
      </div>
    </div>
  );
}

function WorkflowStep({ label, user, date, canEdit = true, onClick }: { label: string, user?: string, date?: any, canEdit?: boolean, onClick?: () => void }) {
  const isDone = !!user && user.trim() !== '';
  const safeDate = toSafeDate(date);
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group w-full min-h-[52px] flex items-center gap-3 px-3.5 py-2.5 rounded-2xl border text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/30",
        isDone
          ? "bg-emerald-50/70 border-emerald-200/80 hover:border-emerald-400 hover:bg-emerald-50"
          : "bg-slate-50/90 border-slate-200/80 hover:border-[#0F4C5C]/40 hover:bg-[#ECF6F8]/50"
      )}
      title={canEdit ? `Clique para preencher ou editar "${label}"` : `Clique para visualizar detalhes de "${label}"`}
    >
      <div className={cn(
        "w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors",
        isDone
          ? "bg-emerald-600 text-white"
          : "bg-slate-200/90 text-slate-600 group-hover:bg-[#0F4C5C]/15 group-hover:text-[#0F4C5C]"
      )}>
        {isDone ? <Check size={14} strokeWidth={2.5} /> : <div className="w-2 h-2 rounded-full bg-current" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 leading-none">{label}</p>
        <p className={cn(
          "text-xs sm:text-[13px] truncate mt-1 leading-tight",
          isDone ? "text-slate-900 font-semibold" : "text-slate-600 font-medium group-hover:text-[#0F4C5C]"
        )}>
          {isDone ? (safeDate ? `${user} · ${format(safeDate, "dd/MM/yy")}` : user) : 'Pendente'}
        </p>
      </div>
      {canEdit && (
        <Edit3
          size={13}
          className="shrink-0 text-slate-300 opacity-0 group-hover:opacity-100 group-hover:text-[#0F4C5C] transition-all"
        />
      )}
    </button>
  );
}

function SearchableSelect({ label, value, options, onChange, placeholder, required }: any) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const filteredOptions = useMemo(() => {
    return options.filter((opt: any) => 
      opt.name.toLowerCase().includes(search.toLowerCase())
    );
  }, [options, search]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="space-y-1.5 relative" ref={containerRef}>
      <label className="text-xs font-semibold text-slate-600">{label}</label>
      <div 
        className="relative cursor-pointer"
        onClick={() => setIsOpen(!isOpen)}
      >
        <div className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-lg focus-within:bg-white focus-within:border-[#0F4C5C] focus-within:ring-2 focus-within:ring-[#0F4C5C]/20 flex items-center justify-between transition-colors">
          <span className={cn("text-sm", value ? "text-slate-900" : "text-slate-400")}>
            {value || placeholder}
          </span>
          <ChevronDown size={16} className={cn("text-slate-400 transition-transform", isOpen && "rotate-180")} />
        </div>
      </div>

      {isOpen && (
        <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
          <div className="p-2 border-b border-slate-200 sticky top-0 bg-white">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
              <input 
                type="text"
                autoFocus
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-sm text-slate-900 focus:bg-white focus:border-[#0F4C5C] focus:outline-none"
                placeholder="Buscar..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          </div>
          <div className="max-h-60 overflow-y-auto">
            {filteredOptions.length > 0 ? (
              filteredOptions.map((opt: any) => (
                <div 
                  key={opt.id}
                  className={cn(
                    "px-3.5 py-2 text-sm hover:bg-slate-50 cursor-pointer transition-colors text-slate-700",
                    value === opt.name && "bg-[#ECF6F8] font-semibold text-[#0F4C5C]"
                  )}
                  onClick={() => {
                    onChange(opt.name);
                    setIsOpen(false);
                    setSearch('');
                  }}
                >
                  {opt.name}
                </div>
              ))
            ) : (
              <div className="px-3.5 py-3 text-xs text-slate-400">
                Nenhum resultado encontrado
              </div>
            )}
          </div>
        </div>
      )}
      <input type="hidden" required={required} value={value} />
    </div>
  );
}

function BatchModal({ isOpen, onClose, batch, focusStep = null, pacs, collaborators, statuses, nonConformitiesConfigs, nonConformityRecords = [], setNonConformityRecords, ncRecordsLoaded = false, handleFirestoreError, isLocalMode, onSaveLocalBatch }: any) {
  const [localError, setLocalError] = useState<string | null>(null);
  const [highlightedStep, setHighlightedStep] = useState<'lido' | 'informado' | null>(focusStep);
  const lidoBoxRef = useRef<HTMLDivElement | null>(null);
  const informadoBoxRef = useRef<HTMLDivElement | null>(null);
  const lidoSelectRef = useRef<HTMLSelectElement | null>(null);
  const informadoSelectRef = useRef<HTMLSelectElement | null>(null);

  useEffect(() => {
    if (!isOpen || !focusStep) return;
    setHighlightedStep(focusStep);
    const scrollTimer = window.setTimeout(() => {
      const targetBox = focusStep === 'lido' ? lidoBoxRef.current : informadoBoxRef.current;
      const targetSelect = focusStep === 'lido' ? lidoSelectRef.current : informadoSelectRef.current;
      targetBox?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      targetSelect?.focus();
    }, 120);
    const clearTimer = window.setTimeout(() => {
      setHighlightedStep(null);
    }, 2400);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [isOpen, focusStep]);
  const initialPInicialStr = toSafeDate(batch?.periodoInicial) ? format(toSafeDate(batch.periodoInicial)!, "yyyy-MM-dd") : '';
  const initialRecebidoStr = toSafeDate(batch?.recebidoEm) ? format(toSafeDate(batch.recebidoEm)!, "yyyy-MM-dd") : (batch ? '' : format(new Date(), "yyyy-MM-dd"));
  const initialEval = evaluatePacDeliveryDeadline(
    initialPInicialStr ? parseLocalDate(initialPInicialStr) : null,
    initialRecebidoStr ? parseLocalDate(initialRecebidoStr) : null,
    batch?.ensaioForaDoPrazo
  );

  const [formData, setFormData] = useState({
    pac: batch?.pac || '',
    periodoInicial: initialPInicialStr,
    periodoFinal: toSafeDate(batch?.periodoFinal) ? format(toSafeDate(batch.periodoFinal)!, "yyyy-MM-dd") : '',
    numEnsaios: batch?.numEnsaios || 0,
    status: batch?.status || 'ABERTO', // Default to ABERTO
    recebidoPor: batch?.recebidoPor || '',
    recebidoEmDate: initialRecebidoStr,
    lidoPor: batch?.lidoPor || '',
    lidoEmDate: toSafeDate(batch?.lidoEm) ? format(toSafeDate(batch.lidoEm)!, "yyyy-MM-dd") : '',
    conferidoPor: batch?.conferidoPor || '',
    conferidoEmDate: toSafeDate(batch?.conferidoEm) ? format(toSafeDate(batch.conferidoEm)!, "yyyy-MM-dd") : '',
    ensaioForaDoPrazo: initialEval.isLate,
  });

  // Live calculation of the 10d + 7d Correios = 17d PAC delivery deadline in BatchModal
  const modalDeadlineEval = useMemo(() => {
    const pDate = formData.periodoInicial ? parseLocalDate(formData.periodoInicial) : null;
    const rDate = formData.recebidoEmDate ? parseLocalDate(formData.recebidoEmDate) : null;
    return evaluatePacDeliveryDeadline(pDate, rDate, formData.ensaioForaDoPrazo);
  }, [formData.periodoInicial, formData.recebidoEmDate, formData.ensaioForaDoPrazo]);

  // Non-conformity specific states within BatchModal
  const [activeSubView, setActiveSubView] = useState<'main' | 'addNonConformity'>('main');
  const [localNonConformities, setLocalNonConformities] = useState<any[]>([]);
  const [nonConformityItems, setNonConformityItems] = useState<{ plate: string; reasonId: string }[]>([
    { plate: '', reasonId: '' }
  ]);
  const [subError, setSubError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const ncTouchedRef = useRef(false);
  const initialNcSignatureRef = useRef<string>('[]');

  const serializeNcList = (list: any[]) =>
    JSON.stringify(
      (list || []).map((item: any) => ({
        nao_conformidade_id: item.nao_conformidade_id || '',
        placas: Array.isArray(item.placas) ? item.placas : []
      }))
    );

  // Read initial non-conformities from embedded batch data or cache; only query Firestore for a single legacy batch lacking embedded NCs
  useEffect(() => {
    if (!isOpen || ncTouchedRef.current) return;
    let cancelled = false;

    const mapNcList = (source: any[]) =>
      source.map((data: any) => {
        const reason = nonConformitiesConfigs?.find((c: any) => c.id === data.nao_conformidade_id);
        return {
          id: data.id,
          nao_conformidade_id: data.nao_conformidade_id,
          nao_conformidade_name: reason ? reason.name : (data.nao_conformidade_name || 'Outro'),
          placas: data.placas || []
        };
      });

    if (isLocalMode) {
      const initial = batch?.nonConformities || [];
      setLocalNonConformities(initial);
      initialNcSignatureRef.current = serializeNcList(initial);
    } else if (batch) {
      const matching = (nonConformityRecords || []).filter(
        (nc: any) => nc.recebimento_lote_id === batch.id
      );

      if (matching.length > 0 || ncRecordsLoaded || Array.isArray(batch.nonConformities)) {
        const source = matching.length > 0 || ncRecordsLoaded ? matching : (batch.nonConformities || []);
        const list = mapNcList(source);
        setLocalNonConformities(list);
        initialNcSignatureRef.current = serializeNcList(list);
      } else {
        // Legacy batch without embedded nonConformities array: fetch ONLY this batch's NC docs (not the full 3,000-doc collection)
        const fetchBatchNcs = async () => {
          try {
            const snap = await getDocs(
              query(collection(db, 'lote_nao_conformidades'), where('recebimento_lote_id', '==', batch.id))
            );
            if (cancelled || ncTouchedRef.current) return;
            const fetched = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            const list = mapNcList(fetched);
            setLocalNonConformities(list);
            initialNcSignatureRef.current = serializeNcList(list);
          } catch (err) {
            console.warn('Falha ao carregar não-conformidades legadas do lote:', err);
          }
        };
        fetchBatchNcs();
      }
    } else {
      setLocalNonConformities([]);
      initialNcSignatureRef.current = '[]';
    }

    return () => {
      cancelled = true;
    };
  }, [batch?.id, isOpen, isLocalMode, nonConformityRecords, ncRecordsLoaded]);

  const handleIncludeClick = () => {
    if (!formData.pac) {
      setLocalError("Por favor, selecione um PAC antes de registrar uma não-conformidade.");
      return;
    }
    setNonConformityItems([{ plate: '', reasonId: '' }]);
    setSubError(null);
    setActiveSubView('addNonConformity');
  };

  const handleAddNonConformityItem = () => {
    setNonConformityItems([...nonConformityItems, { plate: '', reasonId: '' }]);
  };

  const handleNonConformityItemChange = (index: number, field: 'plate' | 'reasonId', val: string) => {
    const updated = [...nonConformityItems];
    updated[index] = {
      ...updated[index],
      [field]: field === 'plate' ? val.toUpperCase() : val
    };
    setNonConformityItems(updated);
  };

  const handleRemoveNonConformityItem = (index: number) => {
    setNonConformityItems(nonConformityItems.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);

    // Auto-status logic: if "Informado" field is filled, status becomes FINALIZADO automatically. If not, fallback to default status
    const hasInformado = formData.conferidoPor && formData.conferidoPor.trim() !== '';
    let finalStatus = formData.status;
    if (hasInformado) {
      finalStatus = 'FINALIZADO';
    } else {
      if (finalStatus === 'FINALIZADO') {
        finalStatus = 'ABERTO';
      }
    }

    try {
      const getTimestampFromDate = (date: Date) => {
        return isLocalMode ? LocalTimestamp.fromDate(date) : Timestamp.fromDate(date);
      };
      
      const getTimestampNow = () => {
        return isLocalMode ? LocalTimestamp.now() : Timestamp.now();
      };

      let normPac = formData.pac ? formData.pac.trim() : '';
      if (normPac.toUpperCase() === 'CALIXTO' || normPac.toUpperCase() === 'PAC CALIXTO' || (normPac.toUpperCase().includes('CALIXTO') && !normPac.toUpperCase().includes('JOSÉ') && !normPac.toUpperCase().includes('JOSE'))) {
        normPac = 'JOSÉ CALIXTO';
      }

      // Compute exact insertion timestamp for each production activity:
      // When a collaborator name is inserted or changed, its date is recorded.
      // If dates differ between fields, each field preserves its respective insertion date.
      const computeActivityTimestamp = (
        collabName: string,
        dateStr: string,
        existingCollabName: string | undefined,
        existingTimestamp: any
      ) => {
        const cleanName = (collabName || '').trim();
        if (!cleanName) return null;

        if (dateStr) {
          if (existingTimestamp && cleanName === (existingCollabName || '').trim()) {
            try {
              const existingDate = existingTimestamp.toDate ? existingTimestamp.toDate() : new Date(existingTimestamp.seconds * 1000);
              const existingDateStr = format(existingDate, "yyyy-MM-dd");
              if (existingDateStr === dateStr) {
                return existingTimestamp;
              }
            } catch {
              // fallback
            }
          }
          return getTimestampFromDate(parseLocalDate(dateStr));
        }

        if (cleanName === (existingCollabName || '').trim() && existingTimestamp) {
          return existingTimestamp;
        }

        return getTimestampNow();
      };

      const finalRecebidoEm = computeActivityTimestamp(
        formData.recebidoPor,
        formData.recebidoEmDate,
        batch?.recebidoPor,
        batch?.recebidoEm
      );

      const finalLidoEm = computeActivityTimestamp(
        formData.lidoPor,
        formData.lidoEmDate,
        batch?.lidoPor,
        batch?.lidoEm
      );

      const finalConferidoEm = computeActivityTimestamp(
        formData.conferidoPor,
        formData.conferidoEmDate,
        batch?.conferidoPor,
        batch?.conferidoEm
      );

      const { recebidoEmDate, lidoEmDate, conferidoEmDate, ...cleanFormData } = formData;

      const data = {
        ...cleanFormData,
        pac: normPac,
        status: finalStatus,
        numEnsaios: Number(formData.numEnsaios),
        periodoInicial: getTimestampFromDate(parseLocalDate(formData.periodoInicial)),
        periodoFinal: getTimestampFromDate(parseLocalDate(formData.periodoFinal)),
        recebidoEm: finalRecebidoEm || (batch?.recebidoEm || getTimestampNow()),
        lidoEm: finalLidoEm,
        conferidoEm: finalConferidoEm,
      };

      if (isLocalMode) {
        onSaveLocalBatch(data, localNonConformities);
        onClose();
        return;
      }

      let batchId = '';
      if (batch) {
        batchId = batch.id;
        await updateDoc(doc(db, 'batches', batch.id), {
          ...data,
          nonConformities: localNonConformities
        });
      } else {
        const docRef = await addDoc(collection(db, 'batches'), {
          ...data,
          nonConformities: localNonConformities
        });
        batchId = docRef.id;
      }

      // Only sync lote_nao_conformidades when NCs actually changed or PAC changed on a batch that has NCs
      const currentNcSignature = serializeNcList(localNonConformities);
      const ncChanged = currentNcSignature !== initialNcSignatureRef.current;
      const pacChanged = !!batch && (batch.pac || '') !== data.pac;
      const shouldSyncNCs = (!batch && localNonConformities.length > 0) || (!!batch && (ncChanged || (pacChanged && localNonConformities.length > 0)));

      if (shouldSyncNCs) {
        let existingDocs: any[] = [];
        if (batch) {
          if (ncRecordsLoaded) {
            existingDocs = (nonConformityRecords || []).filter(
              (nc: any) => nc.recebimento_lote_id === batchId
            );
          } else {
            const q = query(
              collection(db, 'lote_nao_conformidades'),
              where('recebimento_lote_id', '==', batchId)
            );
            const snapshot = await getDocs(q);
            existingDocs = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
          }
        }

        // Diff-based sync: preserve unchanged docs, update modified ones in place, only delete removed & create genuinely new
        const existingById = new Map<string, any>();
        existingDocs.forEach((docItem: any) => {
          if (docItem?.id) existingById.set(docItem.id, docItem);
        });

        const ncWriteBatch = writeBatch(db);
        const keptIds = new Set<string>();
        const finalRecordsForBatch: any[] = [];
        let hasWriteOps = false;

        const samePlacas = (a: any, b: any) =>
          JSON.stringify(Array.isArray(a) ? a : []) === JSON.stringify(Array.isArray(b) ? b : []);

        localNonConformities.forEach((item: any) => {
          const desiredPayload = {
            recebimento_lote_id: batchId,
            nao_conformidade_id: item.nao_conformidade_id,
            pac_id: data.pac,
            placas: Array.isArray(item.placas) ? item.placas : []
          };

          const existingMatch = item.id && existingById.has(item.id) ? existingById.get(item.id) : null;

          if (existingMatch) {
            keptIds.add(existingMatch.id);
            const isIdentical =
              existingMatch.nao_conformidade_id === desiredPayload.nao_conformidade_id &&
              existingMatch.pac_id === desiredPayload.pac_id &&
              samePlacas(existingMatch.placas, desiredPayload.placas);

            if (!isIdentical) {
              ncWriteBatch.update(doc(db, 'lote_nao_conformidades', existingMatch.id), desiredPayload);
              hasWriteOps = true;
            }
            finalRecordsForBatch.push({ id: existingMatch.id, ...desiredPayload });
          } else {
            const newDocRef = doc(collection(db, 'lote_nao_conformidades'));
            ncWriteBatch.set(newDocRef, desiredPayload);
            hasWriteOps = true;
            finalRecordsForBatch.push({ id: newDocRef.id, ...desiredPayload });
          }
        });

        existingDocs.forEach((existingDoc: any) => {
          if (existingDoc?.id && !keptIds.has(existingDoc.id)) {
            ncWriteBatch.delete(doc(db, 'lote_nao_conformidades', existingDoc.id));
            hasWriteOps = true;
          }
        });

        if (hasWriteOps) {
          await ncWriteBatch.commit();
        }

        if (setNonConformityRecords) {
          setNonConformityRecords((prev: any[]) => [
            ...prev.filter((nc: any) => nc.recebimento_lote_id !== batchId),
            ...finalRecordsForBatch
          ]);
        }
      }

      onClose();
    } catch (err) {
      submittingRef.current = false;
      setIsSubmitting(false);
      handleFirestoreError(err, batch ? OperationType.UPDATE : OperationType.CREATE, 'batches');
    }
  };

  if (activeSubView === 'addNonConformity') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
        <div className="bg-white w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-xl shadow-2xl overflow-hidden animate-in zoom-in duration-200">
          <div className="p-4 sm:p-6 border-b border-slate-200 flex items-center justify-between shrink-0">
            <h2 className="text-lg sm:text-2xl font-display font-bold tracking-tight text-[#0F4C5C]">Cadastrar Não-Conformidade</h2>
            <button 
              type="button"
              onClick={() => setActiveSubView('main')} 
              className="min-h-[40px] min-w-[40px] flex items-center justify-center hover:bg-slate-100 rounded-full cursor-pointer"
              aria-label="Fechar"
            >
              <X size={22} />
            </button>
          </div>
          
          <div className="p-4 sm:p-6 space-y-5 flex-1 overflow-y-auto">
            {subError && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertCircle size={18} />
                  <p className="text-sm">{subError}</p>
                </div>
                <button type="button" onClick={() => setSubError(null)}><X size={18} /></button>
              </div>
            )}

            <div className="space-y-4">
              <label className="text-xs font-bold uppercase text-[#0F4C5C]">Placas e Seus Motivos Relacionados</label>
              
              <div className="space-y-4">
                {nonConformityItems.map((item, index) => (
                  <div key={index} className="flex flex-col sm:flex-row gap-3 p-4 bg-slate-50/50 rounded-2xl border border-slate-200 relative">
                    <div className="flex-1 space-y-1">
                      <label className="text-[10px] font-bold uppercase text-slate-500">Placa Afetada</label>
                      <input
                        type="text"
                        required
                        placeholder="Ex: ABC1234"
                        className="w-full p-3 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-[#0F4C5C]/20 font-mono text-sm uppercase"
                        value={item.plate}
                        onChange={e => handleNonConformityItemChange(index, 'plate', e.target.value)}
                        style={{ textTransform: 'uppercase' }}
                      />
                    </div>
                    
                    <div className="flex-[2] space-y-1">
                      <label className="text-[10px] font-bold uppercase text-slate-500">Motivo de Não-Conformidade</label>
                      <select
                        required
                        className="w-full p-3 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-[#0F4C5C]/20 text-sm"
                        value={item.reasonId}
                        onChange={e => handleNonConformityItemChange(index, 'reasonId', e.target.value)}
                      >
                        <option value="">Selecionar não-conformidade</option>
                        {nonConformitiesConfigs.map((nc: any) => (
                          <option key={nc.id} value={nc.id}>
                            {nc.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {nonConformityItems.length > 1 && (
                      <div className="flex items-end justify-end">
                        <button
                          type="button"
                          onClick={() => handleRemoveNonConformityItem(index)}
                          className="p-3 text-red-500 hover:bg-red-50 rounded-xl transition-colors self-end"
                          title="Remover placa e motivo"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              
              <button
                type="button"
                onClick={handleAddNonConformityItem}
                className="text-[#0F4C5C] text-sm font-bold flex items-center gap-1 hover:underline mt-2"
              >
                <Plus size={16} />
                Adicionar Outra Placa / Motivo
              </button>
            </div>

            <div className="pt-6 flex gap-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setActiveSubView('main')}
                className="flex-1 px-6 py-3 rounded-2xl font-medium border border-slate-200 hover:bg-slate-50 transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const incompleteRow = nonConformityItems.find(item => {
                    const p = item.plate.trim();
                    const r = item.reasonId;
                    return (p !== '' && r === '') || (p === '' && r !== '');
                  });
                  if (incompleteRow) {
                    setSubError("Por favor, preencha a placa e escolha o motivo para todos os itens cadastrados.");
                    return;
                  }

                  const validItems = nonConformityItems.filter(item => item.plate.trim() !== '' && item.reasonId !== '');
                  if (validItems.length === 0) {
                    setSubError("Por favor, informe pelo menos uma placa com seu motivo.");
                    return;
                  }

                  const newNCObjects = validItems.map(item => {
                    const reason = nonConformitiesConfigs.find((c: any) => c.id === item.reasonId);
                    return {
                      id: 'nc-' + Date.now() + '-' + Math.random().toString(36).substring(2, 9),
                      nao_conformidade_id: item.reasonId,
                      nao_conformidade_name: reason ? reason.name : 'Outro',
                      placas: [item.plate.trim().toUpperCase()]
                    };
                  });

                  ncTouchedRef.current = true;
                  setLocalNonConformities([...localNonConformities, ...newNCObjects]);
                  setActiveSubView('main');
                }}
                className="flex-1 px-6 py-3 bg-[#0F4C5C] text-white rounded-2xl font-medium hover:bg-[#0B3B48] transition-all"
              >
                Salvar Não-Conformidade
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-xl shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200">
        <div className="p-4 sm:p-6 border-b border-slate-200 flex items-center justify-between shrink-0">
          <h2 className="text-lg sm:text-2xl font-display font-bold tracking-tight">{batch ? 'Editar Lote' : 'Receber Novo Lote'}</h2>
          <button type="button" onClick={onClose} className="min-h-[40px] min-w-[40px] flex items-center justify-center hover:bg-slate-100 rounded-full cursor-pointer" aria-label="Fechar"><X size={22} /></button>
        </div>
        
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-5 sm:space-y-6 flex-1 overflow-y-auto">
          {localError && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertCircle size={18} />
                <p className="text-sm">{localError}</p>
              </div>
              <button type="button" onClick={() => setLocalError(null)}><X size={18} /></button>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <SearchableSelect 
              label="PAC"
              value={formData.pac}
              options={pacs}
              onChange={(val: string) => setFormData({...formData, pac: val})}
              placeholder="Selecionar PAC"
              required
            />

            <div className="space-y-2">
              <label className="text-xs font-bold uppercase text-[#0F4C5C]">Status</label>
              <select 
                required
                className="w-full p-3 bg-slate-50 border-none rounded-xl focus:ring-2 focus:ring-[#0F4C5C]/20"
                value={formData.status}
                onChange={e => setFormData({...formData, status: e.target.value})}
              >
                <option value="">Selecionar Status</option>
                {statuses.map((s: any) => <option key={s.id} value={s.name}>{s.name}</option>)}
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold uppercase text-[#0F4C5C]">Período Inicial</label>
              <input 
                type="date" required
                className="w-full p-3 bg-slate-50 border-none rounded-xl focus:ring-2 focus:ring-[#0F4C5C]/20"
                value={formData.periodoInicial}
                onChange={e => {
                  const newPInicial = e.target.value;
                  const pDate = newPInicial ? parseLocalDate(newPInicial) : null;
                  const rDate = formData.recebidoEmDate ? parseLocalDate(formData.recebidoEmDate) : null;
                  const evalResult = evaluatePacDeliveryDeadline(pDate, rDate, undefined);
                  setFormData(prev => ({
                    ...prev,
                    periodoInicial: newPInicial,
                    ensaioForaDoPrazo: (pDate && rDate) ? evalResult.isOver17Days : prev.ensaioForaDoPrazo
                  }));
                }}
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold uppercase text-[#0F4C5C]">Período Final</label>
              <input 
                type="date" required
                className="w-full p-3 bg-slate-50 border-none rounded-xl focus:ring-2 focus:ring-[#0F4C5C]/20"
                value={formData.periodoFinal}
                onChange={e => setFormData({...formData, periodoFinal: e.target.value})}
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold uppercase text-[#0F4C5C]">Nº de Ensaios</label>
              <input 
                type="number" required
                className="w-full p-3 bg-slate-50 border-none rounded-xl focus:ring-2 focus:ring-[#0F4C5C]/20"
                value={formData.numEnsaios}
                onChange={e => setFormData({...formData, numEnsaios: Number(e.target.value)})}
              />
            </div>
          </div>

          <div className="pt-6 border-t border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <h4 className="text-sm font-bold uppercase text-[#0F4C5C] opacity-50">Produção</h4>
              <span className="text-[10px] text-gray-500 font-medium">
                Datas de inserção individuais para apuração de produtividade
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Recebido Por */}
              <div className="p-3 bg-[#fbfbfa] rounded-2xl border border-slate-200 space-y-2">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold uppercase text-[#0F4C5C]">Recebido Por</label>
                    {formData.recebidoEmDate && (
                      <span className="text-[9px] font-mono text-gray-400">
                        {format(parseLocalDate(formData.recebidoEmDate), 'dd/MM/yyyy')}
                      </span>
                    )}
                  </div>
                    <select 
                    required
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-sm font-medium focus:ring-2 focus:ring-[#0F4C5C]/20"
                    value={formData.recebidoPor}
                    onChange={e => {
                      const val = e.target.value;
                      setFormData(prev => {
                        const nextRecDate = val ? (prev.recebidoEmDate || format(new Date(), "yyyy-MM-dd")) : '';
                        const pDate = prev.periodoInicial ? parseLocalDate(prev.periodoInicial) : null;
                        const rDate = nextRecDate ? parseLocalDate(nextRecDate) : null;
                        const evalResult = evaluatePacDeliveryDeadline(pDate, rDate, undefined);
                        return {
                          ...prev,
                          recebidoPor: val,
                          recebidoEmDate: nextRecDate,
                          ensaioForaDoPrazo: (pDate && rDate) ? evalResult.isOver17Days : prev.ensaioForaDoPrazo
                        };
                      });
                    }}
                  >
                    <option value="">- Selecione -</option>
                    {collaborators.map((c: any) => <option key={c.id} value={c.name}>{c.name}</option>)}
                  </select>
                </div>
                {formData.recebidoPor && (
                  <div className="space-y-1 pt-1 border-t border-gray-100">
                    <label className="text-[9px] font-bold uppercase text-gray-500">Data de Recebimento</label>
                    <input
                      type="date"
                      className="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono text-gray-700 focus:ring-1 focus:ring-[#0F4C5C]/30"
                      value={formData.recebidoEmDate}
                      onChange={e => {
                        const newRecDate = e.target.value;
                        const pDate = formData.periodoInicial ? parseLocalDate(formData.periodoInicial) : null;
                        const rDate = newRecDate ? parseLocalDate(newRecDate) : null;
                        const evalResult = evaluatePacDeliveryDeadline(pDate, rDate, undefined);
                        setFormData(prev => ({
                          ...prev,
                          recebidoEmDate: newRecDate,
                          ensaioForaDoPrazo: (pDate && rDate) ? evalResult.isOver17Days : prev.ensaioForaDoPrazo
                        }));
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Lido Por */}
              <div
                ref={lidoBoxRef}
                className={cn(
                  "p-3 rounded-2xl border space-y-2 transition-all duration-300",
                  highlightedStep === 'lido'
                    ? "bg-[#ECF6F8]/70 border-[#0F4C5C] ring-2 ring-[#0F4C5C]/25"
                    : "bg-[#fbfbfa] border-slate-200"
                )}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold uppercase text-[#0F4C5C]">Lido Por</label>
                    {formData.lidoEmDate && (
                      <span className="text-[9px] font-mono text-gray-400">
                        {format(parseLocalDate(formData.lidoEmDate), 'dd/MM/yyyy')}
                      </span>
                    )}
                  </div>
                  <select 
                    ref={lidoSelectRef}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-sm font-medium focus:ring-2 focus:ring-[#0F4C5C]/20"
                    value={formData.lidoPor}
                    onChange={e => {
                      const val = e.target.value;
                      setFormData(prev => ({
                        ...prev,
                        lidoPor: val,
                        lidoEmDate: val ? (prev.lidoEmDate || format(new Date(), "yyyy-MM-dd")) : ''
                      }));
                    }}
                  >
                    <option value="">- Selecione -</option>
                    {collaborators.map((c: any) => <option key={c.id} value={c.name}>{c.name}</option>)}
                  </select>
                </div>
                {formData.lidoPor && (
                  <div className="space-y-1 pt-1 border-t border-gray-100">
                    <label className="text-[9px] font-bold uppercase text-gray-500">Data de Leitura</label>
                    <input
                      type="date"
                      className="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono text-gray-700 focus:ring-1 focus:ring-[#0F4C5C]/30"
                      value={formData.lidoEmDate}
                      onChange={e => setFormData({ ...formData, lidoEmDate: e.target.value })}
                    />
                  </div>
                )}
              </div>

              {/* Informado Por */}
              <div
                ref={informadoBoxRef}
                className={cn(
                  "p-3 rounded-2xl border space-y-2 transition-all duration-300",
                  highlightedStep === 'informado'
                    ? "bg-[#ECF6F8]/70 border-[#0F4C5C] ring-2 ring-[#0F4C5C]/25"
                    : "bg-[#fbfbfa] border-slate-200"
                )}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold uppercase text-[#0F4C5C]">Informado Por</label>
                    {formData.conferidoEmDate && (
                      <span className="text-[9px] font-mono text-gray-400">
                        {format(parseLocalDate(formData.conferidoEmDate), 'dd/MM/yyyy')}
                      </span>
                    )}
                  </div>
                  <select 
                    ref={informadoSelectRef}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-sm font-medium focus:ring-2 focus:ring-[#0F4C5C]/20"
                    value={formData.conferidoPor}
                    onChange={e => {
                      const val = e.target.value;
                      setFormData(prev => ({
                        ...prev,
                        conferidoPor: val,
                        conferidoEmDate: val ? (prev.conferidoEmDate || format(new Date(), "yyyy-MM-dd")) : ''
                      }));
                    }}
                  >
                    <option value="">- Selecione -</option>
                    {collaborators.map((c: any) => <option key={c.id} value={c.name}>{c.name}</option>)}
                  </select>
                </div>
                {formData.conferidoPor && (
                  <div className="space-y-1 pt-1 border-t border-gray-100">
                    <label className="text-[9px] font-bold uppercase text-gray-500">Data de Informação</label>
                    <input
                      type="date"
                      className="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono text-gray-700 focus:ring-1 focus:ring-[#0F4C5C]/30"
                      value={formData.conferidoEmDate}
                      onChange={e => setFormData({ ...formData, conferidoEmDate: e.target.value })}
                    />
                  </div>
                )}
              </div>

              {/* Checkbox & Cálculo Automático: ensaio entregue fora do prazo (10d + 7d Correios + ampliações de recesso) */}
              <div className={cn(
                "col-span-full flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-2 p-3.5 rounded-2xl border border-dashed transition-colors",
                formData.ensaioForaDoPrazo && !modalDeadlineEval.isDisregardedByRecess
                  ? "bg-amber-50/70 border-amber-300"
                  : modalDeadlineEval.isDisregardedByRecess || (modalDeadlineEval.addedExtensionDays || 0) > 0
                    ? "bg-teal-50/60 border-teal-300"
                    : modalDeadlineEval.isWithinCorreiosTolerance
                      ? "bg-blue-50/50 border-blue-200"
                      : "bg-emerald-50/40 border-emerald-200"
              )}>
                <div className="flex items-start sm:items-center gap-2.5">
                  <input 
                    type="checkbox"
                    id="ensaioForaDoPrazo"
                    className="h-4 w-4 mt-0.5 sm:mt-0 rounded border-amber-300 text-amber-600 focus:ring-amber-500/30 cursor-pointer"
                    checked={formData.ensaioForaDoPrazo}
                    onChange={e => setFormData({...formData, ensaioForaDoPrazo: e.target.checked})}
                  />
                  <div>
                    <label htmlFor="ensaioForaDoPrazo" className="text-xs font-bold text-[#0F4C5C] cursor-pointer select-none block">
                      Ensaio entregue fora do prazo pelo PAC
                    </label>
                    <span className="text-[10px] text-gray-500 block mt-0.5">
                      Regra: <strong>10 dias</strong> da Data Inicial + <strong>7 dias</strong> (Correios) = <strong>17 dias</strong>
                      {(modalDeadlineEval.addedExtensionDays || 0) > 0 && (
                        <strong className="text-teal-700"> (+{modalDeadlineEval.addedExtensionDays}d ampliação de recesso/feriado = {modalDeadlineEval.effectiveMaxDays}d)</strong>
                      )}
                      {modalDeadlineEval.isDisregardedByRecess && (
                        <strong className="text-teal-700"> (Prazo desconsiderado por Recesso/Feriado ativo)</strong>
                      )}
                      .
                    </span>
                  </div>
                </div>

                {modalDeadlineEval.maxDeadlineDate && (
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end text-[11px]">
                    <span className="px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-gray-700 font-mono">
                      Limite ({modalDeadlineEval.effectiveMaxDays}d): <strong>{format(modalDeadlineEval.maxDeadlineDate, 'dd/MM/yyyy')}</strong>
                    </span>
                    {modalDeadlineEval.appliedExtensions && modalDeadlineEval.appliedExtensions.length > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-teal-100 text-teal-800 border border-teal-200 font-bold">
                        {modalDeadlineEval.appliedExtensions.map((e: any) => e.name).join(', ')}
                      </span>
                    )}
                    {modalDeadlineEval.elapsedDays !== null && (
                      <span className={cn(
                        "px-2.5 py-1 rounded-lg font-bold",
                        modalDeadlineEval.isDisregardedByRecess || (modalDeadlineEval.isExemptByCheckbox && modalDeadlineEval.isOver17Days)
                          ? "bg-teal-100 text-teal-900 border border-teal-300"
                          : modalDeadlineEval.isLate
                            ? "bg-amber-100 text-amber-900 border border-amber-300"
                            : modalDeadlineEval.isWithinCorreiosTolerance
                              ? "bg-blue-100 text-blue-800 border border-blue-200"
                              : "bg-emerald-100 text-emerald-800 border border-emerald-200"
                      )}>
                        {modalDeadlineEval.elapsedDays} dias corridos • {
                          modalDeadlineEval.isDisregardedByRecess
                            ? 'Isento (Recesso/Feriado)'
                            : (modalDeadlineEval.isExemptByCheckbox && modalDeadlineEval.isOver17Days)
                              ? 'Isento de Atraso (Checkbox Desmarcado)'
                              : modalDeadlineEval.isLate
                                ? `Fora do Prazo (+${modalDeadlineEval.daysOverLimit}d)`
                                : modalDeadlineEval.isWithinCorreiosTolerance
                                  ? 'Dentro da Tolerância (OK)'
                                  : 'No Prazo Base (≤10d)'
                        }
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold uppercase text-[#0F4C5C] opacity-50">Lote com Não-Conformidade</h4>
              <button
                type="button"
                onClick={handleIncludeClick}
                className={cn(
                  "px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1 border transition-all",
                  formData.pac
                    ? "bg-slate-50 text-[#0F4C5C] border-[#0F4C5C]/10 hover:bg-slate-200"
                    : "opacity-50 cursor-not-allowed bg-gray-50 text-gray-400 border-gray-200"
                )}
              >
                <Plus size={14} />
                INCLUIR
              </button>
            </div>

            {localNonConformities.length > 0 ? (
              <div className="border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-200">
                {localNonConformities.map((item, index) => (
                  <div key={item.id || index} className="p-4 flex justify-between items-center bg-slate-50/30 hover:bg-slate-50/50 transition-colors animate-in fade-in duration-200">
                    <div>
                      <p className="font-bold text-sm text-[#0F4C5C]">{item.nao_conformidade_name}</p>
                      <p className="text-xs text-gray-500 font-mono mt-1">
                        Placas: {item.placas.join(', ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        ncTouchedRef.current = true;
                        setLocalNonConformities(localNonConformities.filter(nc => nc.id !== item.id));
                      }}
                      className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                      title="Excluir"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-gray-400 italic">Nenhuma não-conformidade registrada para este lote.</p>
            )}
          </div>

          <div className="pt-5 flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3 border-t border-slate-200">
            <button 
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="flex-1 min-h-[44px] px-5 py-3 rounded-xl font-medium border border-slate-200 hover:bg-slate-50 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancelar
            </button>
            <button 
              type="submit"
              disabled={isSubmitting}
              className="flex-1 min-h-[44px] px-5 py-3 bg-[#0F4C5C] text-white rounded-xl font-medium hover:bg-[#0B3B48] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
            >
              {isSubmitting && <Loader2 size={16} className="animate-spin" />}
              <span>{isSubmitting ? 'Salvando...' : (batch ? 'Salvar Alterações' : 'Confirmar Recebimento')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function formatCNPJ(value: string) {
  const digits = value.replace(/\D/g, '').substring(0, 14);
  let res = digits;
  if (digits.length > 12) {
    res = `${digits.substring(0, 2)}.${digits.substring(2, 5)}.${digits.substring(5, 8)}/${digits.substring(8, 12)}-${digits.substring(12)}`;
  } else if (digits.length > 8) {
    res = `${digits.substring(0, 2)}.${digits.substring(2, 5)}.${digits.substring(5, 8)}/${digits.substring(8)}`;
  } else if (digits.length > 5) {
    res = `${digits.substring(0, 2)}.${digits.substring(2, 5)}.${digits.substring(5)}`;
  } else if (digits.length > 2) {
    res = `${digits.substring(0, 2)}.${digits.substring(2)}`;
  }
  return res;
}

function ConfigPanel({ 
  pacs, 
  collaborators, 
  statuses, 
  nonConformitiesConfigs,
  nonConformityRecords,
  notificationTypes,
  framings,
  setFramings,
  handleFirestoreError, 
  onUpdate, 
  setConfigToDelete, 
  isLocalMode, 
  batches, 
  setBatches, 
  setPacs, 
  setCollaborators, 
  setStatuses,
  setNonConformitiesConfigs,
  setNotificationTypes,
  logoUrl,
  saveLogoUrl,
  signatures,
  saveSignatures,
  configPassword,
  saveConfigPassword,
  deadlineExtensions = [],
  saveDeadlineExtensions,
  notificationRules = DEFAULT_NOTIFICATION_RULES,
  saveNotificationRules,
  productivityWeights = DEFAULT_PRODUCTIVITY_WEIGHTS,
  saveProductivityWeights,
  requestedConfigTab = null,
  onClearRequestedConfigTab,
  isConfigUnlocked,
  setIsConfigUnlocked,
  setActiveTab,
  isUserAdmin = true,
  canEditData = true,
  operatorPacOnlyMode = false,
  onOpenPacModal,
  currentUserEmail,
  onBackupRestored,
  onNeedNonConformityRecords,
  announcements = [],
  onSaveAnnouncement,
  onToggleAnnouncementActive,
  onDeleteAnnouncement,
  onPreviewAnnouncement,
  onResetDismissedBannersInBrowser,
  dismissedBannersCount = 0
}: any) {
  const [activeConfig, setActiveConfig] = useState<'pacs' | 'collabs' | 'status' | 'non_conformities' | 'notification_types' | 'notification_rules' | 'productivity_weights' | 'deadlines' | 'announcements' | 'import' | 'branding' | 'security'>('pacs');
  const [isSavingConfigAction, setIsSavingConfigAction] = useState(false);
  const configActionLockRef = useRef(false);
  const savingPreviewRef = useRef(false);
  const deletingAllRef = useRef(false);

  useEffect(() => {
    if (requestedConfigTab && !operatorPacOnlyMode) {
      setActiveConfig(requestedConfigTab);
      onClearRequestedConfigTab?.();
    }
  }, [requestedConfigTab, operatorPacOnlyMode, onClearRequestedConfigTab]);

  useEffect(() => {
    if (activeConfig === 'notification_types') {
      onNeedNonConformityRecords?.();
    }
  }, [activeConfig, onNeedNonConformityRecords]);

  const [pacSearch, setPacSearch] = useState('');
  const [newItemName, setNewItemName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');

  useEffect(() => {
    if (operatorPacOnlyMode && activeConfig !== 'pacs') {
      setActiveConfig('pacs');
    }
  }, [operatorPacOnlyMode, activeConfig]);

  // Estados para Ampliação e Suspensão de Prazos (Recessos / Feriados)
  const [extName, setExtName] = useState('');
  const [extStartDate, setExtStartDate] = useState('');
  const [extEndDate, setExtEndDate] = useState('');
  const [extMode, setExtMode] = useState<'add_days' | 'disregard'>('add_days');
  const [extCustomDays, setExtCustomDays] = useState<string>('');
  const [editingExtId, setEditingExtId] = useState<string | null>(null);
  const [extStatusMsg, setExtStatusMsg] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [isSyncingBatchDeadlines, setIsSyncingBatchDeadlines] = useState(false);

  const calculatedExtIntervalDays = useMemo(() => {
    if (!extStartDate || !extEndDate) return 0;
    const s = startOfDay(parseLocalDate(extStartDate));
    const e = startOfDay(parseLocalDate(extEndDate));
    if (isNaN(s.getTime()) || isNaN(e.getTime()) || isAfter(s, e)) return 0;
    return differenceInDays(e, s) + 1;
  }, [extStartDate, extEndDate]);

  const handleSaveDeadlineExtension = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extName.trim()) {
      setExtStatusMsg({ type: 'error', message: 'Informe um nome de controle para a ampliação/recesso (ex: Recesso Final de Ano).' });
      return;
    }
    if (!extStartDate || !extEndDate) {
      setExtStatusMsg({ type: 'error', message: 'Informe a data inicial e a data final do período.' });
      return;
    }
    const sDate = startOfDay(parseLocalDate(extStartDate));
    const eDate = startOfDay(parseLocalDate(extEndDate));
    if (isAfter(sDate, eDate)) {
      setExtStatusMsg({ type: 'error', message: 'A data inicial não pode ser posterior à data final do intervalo.' });
      return;
    }

    const intervalDays = Math.max(1, differenceInDays(eDate, sDate) + 1);
    const parsedCustom = extCustomDays.trim() !== '' ? Number(extCustomDays) : intervalDays;
    const finalCustomDays = extMode === 'add_days' ? Math.max(1, isNaN(parsedCustom) ? intervalDays : parsedCustom) : intervalDays;

    const currentList: DeadlineExtension[] = Array.isArray(deadlineExtensions) ? deadlineExtensions : [];
    let updatedList: DeadlineExtension[];

    if (editingExtId) {
      updatedList = currentList.map(item =>
        item.id === editingExtId
          ? {
              ...item,
              name: extName.trim(),
              startDate: extStartDate,
              endDate: extEndDate,
              mode: extMode,
              customDays: finalCustomDays
            }
          : item
      );
    } else {
      const newExt: DeadlineExtension = {
        id: 'ext_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
        name: extName.trim(),
        startDate: extStartDate,
        endDate: extEndDate,
        mode: extMode,
        customDays: finalCustomDays,
        active: true,
        createdAt: new Date().toISOString()
      };
      updatedList = [newExt, ...currentList];
    }

    await saveDeadlineExtensions(updatedList);
    setExtStatusMsg({
      type: 'success',
      message: editingExtId
        ? `Ampliação "${extName.trim()}" atualizada com sucesso!`
        : `Nova ampliação "${extName.trim()}" adicionada e aplicada aos cálculos de prazo!`
    });
    setEditingExtId(null);
    setExtName('');
    setExtStartDate('');
    setExtEndDate('');
    setExtMode('add_days');
    setExtCustomDays('');
  };

  const handleSyncBatchesWithExtensions = async (extsToApply: DeadlineExtension[]) => {
    if (!batches || batches.length === 0) return;
    setIsSyncingBatchDeadlines(true);
    try {
      let changedCount = 0;
      const toUpdate: Array<{ id: string; ensaioForaDoPrazo: boolean }> = [];

      const updatedLocal = batches.map((b: Batch) => {
        const evalRes = evaluatePacDeliveryDeadline(b.periodoInicial, b.recebidoEm, b.ensaioForaDoPrazo, extsToApply);
        const shouldBeLate = evalRes.isLate;
        if (Boolean(b.ensaioForaDoPrazo) !== shouldBeLate && b.periodoInicial && b.recebidoEm) {
          changedCount++;
          toUpdate.push({ id: b.id, ensaioForaDoPrazo: shouldBeLate });
          return { ...b, ensaioForaDoPrazo: shouldBeLate };
        }
        return b;
      });

      if (isLocalMode) {
        setBatches(updatedLocal);
        localStorage.setItem('lotes_batches', JSON.stringify(updatedLocal));
      } else if (toUpdate.length > 0) {
        for (let i = 0; i < toUpdate.length; i += 400) {
          const chunk = toUpdate.slice(i, i + 400);
          const batchWrite = writeBatch(db);
          chunk.forEach(u => {
            batchWrite.update(doc(db, 'batches', u.id), { ensaioForaDoPrazo: u.ensaioForaDoPrazo });
          });
          await batchWrite.commit();
        }
      }

      setExtStatusMsg({
        type: 'success',
        message: changedCount > 0
          ? `Sincronização concluída: ${changedCount} lote(s) tiveram seu indicativo de prazo atualizado no banco conforme os períodos de recesso/feriados ativos!`
          : 'Todos os lotes já estão sincronizados com as regras de prazo e ampliações ativas.'
      });
    } catch (err) {
      console.error('Erro ao sincronizar lotes com ampliações:', err);
      setExtStatusMsg({ type: 'error', message: 'Erro ao sincronizar lotes no banco de dados.' });
    } finally {
      setIsSyncingBatchDeadlines(false);
    }
  };

  // Security Tab States
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [securityStatus, setSecurityStatus] = useState<{type: 'success' | 'error', message: string} | null>(null);

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword) {
      setSecurityStatus({ type: 'error', message: 'A nova senha não pode ser vazia.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setSecurityStatus({ type: 'error', message: 'As senhas não coincidem. Certifique-se de que ambas sejam iguais.' });
      return;
    }
    try {
      await saveConfigPassword(newPassword);
      setSecurityStatus({ type: 'success', message: 'Senha de acesso alterada com sucesso!' });
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setSecurityStatus({ type: 'error', message: 'Erro ao salvar nova senha. Tente novamente.' });
    }
  };

  // PAC specific states
  const [newPacRazaoSocial, setNewPacRazaoSocial] = useState('');
  const [newPacCnpj, setNewPacCnpj] = useState('');
  const [editingPacRazaoSocial, setEditingPacRazaoSocial] = useState('');
  const [editingPacCnpj, setEditingPacCnpj] = useState('');

  // States for enquadramentos
  const [framingSearch, setFramingSearch] = useState('');
  const [newFramingNumber, setNewFramingNumber] = useState('');
  const [newFramingDescription, setNewFramingDescription] = useState('');
  const [editingFramingId, setEditingFramingId] = useState<string | null>(null);
  const [editingFramingNumber, setEditingFramingNumber] = useState('');
  const [editingFramingDescription, setEditingFramingDescription] = useState('');

  // States for linking non-conformity config to framing
  const [selectedFramingId, setSelectedFramingId] = useState('');
  const [editingConfigFramingId, setEditingConfigFramingId] = useState('');
  const [motivoSearch, setMotivoSearch] = useState('');

  // Signature Form States
  const [sigName, setSigName] = useState('');
  const [sigRole, setSigRole] = useState('');
  const [sigImage, setSigImage] = useState('');
  const [editingSigId, setEditingSigId] = useState<string | null>(null);

  // Import State
  const [importLink, setImportLink] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<{type: 'success' | 'error' | 'info', message: string} | null>(null);
  const [showDeleteAllConfirm, setShowDeleteAllConfirm] = useState(false);
  const [isDeletingAll, setIsDeletingAll] = useState(false);

  // Raw / Paste and review states
  const [pastedInput, setPastedInput] = useState('');
  const [previewItems, setPreviewItems] = useState<any[] | null>(null);
  const [isSavingPreview, setIsSavingPreview] = useState(false);

  const checkDuplicates = (itemsToImport: any[], existingBatches: any[]) => {
    const getBatchKeyString = (b: any) => {
      const pacPart = String(b.pac || '').trim().toUpperCase();
      const getTimestampDateStr = (ts: any) => {
        if (!ts) return '';
        let d: Date;
        if (ts.toDate && typeof ts.toDate === 'function') {
          d = ts.toDate();
        } else if (ts instanceof Date) {
          d = ts;
        } else if (typeof ts === 'string') {
          d = new Date(ts);
        } else if (ts.seconds) {
          d = new Date(ts.seconds * 1000);
        } else {
          d = new Date(ts);
        }
        return isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
      };
      const pi = getTimestampDateStr(b.periodoInicial);
      const pf = getTimestampDateStr(b.periodoFinal);
      return `${pacPart}__${pi}__${pf}`;
    };

    const existingKeys = new Set(existingBatches.map(b => getBatchKeyString(b)));
    const seenInternalKeys = new Map<string, string[]>();

    const itemsWithDuplicates = itemsToImport.map(item => {
      const itemId = item.id || 'preview-' + Math.random().toString(36).substring(2, 9);
      const key = getBatchKeyString(item);
      
      let isDuplicate = false;
      let duplicateType: 'database' | 'internal' | undefined = undefined;

      if (existingKeys.has(key)) {
        isDuplicate = true;
        duplicateType = 'database';
      }

      if (!seenInternalKeys.has(key)) {
        seenInternalKeys.set(key, [itemId]);
      } else {
        seenInternalKeys.get(key)!.push(itemId);
      }

      return {
        ...item,
        id: itemId,
        isDuplicate,
        duplicateType,
        key
      };
    });

    return itemsWithDuplicates.map(item => {
      const ids = seenInternalKeys.get(item.key) || [];
      if (ids.length > 1) {
        return {
          ...item,
          isDuplicate: true,
          duplicateType: item.duplicateType || 'internal'
        };
      }
      return item;
    });
  };

  const handleAutoRemoveDuplicates = () => {
    if (!previewItems) return;
    const uniqueKeys = new Set<string>();
    const cleaned: any[] = [];
    
    previewItems.forEach(item => {
      if (item.duplicateType === 'database') {
        return;
      }
      if (!uniqueKeys.has(item.key)) {
        uniqueKeys.add(item.key);
        cleaned.push({
          ...item,
          isDuplicate: false,
          duplicateType: undefined
        });
      }
    });

    setPreviewItems(cleaned);
    setImportStatus({
      type: 'success',
      message: `Duplicados removidos. ${cleaned.length} itens prontos para importação.`
    });
  };

  const formatTimestamp = (ts: any) => {
    if (!ts) return '-';
    let d: Date;
    if (ts.toDate && typeof ts.toDate === 'function') {
      d = ts.toDate();
    } else if (ts instanceof Date) {
      d = ts;
    } else if (typeof ts === 'string') {
      d = new Date(ts);
    } else if (ts.seconds) {
      d = new Date(ts.seconds * 1000);
    } else {
      d = new Date(ts);
    }
    return isNaN(d.getTime()) ? '-' : format(d, 'dd/MM/yyyy');
  };

  const handleOneDriveLink = (url: string) => {
    // Basic conversion for OneDrive links
    if (url.includes('onedrive.live.com/view.aspx')) {
      return url.replace('view.aspx', 'download.aspx');
    }
    if (url.includes('1drv.ms')) {
      // Short links are hard to convert without a proxy, but we can try adding ?download=1
      return url + (url.includes('?') ? '&' : '?') + 'download=1';
    }
    return url;
  };

  const cleanString = (val: any): string => {
    if (val === null || val === undefined) return '';
    const s = String(val).trim();
    const lower = s.toLowerCase();
    if (lower === 'null' || lower === 'undefined' || lower === '-' || lower === 'n/a' || lower === 'na') {
      return '';
    }
    return s;
  };

  const parseCSV = (buffer: ArrayBuffer): any[] => {
    let text = '';
    try {
      text = new TextDecoder('utf-8').decode(buffer);
      if (text.includes('') || text.includes('')) {
        text = new TextDecoder('windows-1252').decode(buffer);
      }
    } catch (e) {
      text = new TextDecoder('windows-1252').decode(buffer);
    }

    const lines = text.split(/\r?\n/).filter(line => line.trim() !== '');
    if (lines.length === 0) {
      throw new Error('O arquivo CSV está vazio.');
    }

    // Sniff delimiter
    const firstLine = lines[0];
    const semicolonCount = (firstLine.match(/;/g) || []).length;
    const commaCount = (firstLine.match(/,/g) || []).length;
    const delimiter = semicolonCount > commaCount ? ';' : ',';

    const parseCSVLine = (line: string, delim: string) => {
      const result: string[] = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') {
          inQuotes = !inQuotes;
        } else if (char === delim && !inQuotes) {
          result.push(current.trim());
          current = '';
        } else {
          current += char;
        }
      }
      result.push(current.trim());
      return result;
    };

    const headers = parseCSVLine(lines[0], delimiter);
    const data = lines.slice(1).map(line => {
      const values = parseCSVLine(line, delimiter);
      const row: any = {};
      headers.forEach((header, index) => {
        row[header] = values[index] !== undefined ? values[index] : '';
      });
      return row;
    });

    return data;
  };

  const processParsedDataObjects = async (data: any[]) => {
    try {
      if (data.length === 0) {
        throw new Error('Nenhum dado legível foi encontrado.');
      }

      const parsedItems: any[] = [];

      for (const row of data) {
        // Mapping columns based on user's specific headers (case-insensitive support)
        const getVal = (names: string[]) => {
          for (const name of names) {
            if (row[name] !== undefined) return row[name];
            // Also check uppercase/lowercase variations and trim spaces
            const found = Object.keys(row).find(k => k.trim().toLowerCase() === name.toLowerCase());
            if (found) return row[found];
          }
          return undefined;
        };

        const parseExcelDate = (val: any) => {
          if (!val) return null;
          
          if (val instanceof Date) {
            return isNaN(val.getTime()) ? null : Timestamp.fromDate(val);
          }

          if (typeof val === 'string') {
            const trimmed = val.trim();
            if (trimmed === '') return null;

            if (trimmed.includes('T')) {
              const d = new Date(trimmed);
              if (!isNaN(d.getTime())) return Timestamp.fromDate(d);
            }

            const datePart = trimmed.split(' ')[0];
            if (datePart.includes('/') || datePart.includes('-')) {
              const separator = datePart.includes('/') ? '/' : '-';
              const parts = datePart.split(separator);
              if (parts.length === 3) {
                const first = parseInt(parts[0], 10);
                const second = parseInt(parts[1], 10);
                const third = parseInt(parts[2], 10);
                
                if (!isNaN(first) && !isNaN(second) && !isNaN(third)) {
                  let day = first;
                  let month = second - 1;
                  let year = third;
                  
                  if (first > 1000) { // YYYY-MM-DD
                    year = first;
                    month = second - 1;
                    day = third;
                  }

                  if (year < 100) { // 2-digit year
                    year += 2000;
                  }
                  
                  const date = new Date(year, month, day);
                  if (!isNaN(date.getTime())) return Timestamp.fromDate(date);
                }
              }
            }
          }

          if (typeof val === 'number') {
            const date = new Date((val - 25569) * 86400 * 1000);
            if (!isNaN(date.getTime())) return Timestamp.fromDate(date);
          }

          const date = new Date(val);
          return isNaN(date.getTime()) ? null : Timestamp.fromDate(date);
        };

        let pac = cleanString(getVal(['PAC', 'Pacote', 'Lote', 'Identificação', 'Identificacao']));
        if (pac.toUpperCase().trim() === 'CALIXTO' || pac.toUpperCase().trim() === 'PAC CALIXTO' || (pac.toUpperCase().includes('CALIXTO') && !pac.toUpperCase().includes('JOSÉ') && !pac.toUpperCase().includes('JOSE'))) {
          pac = 'JOSÉ CALIXTO';
        }
        const periodoInicialVal = getVal(['PERÍODO INICIAL', 'Periodo Inicial', 'Data Inicial', 'Inicio', 'Início', 'Data de Inicio', 'Data de Início']);
        const periodoFinalVal = getVal(['PERÍODO FINAL', 'Periodo Final', 'Data Final', 'Fim', 'Data de Fim', 'Término', 'Termino']);
        const numEnsaios = Number(getVal(['Nº DE ENSAIOS', 'Ensaios', 'Nº Ensaios', 'Quantidade', 'Nº de Ensaios', 'Numero de Ensaios', 'Num Ensaios']) || 0);

        const statusVal = cleanString(getVal(['status', 'Status', 'Situação', 'Situacao']) || 'ABERTO');
        const recebidoPor = cleanString(getVal(['RECEBIDO POR', 'Recebido Por', 'Responsável', 'Responsavel', 'Cadastrado Por']) || 'Sistema');
        const recebidoEmVal = getVal(['recebido em', 'Recebido Em', 'Data Recebimento', 'Data de Recebimento', 'RecebidoNoDia']);
        
        const lidoPor = cleanString(getVal(['LIDO POR', 'Lido Por', 'Regularizado Por', 'Lido', 'LidoPor']));
        const lidoEmVal = getVal(['lido em', 'Lido Em', 'Regularizado Em', 'Data Regularização', 'Data Regularizacao', 'Data Lido', 'LidoEm']);
        
        const conferidoPor = cleanString(getVal(['CONFERIDO POR', 'Conferido Por', 'Fechado Por', 'Informado Por', 'Informado', 'Conferido', 'ConferidoPor', 'InformadoPor']));
        const conferidoEmVal = getVal(['conferido em', 'Conferido Em', 'Fechado Em', 'Data Fechamento', 'Informado Em', 'InformadoEm', 'ConferidoEm']);
        
        const pInicial = parseExcelDate(periodoInicialVal);
        const pFinal = parseExcelDate(periodoFinalVal);
        const rEm = parseExcelDate(recebidoEmVal);
        const lEm = parseExcelDate(lidoEmVal);
        const cEm = parseExcelDate(conferidoEmVal);

        let status = 'ABERTO';
        const rawStatus = statusVal.toUpperCase().trim();
        if (rawStatus === 'ABERTO' || rawStatus === 'EM ABERTO' || rawStatus === 'ABERTA') {
          status = 'ABERTO';
        } else if (rawStatus === 'ALERTA') {
          status = 'ALERTA';
        } else if (rawStatus === 'ATRASO') {
          status = 'ATRASO';
        } else if (rawStatus === 'EM ANDAMENTO' || rawStatus === 'ANDAMENTO') {
          status = 'EM ANDAMENTO';
        } else if (rawStatus === 'FINALIZADO' || rawStatus === 'CONCLUÍDO' || rawStatus === 'CONCLUIDO' || rawStatus === 'FINALIZADA') {
          status = 'FINALIZADO';
        } else if (rawStatus) {
          status = rawStatus;
        }

        if (conferidoPor && conferidoPor.trim() !== '') {
          status = 'FINALIZADO';
        } else if (status === 'FINALIZADO') {
          status = 'ABERTO';
        }

        const finalPInicial = pInicial || Timestamp.now();
        const finalREm = rEm || Timestamp.now();
        const importDeadlineEval = evaluatePacDeliveryDeadline(finalPInicial, finalREm, rawStatus === 'ATRASO' ? true : undefined);

        const batchData = {
          pac,
          periodoInicial: finalPInicial,
          periodoFinal: pFinal || Timestamp.now(),
          numEnsaios,
          status,
          recebidoPor,
          recebidoEm: finalREm,
          lidoPor,
          lidoEm: lEm || (lidoPor ? Timestamp.now() : null),
          conferidoPor,
          conferidoEm: cEm || (conferidoPor ? Timestamp.now() : null),
          ensaioForaDoPrazo: importDeadlineEval.isLate
        };

        if (batchData.pac) {
          parsedItems.push(batchData);
        }
      }

      if (parsedItems.length === 0) {
        throw new Error('Nenhum lote válido com coluna "PAC" foi encontrado.');
      }

      const previewWithDuplicates = checkDuplicates(parsedItems, batches);
      setPreviewItems(previewWithDuplicates);
      setImportStatus({ 
        type: 'info', 
        message: `Sucesso! Extraímos ${previewWithDuplicates.length} registros. Por favor, revise os dados e decida sobre as duplicatas abaixo antes de salvar.` 
      });
    } catch (err: any) {
      setImportStatus({ type: 'error', message: `Erro ao analisar dados: ${err.message}` });
    } finally {
      setIsImporting(false);
    }
  };

  const processExcelData = async (buffer: ArrayBuffer, isCsv = false) => {
    try {
      let data: any[] = [];
      if (isCsv) {
        data = parseCSV(buffer);
      } else {
        const workbook = read(buffer, { cellDates: true });
        
        let targetSheetName = workbook.SheetNames.find(name => 
          name.trim().toUpperCase() === 'PRODUÇÃO' || 
          name.trim().toUpperCase() === 'PRODUCAO'
        );

        if (!targetSheetName) {
          if (workbook.SheetNames.length === 1) {
            targetSheetName = workbook.SheetNames[0];
          } else {
            throw new Error('A aba "PRODUÇÃO" não foi encontrada na planilha.');
          }
        }

        const worksheet = workbook.Sheets[targetSheetName];
        data = utils.sheet_to_json(worksheet) as any[];
      }

      await processParsedDataObjects(data);
    } catch (err: any) {
      setImportStatus({ type: 'error', message: `Erro ao processar arquivo: ${err.message}` });
      setIsImporting(false);
    }
  };

  const handlePastedImport = async () => {
    if (!pastedInput.trim()) return;
    setIsImporting(true);
    setImportStatus({ type: 'info', message: 'Analisando dados colados...' });

    try {
      const lines = pastedInput.split(/\r?\n/).filter(line => line.trim() !== '');
      if (lines.length === 0) {
        throw new Error('Texto colado está vazio.');
      }

      const parsedRows = lines.map(line => {
        if (line.includes('\t')) {
          return line.split('\t');
        } else if (line.includes(';')) {
          return line.split(';');
        } else if (line.includes(',')) {
          return line.split(',');
        } else {
          const parts = line.split(/\s{2,}/);
          if (parts.length > 1) {
            return parts;
          }
          return [line];
        }
      });

      const firstLine = parsedRows[0];
      const isHeader = firstLine.some(cell => {
        const c = String(cell).toLowerCase().trim();
        return c === 'pac' || c.includes('período') || c.includes('periodo') || c.includes('ensaios') || c === 'status' || c.includes('recebido');
      });

      let headers: string[] = [];
      let rawData: string[][] = [];

      if (isHeader) {
        headers = firstLine.map(h => h.trim());
        rawData = parsedRows.slice(1);
      } else {
        headers = ['PAC', 'PERÍODO INICIAL', 'PERÍODO FINAL', 'Nº DE ENSAIOS', 'status', 'RECEBIDO POR', 'recebido em', 'LIDO POR', 'lido em', 'CONFERIDO POR', 'conferido em'];
        rawData = parsedRows;
      }

      const dataObjects = rawData.map(row => {
        const obj: any = {};
        headers.forEach((header, idx) => {
          obj[header] = row[idx] !== undefined ? row[idx].trim() : '';
        });
        return obj;
      });

      await processParsedDataObjects(dataObjects);
    } catch (err: any) {
      setImportStatus({ type: 'error', message: `Erro ao processar as células: ${err.message}` });
      setIsImporting(false);
    }
  };

  const handleSavePreview = async () => {
    if (!previewItems || previewItems.length === 0 || savingPreviewRef.current) return;
    savingPreviewRef.current = true;
    setIsSavingPreview(true);
    setImportStatus({ type: 'info', message: 'Salvando lotes no banco de dados...' });

    try {
      let importedCount = 0;
      const foundPacs = new Set<string>();
      const foundCollaborators = new Set<string>();
      const foundStatuses = new Set<string>();

      const batchesToSave = [...previewItems];
      const importedLocalBatches: any[] = [];

      const chunks: any[][] = [];
      for (let i = 0; i < batchesToSave.length; i += 400) {
        chunks.push(batchesToSave.slice(i, i + 400));
      }

      for (const chunk of chunks) {
        if (isLocalMode) {
          chunk.forEach(item => {
            const newId = 'local-imp-' + Date.now() + '-' + Math.random().toString(36).substring(2, 9);
            const { id, isDuplicate, duplicateType, key, ...cleanData } = item;
            importedLocalBatches.push({ id: newId, ...cleanData } as Batch);
            importedCount++;

            if (cleanData.pac) foundPacs.add(cleanData.pac);
            if (cleanData.recebidoPor) foundCollaborators.add(cleanData.recebidoPor);
            if (cleanData.lidoPor) foundCollaborators.add(cleanData.lidoPor);
            if (cleanData.conferidoPor) foundCollaborators.add(cleanData.conferidoPor);
            if (cleanData.status) foundStatuses.add(cleanData.status);
          });
        } else {
          const batch = writeBatch(db);
          chunk.forEach(item => {
            const { id, isDuplicate, duplicateType, key, ...cleanData } = item;
            const docRef = doc(collection(db, 'batches'));
            batch.set(docRef, { ...cleanData, createdAt: Timestamp.now() });
            importedCount++;

            if (cleanData.pac) foundPacs.add(cleanData.pac);
            if (cleanData.recebidoPor) foundCollaborators.add(cleanData.recebidoPor);
            if (cleanData.lidoPor) foundCollaborators.add(cleanData.lidoPor);
            if (cleanData.conferidoPor) foundCollaborators.add(cleanData.conferidoPor);
            if (cleanData.status) foundStatuses.add(cleanData.status);
          });
          await batch.commit().catch(err => {
            handleFirestoreError(err, OperationType.WRITE, 'batches');
          });
        }
      }

      if (isLocalMode) {
        const currentPacNames = pacs.map((p: any) => p.name.trim().toLowerCase());
        const currentCollabNames = collaborators.map((c: any) => c.name.trim().toLowerCase());
        const currentStatusNames = statuses.map((s: any) => s.name.trim().toLowerCase());

        let pacsUpdated = false;
        let collabsUpdated = false;
        let statusesUpdated = false;

        const newPacsList = [...pacs];
        const newCollabsList = [...collaborators];
        const newStatusesList = [...statuses];

        foundPacs.forEach(p => {
          if (p && !currentPacNames.includes(p.toLowerCase())) {
            newPacsList.push({ id: 'local-' + Date.now() + '-' + Math.random().toString(36).substring(2, 5), name: p });
            pacsUpdated = true;
          }
        });

        foundCollaborators.forEach(c => {
          if (c && !currentCollabNames.includes(c.toLowerCase())) {
            newCollabsList.push({ id: 'local-' + Date.now() + '-' + Math.random().toString(36).substring(2, 5), name: c });
            collabsUpdated = true;
          }
        });

        foundStatuses.forEach(s => {
          if (s && !currentStatusNames.includes(s.toLowerCase())) {
            newStatusesList.push({ id: 'local-' + Date.now() + '-' + Math.random().toString(36).substring(2, 5), name: s, color: '#6B7280' });
            statusesUpdated = true;
          }
        });

        if (pacsUpdated) {
          const sorted = newPacsList.sort((a, b) => a.name.localeCompare(b.name));
          setPacs(sorted);
          localStorage.setItem('lotes_pacs', JSON.stringify(sorted));
        }
        if (collabsUpdated) {
          const sorted = newCollabsList.sort((a, b) => a.name.localeCompare(b.name));
          setCollaborators(sorted);
          localStorage.setItem('lotes_collaborators', JSON.stringify(sorted));
        }
        if (statusesUpdated) {
          const sorted = newStatusesList.sort((a, b) => a.name.localeCompare(b.name));
          setStatuses(sorted);
          localStorage.setItem('lotes_statuses', JSON.stringify(sorted));
        }

        const finalizedLocalBatches = importedLocalBatches.map((b: any) => ({
          ...b,
          periodoInicial: parseLocalTimestamp(b.periodoInicial),
          periodoFinal: parseLocalTimestamp(b.periodoFinal),
          recebidoEm: parseLocalTimestamp(b.recebidoEm),
          lidoEm: parseLocalTimestamp(b.lidoEm),
          conferidoEm: parseLocalTimestamp(b.conferidoEm),
          createdAt: LocalTimestamp.now()
        }));
        const updated = [...finalizedLocalBatches, ...batches];
        setBatches(updated);
        localStorage.setItem('lotes_batches', JSON.stringify(updated));
      } else {
        const currentPacNames = pacs.map((p: any) => p.name.trim().toLowerCase());
        const currentCollabNames = collaborators.map((c: any) => c.name.trim().toLowerCase());
        const currentStatusNames = statuses.map((s: any) => s.name.trim().toLowerCase());

        const addedPacs: any[] = [];
        for (const p of foundPacs) {
          if (p && !currentPacNames.includes(p.toLowerCase())) {
            const ref = await addDoc(collection(db, 'pacs'), { name: p });
            addedPacs.push({ id: ref.id, name: p });
          }
        }
        if (addedPacs.length > 0) {
          setPacs((prev: any[]) => [...prev, ...addedPacs].sort((a, b) => a.name.localeCompare(b.name)));
        }

        const addedCollabs: any[] = [];
        for (const c of foundCollaborators) {
          if (c && !currentCollabNames.includes(c.toLowerCase())) {
            const ref = await addDoc(collection(db, 'collaborators'), { name: c });
            addedCollabs.push({ id: ref.id, name: c });
          }
        }
        if (addedCollabs.length > 0) {
          setCollaborators((prev: any[]) => [...prev, ...addedCollabs].sort((a, b) => a.name.localeCompare(b.name)));
        }

        const addedStatuses: any[] = [];
        for (const s of foundStatuses) {
          if (s && !currentStatusNames.includes(s.toLowerCase())) {
            const ref = await addDoc(collection(db, 'statuses'), { name: s, color: '#6B7280' });
            addedStatuses.push({ id: ref.id, name: s, color: '#6B7280' });
          }
        }
        if (addedStatuses.length > 0) {
          setStatuses((prev: any[]) => [...prev, ...addedStatuses].sort((a, b) => a.name.localeCompare(b.name)));
        }
      }

      setImportStatus({ type: 'success', message: `${importedCount} lotes importados e salvos com sucesso!` });
      setPreviewItems(null);
      setPastedInput('');
    } catch (err: any) {
      setImportStatus({ type: 'error', message: `Erro ao salvar os lotes: ${err.message}` });
    } finally {
      savingPreviewRef.current = false;
      setIsSavingPreview(false);
    }
  };

  const handleLinkImport = async () => {
    if (!importLink) return;
    setIsImporting(true);
    setImportStatus({ type: 'info', message: 'Baixando planilha...' });

    try {
      const directLink = handleOneDriveLink(importLink);
      const response = await fetch(directLink);
      if (!response.ok) throw new Error('Não foi possível baixar o arquivo. Verifique se o link é público e permite download direto.');
      
      const buffer = await response.arrayBuffer();
      const isCsv = importLink.toLowerCase().split('?')[0].split('#')[0].endsWith('.csv');
      await processExcelData(buffer, isCsv);
    } catch (err: any) {
      setImportStatus({ 
        type: 'error', 
        message: 'Erro ao baixar link. Dica: Use a opção de upload direto se o link do OneDrive estiver bloqueado por CORS.' 
      });
      setIsImporting(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    setImportStatus({ type: 'info', message: 'Lendo arquivo...' });

    try {
      const buffer = await file.arrayBuffer();
      const isCsv = file.name.toLowerCase().endsWith('.csv');
      await processExcelData(buffer, isCsv);
    } catch (err: any) {
      setImportStatus({ type: 'error', message: `Erro no upload: ${err.message}` });
      setIsImporting(false);
    }
  };

  const handleDeleteAllBatches = async () => {
    if (deletingAllRef.current) return;
    deletingAllRef.current = true;
    setIsDeletingAll(true);
    try {
      if (isLocalMode) {
        setBatches([]);
        localStorage.setItem('lotes_batches', JSON.stringify([]));
        setImportStatus({ type: 'success', message: 'Todos os lotes foram excluídos com sucesso.' });
        setShowDeleteAllConfirm(false);
        return;
      }
      const snapshot = await getDocs(collection(db, 'batches'));
      for (let i = 0; i < snapshot.docs.length; i += 400) {
        const chunk = snapshot.docs.slice(i, i + 400);
        const batch = writeBatch(db);
        chunk.forEach((docSnap) => {
          batch.delete(docSnap.ref);
        });
        await batch.commit();
      }
      setImportStatus({ type: 'success', message: 'Todos os lotes foram excluídos com sucesso.' });
      setShowDeleteAllConfirm(false);
    } catch (err: any) {
      setImportStatus({ type: 'error', message: `Erro ao excluir lotes: ${err.message}` });
    } finally {
      deletingAllRef.current = false;
      setIsDeletingAll(false);
    }
  };

  const handleAdd = async () => {
    if (!newItemName || configActionLockRef.current) return;
    configActionLockRef.current = true;
    setIsSavingConfigAction(true);
    const collectionName = 
      activeConfig === 'pacs' ? 'pacs' : 
      activeConfig === 'collabs' ? 'collaborators' : 
      activeConfig === 'status' ? 'statuses' : 
      activeConfig === 'notification_types' ? 'notification_types' : 'non_conformities_configs';
    try {
      if (isLocalMode) {
        const newItem: any = {
          id: 'local-cfg-' + Date.now() + '-' + Math.random().toString(36).substring(2, 9),
          name: newItemName
        };
        if (collectionName === 'pacs') {
          newItem.razaoSocial = newPacRazaoSocial;
          newItem.cnpj = newPacCnpj;
          const sorted = [...pacs, newItem].sort((a, b) => a.name.localeCompare(b.name));
          setPacs(sorted);
          localStorage.setItem('lotes_pacs', JSON.stringify(sorted));
        } else if (collectionName === 'collaborators') {
          const sorted = [...collaborators, newItem].sort((a, b) => a.name.localeCompare(b.name));
          setCollaborators(sorted);
          localStorage.setItem('lotes_collaborators', JSON.stringify(sorted));
        } else if (collectionName === 'statuses') {
          const sorted = [...statuses, newItem].sort((a, b) => a.name.localeCompare(b.name));
          setStatuses(sorted);
          localStorage.setItem('lotes_statuses', JSON.stringify(sorted));
        } else if (collectionName === 'notification_types') {
          const sorted = [...notificationTypes, newItem].sort((a, b) => a.name.localeCompare(b.name));
          setNotificationTypes(sorted);
          localStorage.setItem('lotes_notification_types', JSON.stringify(sorted));
        } else {
          const selectedFraming = framings.find((f: any) => f.id === selectedFramingId);
          const newItemWithFraming = {
            ...newItem,
            framingId: selectedFramingId || '',
            framingNumber: selectedFraming ? selectedFraming.number : '',
            framingDescription: selectedFraming ? selectedFraming.description : ''
          };
          const sorted = [...nonConformitiesConfigs, newItemWithFraming].sort((a, b) => a.name.localeCompare(b.name));
          setNonConformitiesConfigs(sorted);
          localStorage.setItem('lotes_non_conformities_configs', JSON.stringify(sorted));
        }
        setNewItemName('');
        setSelectedFramingId('');
        setNewPacRazaoSocial('');
        setNewPacCnpj('');
        return;
      }

      const dataToAdd: any = { name: newItemName };
      if (collectionName === 'pacs') {
        dataToAdd.razaoSocial = newPacRazaoSocial;
        dataToAdd.cnpj = newPacCnpj;
      }
      if (collectionName === 'non_conformities_configs') {
        const selectedFraming = framings.find((f: any) => f.id === selectedFramingId);
        dataToAdd.framingId = selectedFramingId || '';
        dataToAdd.framingNumber = selectedFraming ? selectedFraming.number : '';
        dataToAdd.framingDescription = selectedFraming ? selectedFraming.description : '';
      }
      const docRef = await addDoc(collection(db, collectionName), dataToAdd);
      const createdItem = { id: docRef.id, ...dataToAdd };
      if (collectionName === 'pacs') {
        setPacs((prev: any[]) => [...prev, createdItem].sort((a, b) => a.name.localeCompare(b.name)));
      } else if (collectionName === 'collaborators') {
        setCollaborators((prev: any[]) => [...prev, createdItem].sort((a, b) => a.name.localeCompare(b.name)));
      } else if (collectionName === 'statuses') {
        setStatuses((prev: any[]) => [...prev, createdItem].sort((a, b) => a.name.localeCompare(b.name)));
      } else if (collectionName === 'notification_types') {
        setNotificationTypes((prev: any[]) => [...prev, createdItem].sort((a, b) => a.name.localeCompare(b.name)));
      } else {
        setNonConformitiesConfigs((prev: any[]) => [...prev, createdItem].sort((a, b) => a.name.localeCompare(b.name)));
      }
      setNewItemName('');
      setSelectedFramingId('');
      setNewPacRazaoSocial('');
      setNewPacCnpj('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, collectionName);
    } finally {
      configActionLockRef.current = false;
      setIsSavingConfigAction(false);
    }
  };

  const handleCopyNotificationType = async (item: any) => {
    if (configActionLockRef.current) return;
    configActionLockRef.current = true;
    setIsSavingConfigAction(true);
    const copyName = `${item.name} - Cópia`;
    const templatesCopy = item.templates ? JSON.parse(JSON.stringify(item.templates)) : null;

    try {
      if (isLocalMode) {
        const copiedItem = {
          id: 'local-cfg-' + Date.now() + '-' + Math.random().toString(36).substring(2, 9),
          name: copyName,
          templates: templatesCopy
        };
        const sorted = [...notificationTypes, copiedItem].sort((a, b) => a.name.localeCompare(b.name));
        setNotificationTypes(sorted);
        localStorage.setItem('lotes_notification_types', JSON.stringify(sorted));
        return;
      }

      const docRef = await addDoc(collection(db, 'notification_types'), {
        name: copyName,
        templates: templatesCopy
      });
      setNotificationTypes((prev: any[]) =>
        [...prev, { id: docRef.id, name: copyName, templates: templatesCopy }].sort((a, b) => a.name.localeCompare(b.name))
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'notification_types');
    } finally {
      configActionLockRef.current = false;
      setIsSavingConfigAction(false);
    }
  };

  const handleDelete = (id: string) => {
    if (!isUserAdmin) return;
    const collectionName = 
      activeConfig === 'pacs' ? 'pacs' : 
      activeConfig === 'collabs' ? 'collaborators' : 
      activeConfig === 'status' ? 'statuses' : 
      activeConfig === 'notification_types' ? 'notification_types' : 'non_conformities_configs';
    setConfigToDelete({ type: collectionName, id });
  };

  const handleEdit = (item: any) => {
    setEditingId(item.id);
    setEditingValue(item.name);
    if (activeConfig === 'non_conformities') {
      setEditingConfigFramingId(item.framingId || '');
    }
    if (activeConfig === 'pacs') {
      setEditingPacRazaoSocial(item.razaoSocial || '');
      setEditingPacCnpj(item.cnpj || '');
    }
  };

  const handleSaveEdit = async () => {
    if (!editingId || !editingValue.trim() || configActionLockRef.current) return;
    configActionLockRef.current = true;
    setIsSavingConfigAction(true);
    const collectionName = 
      activeConfig === 'pacs' ? 'pacs' : 
      activeConfig === 'collabs' ? 'collaborators' : 
      activeConfig === 'status' ? 'statuses' : 
      activeConfig === 'notification_types' ? 'notification_types' : 'non_conformities_configs';
    
    let extraFields: any = undefined;
    if (collectionName === 'non_conformities_configs') {
      const selectedFraming = framings.find((f: any) => f.id === editingConfigFramingId);
      extraFields = {
        framingId: editingConfigFramingId || '',
        framingNumber: selectedFraming ? selectedFraming.number : '',
        framingDescription: selectedFraming ? selectedFraming.description : ''
      };
    }
    if (collectionName === 'pacs') {
      extraFields = {
        razaoSocial: editingPacRazaoSocial,
        cnpj: editingPacCnpj
      };
    }

    try {
      await onUpdate(collectionName, editingId, editingValue.trim(), extraFields);
      setEditingId(null);
      setEditingValue('');
      setEditingConfigFramingId('');
      setEditingPacRazaoSocial('');
      setEditingPacCnpj('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${collectionName}/${editingId}`);
    } finally {
      configActionLockRef.current = false;
      setIsSavingConfigAction(false);
    }
  };

  const handleAddFraming = async () => {
    if (!newFramingNumber.trim() || !newFramingDescription.trim() || configActionLockRef.current) return;
    configActionLockRef.current = true;
    setIsSavingConfigAction(true);
    
    try {
      if (isLocalMode) {
        const newFraming = {
          id: 'local-framing-' + Date.now() + '-' + Math.random().toString(36).substring(2, 9),
          number: newFramingNumber.trim(),
          description: newFramingDescription.trim()
        };
        const updated = [...framings, newFraming].sort((a, b) => a.number.localeCompare(b.number));
        setFramings(updated);
        localStorage.setItem('lotes_framings', JSON.stringify(updated));
        setNewFramingNumber('');
        setNewFramingDescription('');
        return;
      }
      
      const payload = {
        number: newFramingNumber.trim(),
        description: newFramingDescription.trim()
      };
      const docRef = await addDoc(collection(db, 'framings'), payload);
      setFramings((prev: any[]) =>
        [...prev, { id: docRef.id, ...payload }].sort((a, b) => (a.number || '').localeCompare(b.number || ''))
      );
      setNewFramingNumber('');
      setNewFramingDescription('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'framings');
    } finally {
      configActionLockRef.current = false;
      setIsSavingConfigAction(false);
    }
  };

  const handleStartEditFraming = (f: any) => {
    setEditingFramingId(f.id);
    setEditingFramingNumber(f.number);
    setEditingFramingDescription(f.description);
  };

  const handleSaveEditFraming = async () => {
    if (!editingFramingId || !editingFramingNumber.trim() || !editingFramingDescription.trim() || configActionLockRef.current) return;
    configActionLockRef.current = true;
    setIsSavingConfigAction(true);
    
    try {
      if (isLocalMode) {
        const updated = framings.map(f => f.id === editingFramingId ? {
          ...f,
          number: editingFramingNumber.trim(),
          description: editingFramingDescription.trim()
        } : f).sort((a, b) => a.number.localeCompare(b.number));
        
        setFramings(updated);
        localStorage.setItem('lotes_framings', JSON.stringify(updated));
        
        // Update linked values in non_conformities_configs
        const updatedNCConfigs = nonConformitiesConfigs.map((nc: any) => {
          if (nc.framingId === editingFramingId) {
            return {
              ...nc,
              framingNumber: editingFramingNumber.trim(),
              framingDescription: editingFramingDescription.trim()
            };
          }
          return nc;
        });
        setNonConformitiesConfigs(updatedNCConfigs);
        localStorage.setItem('lotes_non_conformities_configs', JSON.stringify(updatedNCConfigs));

        setEditingFramingId(null);
        setEditingFramingNumber('');
        setEditingFramingDescription('');
        return;
      }
      
      const trimmedNumber = editingFramingNumber.trim();
      const trimmedDescription = editingFramingDescription.trim();
      const batchUpdate = writeBatch(db);
      batchUpdate.update(doc(db, 'framings', editingFramingId), {
        number: trimmedNumber,
        description: trimmedDescription
      });

      const matching = nonConformitiesConfigs.filter((nc: any) => nc.framingId === editingFramingId);
      matching.forEach((m: any) => {
        batchUpdate.update(doc(db, 'non_conformities_configs', m.id), {
          framingNumber: trimmedNumber,
          framingDescription: trimmedDescription
        });
      });
      await batchUpdate.commit();

      const targetFramingId = editingFramingId;
      setFramings((prev: any[]) =>
        prev
          .map(f => f.id === targetFramingId ? { ...f, number: trimmedNumber, description: trimmedDescription } : f)
          .sort((a, b) => (a.number || '').localeCompare(b.number || ''))
      );
      if (matching.length > 0) {
        setNonConformitiesConfigs((prev: any[]) =>
          prev.map(nc =>
            nc.framingId === targetFramingId
              ? { ...nc, framingNumber: trimmedNumber, framingDescription: trimmedDescription }
              : nc
          )
        );
      }

      setEditingFramingId(null);
      setEditingFramingNumber('');
      setEditingFramingDescription('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `framings/${editingFramingId}`);
    } finally {
      configActionLockRef.current = false;
      setIsSavingConfigAction(false);
    }
  };

  const handleDeleteFraming = async (id: string) => {
    if (configActionLockRef.current) return;
    configActionLockRef.current = true;
    setIsSavingConfigAction(true);
    try {
      if (isLocalMode) {
        const updated = framings.filter(f => f.id !== id);
        setFramings(updated);
        localStorage.setItem('lotes_framings', JSON.stringify(updated));
        
        // Remove linked enquadramento from configs
        const updatedNCConfigs = nonConformitiesConfigs.map((nc: any) => {
          if (nc.framingId === id) {
            return {
              ...nc,
              framingId: '',
              framingNumber: '',
              framingDescription: ''
            };
          }
          return nc;
        });
        setNonConformitiesConfigs(updatedNCConfigs);
        localStorage.setItem('lotes_non_conformities_configs', JSON.stringify(updatedNCConfigs));
        return;
      }
      
      const batchUpdate = writeBatch(db);
      batchUpdate.delete(doc(db, 'framings', id));

      const matching = nonConformitiesConfigs.filter((nc: any) => nc.framingId === id);
      matching.forEach((m: any) => {
        batchUpdate.update(doc(db, 'non_conformities_configs', m.id), {
          framingId: '',
          framingNumber: '',
          framingDescription: ''
        });
      });
      await batchUpdate.commit();

      setFramings((prev: any[]) => prev.filter(f => f.id !== id));
      if (matching.length > 0) {
        setNonConformitiesConfigs((prev: any[]) =>
          prev.map(nc =>
            nc.framingId === id
              ? { ...nc, framingId: '', framingNumber: '', framingDescription: '' }
              : nc
          )
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `framings/${id}`);
    } finally {
      configActionLockRef.current = false;
      setIsSavingConfigAction(false);
    }
  };

  const sortedNonConformitiesConfigs = [...(nonConformitiesConfigs || [])].sort((a, b) => 
    (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' })
  );

  const sortedFramings = [...(framings || [])].sort((a, b) => {
    const numCompare = (a.number || '').localeCompare(b.number || '', 'pt-BR', { numeric: true, sensitivity: 'base' });
    if (numCompare !== 0) return numCompare;
    return (a.description || '').localeCompare(b.description || '', 'pt-BR', { sensitivity: 'base' });
  });

  const baseItems = 
    activeConfig === 'pacs' ? pacs : 
    activeConfig === 'collabs' ? collaborators : 
    activeConfig === 'status' ? statuses : 
    activeConfig === 'notification_types' ? notificationTypes : sortedNonConformitiesConfigs;

  const items = baseItems.filter((item: any) => {
    if (activeConfig === 'pacs' && pacSearch.trim() !== '') {
      const q = pacSearch.toLowerCase().trim();
      const contactMatch = Array.isArray(item.contacts) && item.contacts.some((c: any) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.role || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q)
      );
      return (item.name || '').toLowerCase().includes(q) ||
             (item.razaoSocial || '').toLowerCase().includes(q) ||
             (item.cnpj || '').toLowerCase().includes(q) ||
             contactMatch;
    }
    if (activeConfig === 'non_conformities' && motivoSearch.trim() !== '') {
      const q = motivoSearch.toLowerCase().trim();
      return (item.name || '').toLowerCase().includes(q) || 
             (item.framingNumber || '').toLowerCase().includes(q) || 
             (item.framingDescription || '').toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="bg-white rounded-xl p-4 sm:p-8 border border-slate-200">
      {operatorPacOnlyMode ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#ECF6F8] border border-[#0F4C5C]/20 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Building2 size={18} className="text-[#0F4C5C] shrink-0" />
            <div>
              <p className="text-xs font-semibold text-[#0F4C5C]">Cadastro e Contatos de PACs</p>
              <p className="text-xs text-slate-600">
                Operadores podem cadastrar e editar dados e contatos dos PACs. A exclusão de cadastros permanece restrita ao Administrador.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap gap-2 sm:gap-2.5 mb-6 sm:mb-8 -mx-1 px-1 pb-1 sm:mx-0 sm:px-0 sm:pb-0">
          <button 
            onClick={() => setActiveConfig('pacs')}
            className={cn("min-h-[40px] sm:min-h-0 px-4 py-2 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer", activeConfig === 'pacs' ? "bg-[#0F4C5C] text-white" : "bg-slate-50 text-[#0F4C5C]")}
          >
            PACs
          </button>
          <button 
            onClick={() => setActiveConfig('collabs')}
            className={cn("min-h-[40px] sm:min-h-0 px-4 py-2 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer", activeConfig === 'collabs' ? "bg-[#0F4C5C] text-white" : "bg-slate-50 text-[#0F4C5C]")}
          >
            Colaboradores
          </button>
          <button 
            onClick={() => setActiveConfig('status')}
            className={cn("min-h-[40px] sm:min-h-0 px-4 py-2 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer", activeConfig === 'status' ? "bg-[#0F4C5C] text-white" : "bg-slate-50 text-[#0F4C5C]")}
          >
            Status
          </button>
          <button 
            onClick={() => setActiveConfig('non_conformities')}
            className={cn("min-h-[40px] sm:min-h-0 px-4 py-2 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer", activeConfig === 'non_conformities' ? "bg-[#0F4C5C] text-white" : "bg-slate-50 text-[#0F4C5C]")}
          >
            Motivos de Não-Conformidade
          </button>
          <button 
            onClick={() => setActiveConfig('notification_types')}
            className={cn("min-h-[40px] sm:min-h-0 px-4 py-2 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer", activeConfig === 'notification_types' ? "bg-[#0F4C5C] text-white" : "bg-slate-50 text-[#0F4C5C]")}
          >
            Tipos de Notificações
          </button>
          <button 
            onClick={() => setActiveConfig('notification_rules')}
            className={cn("min-h-[40px] sm:min-h-0 px-4 py-2 rounded-full text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer", activeConfig === 'notification_rules' ? "bg-[#0F4C5C] text-white" : "bg-slate-50 text-[#0F4C5C]")}
          >
            <SlidersHorizontal size={16} />
            Regras de Notificação
          </button>
          <button 
            onClick={() => setActiveConfig('productivity_weights')}
            className={cn("min-h-[40px] sm:min-h-0 px-4 py-2 rounded-full text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer", activeConfig === 'productivity_weights' ? "bg-[#0F4C5C] text-white" : "bg-slate-50 text-[#0F4C5C]")}
          >
            <BarChart3 size={16} />
            Pesos de Produtividade
          </button>
          <button 
            onClick={() => setActiveConfig('deadlines')}
            className={cn("min-h-[40px] sm:min-h-0 px-4 py-2 rounded-full text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer", activeConfig === 'deadlines' ? "bg-[#0F4C5C] text-white" : "bg-slate-50 text-[#0F4C5C]")}
          >
            <Calendar size={16} />
            Prazos e Recessos
            {Array.isArray(deadlineExtensions) && deadlineExtensions.filter((e: any) => e.active !== false).length > 0 && (
              <span className={cn(
                "text-[10px] px-1.5 py-0.5 rounded-full font-extrabold",
                activeConfig === 'deadlines' ? "bg-white/20 text-white" : "bg-teal-600 text-white"
              )}>
                {deadlineExtensions.filter((e: any) => e.active !== false).length}
              </span>
            )}
          </button>
          <button 
            onClick={() => setActiveConfig('announcements')}
            className={cn("min-h-[40px] sm:min-h-0 px-4 py-2 rounded-full text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer", activeConfig === 'announcements' ? "bg-[#0F4C5C] text-white" : "bg-slate-50 text-[#0F4C5C]")}
          >
            <Megaphone size={16} />
            Avisos &amp; Banners
            {Array.isArray(announcements) && announcements.filter((a: AnnouncementBanner) => isAnnouncementCurrentlyVisible(a)).length > 0 && (
              <span className={cn(
                "text-[10px] px-1.5 py-0.5 rounded-full font-extrabold tabular-nums",
                activeConfig === 'announcements' ? "bg-white/20 text-white" : "bg-teal-600 text-white"
              )}>
                {announcements.filter((a: AnnouncementBanner) => isAnnouncementCurrentlyVisible(a)).length}
              </span>
            )}
          </button>
          <button 
            onClick={() => setActiveConfig('import')}
            className={cn("min-h-[40px] sm:min-h-0 px-4 py-2 rounded-full text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer", activeConfig === 'import' ? "bg-[#0F4C5C] text-white" : "bg-slate-50 text-[#0F4C5C]")}
          >
            <FileSpreadsheet size={16} />
            Importar
          </button>
          <button 
            onClick={() => setActiveConfig('branding')}
            className={cn("min-h-[40px] sm:min-h-0 px-4 py-2 rounded-full text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer", activeConfig === 'branding' ? "bg-[#0F4C5C] text-white" : "bg-slate-50 text-[#0F4C5C]")}
          >
            <Upload size={16} />
            Identidade Visual
          </button>
          <button 
            onClick={() => setActiveConfig('security')}
            className={cn("min-h-[40px] sm:min-h-0 px-4 py-2 rounded-full text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer", activeConfig === 'security' ? "bg-[#0F4C5C] text-white" : "bg-slate-50 text-[#0F4C5C]")}
          >
            <Lock size={16} />
            Segurança e Backup
          </button>
        </div>
      )}

      {activeConfig === 'import' ? (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
          <div className="bg-slate-50 p-6 rounded-2xl border border-dashed border-[#0F4C5C]/20">
            <h4 className="font-display font-bold tracking-tight text-lg mb-2">Importar de Planilha</h4>
              <p className="text-sm text-slate-500 mb-6">
                Carregue seus dados iniciais via link do OneDrive ou arquivo local (.xlsx, .xls, .csv).
                O sistema irá ler <strong>somente a aba nomeada como "PRODUÇÃO"</strong>.
                A planilha deve conter as colunas: <span className="font-mono font-bold">PAC, PERÍODO INICIAL, PERÍODO FINAL, Nº DE ENSAIOS, status, RECEBIDO POR, recebido em, LIDO POR, lido em, CONFERIDO POR, conferido em</span>.
                Se os campos de fluxo (Lido e Informado) estiverem preenchidos, o status será automaticamente definido como <span className="font-bold text-emerald-600">FINALIZADO</span>.
              </p>

            <div className="space-y-6">
              {/* Link Import */}
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase opacity-50">Link do OneDrive / Web</label>
                <div className="flex gap-2">
                  <input 
                    type="url" 
                    placeholder="https://onedrive.live.com/..."
                    className="flex-1 p-3 bg-white border border-slate-200 rounded-xl text-sm"
                    value={importLink}
                    onChange={e => setImportLink(e.target.value)}
                  />
                  <button 
                    onClick={handleLinkImport}
                    disabled={isImporting || !importLink}
                    className="bg-[#0F4C5C] text-white px-6 rounded-xl font-bold hover:bg-[#0B3B48] disabled:opacity-50 flex items-center gap-2"
                  >
                    {isImporting ? <Loader2 className="animate-spin" size={18} /> : <Download size={18} />}
                    Importar Link
                  </button>
                </div>
              </div>

              <div className="relative py-4">
                <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-200"></div></div>
                <div className="relative flex justify-center text-xs uppercase font-bold text-slate-400"><span className="bg-slate-50 px-2">Ou</span></div>
              </div>

              {/* File Upload */}
              <div className="flex justify-center">
                <label className="w-full cursor-pointer group">
                  <div className="flex flex-col items-center justify-center py-8 border-2 border-dashed border-slate-200 rounded-2xl group-hover:border-[#0F4C5C]/40 transition-all bg-white">
                    <Upload className="text-slate-400 group-hover:text-[#0F4C5C] mb-2 transition-colors" size={32} />
                    <span className="text-sm font-medium text-slate-500 group-hover:text-[#0F4C5C]">Clique para selecionar arquivo (.xlsx, .xls, .csv)</span>
                    <input type="file" className="hidden" accept=".xlsx,.xls,.csv" onChange={handleFileUpload} disabled={isImporting} />
                  </div>
                </label>
              </div>

              <div className="relative py-4">
                <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-200"></div></div>
                <div className="relative flex justify-center text-xs uppercase font-bold text-slate-400"><span className="bg-slate-50 px-2">Ou se preferir</span></div>
              </div>

              {/* Paste Cells Option */}
              <div className="space-y-2 bg-white p-6 rounded-2xl border border-slate-200">
                <label className="text-xs font-bold uppercase text-[#0F4C5C]">Colar Células Copiadas do Excel / Sheets</label>
                <p className="text-xs text-slate-500">
                  Selecione as células na sua planilha, copie (Ctrl+C) e cole (Ctrl+V) no campo abaixo.
                  Utilizamos as colunas parâmetros de cabeçalho: <span className="font-mono bg-gray-100 px-1 rounded text-[11px]">PAC, PERÍODO INICIAL, PERÍODO FINAL, Nº DE ENSAIOS, status, RECEBIDO POR, recebido em, LIDO POR, lido em, CONFERIDO POR, conferido em</span>.
                </p>
                <textarea
                  rows={5}
                  placeholder="Cole aqui... Exemplo:&#10;LOTE-001	01/01/2026	10/01/2026	15	ABERTO	Operador 1"
                  className="w-full p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#0F4C5C]/20 focus:outline-none"
                  value={pastedInput}
                  onChange={e => setPastedInput(e.target.value)}
                />
                <button
                  onClick={handlePastedImport}
                  disabled={isImporting || !pastedInput.trim()}
                  className="w-full bg-[#0F4C5C] text-white py-3 rounded-xl font-bold hover:bg-[#0B3B48] disabled:opacity-50 transition-all flex items-center justify-center gap-2"
                >
                  {isImporting ? <Loader2 className="animate-spin" size={18} /> : <Check size={18} />}
                  Analisar e Importar Células Coladas
                </button>
              </div>

              {/* Review and Preview Screen */}
              {previewItems && (
                <div className="bg-white rounded-2xl p-6 border border-slate-200 space-y-4 animate-in zoom-in-95 duration-200">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-200 pb-4">
                    <div>
                      <h4 className="font-display font-bold text-lg text-[#0F4C5C]">Revisão de Dados Extraídos</h4>
                      <p className="text-sm text-slate-500">
                        Lotes identificados: <span className="font-bold text-[#0F4C5C]">{previewItems.length}</span>. 
                        Duplicatas: <span className="font-bold text-red-600">{previewItems.filter(item => item.isDuplicate).length}</span>.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                      {previewItems.some(item => item.isDuplicate) && (
                        <button
                          onClick={handleAutoRemoveDuplicates}
                          className="flex-1 sm:flex-initial bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold px-3 py-2 rounded-xl transition-all flex items-center justify-center gap-1"
                          title="Filtra duplicados e mantém apenas cópias únicas não salvas"
                        >
                          <Trash2 size={14} />
                          Remover Duplicados
                        </button>
                      )}
                      <button
                        onClick={handleSavePreview}
                        disabled={isSavingPreview}
                        className="flex-1 sm:flex-initial bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2 rounded-xl transition-all flex items-center justify-center gap-1 disabled:opacity-50"
                      >
                        {isSavingPreview ? <Loader2 className="animate-spin" size={14} /> : <Check size={14} />}
                        Salvar Lotes no Banco ({previewItems.length})
                      </button>
                      <button
                        onClick={() => {
                          setPreviewItems(null);
                          setImportStatus(null);
                        }}
                        className="flex-1 sm:flex-initial bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold px-3 py-2 rounded-xl transition-all"
                      >
                        Descartar
                      </button>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="max-h-96 overflow-y-auto overflow-x-auto">
                      <table className="min-w-full divide-y divide-slate-200 text-xs text-left">
                        <thead className="bg-slate-50 text-[#0F4C5C] font-bold sticky top-0 z-10">
                          <tr>
                            <th className="p-3">PAC</th>
                            <th className="p-3">Período Inicial</th>
                            <th className="p-3">Período Final</th>
                            <th className="p-3">Ensaios</th>
                            <th className="p-3">Status</th>
                            <th className="p-3">Tipo Duplicata</th>
                            <th className="p-3 text-center">Ações</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {previewItems.map((item, index) => {
                            const rowId = item.id || `preview-row-${index}`;
                            return (
                              <tr 
                                key={rowId}
                                className={cn(
                                  "hover:bg-gray-50/50 transition-colors",
                                  item.isDuplicate ? "bg-red-50/80" : ""
                                )}
                              >
                                <td className="p-3 font-mono font-bold text-gray-800">{item.pac}</td>
                                <td className="p-3">{formatTimestamp(item.periodoInicial)}</td>
                                <td className="p-3">{formatTimestamp(item.periodoFinal)}</td>
                                <td className="p-3 font-mono">{item.numEnsaios}</td>
                                <td className="p-3">
                                  <span className="bg-gray-100 text-gray-700 px-2.5 py-0.5 rounded-full text-[10px] font-bold">
                                    {item.status}
                                  </span>
                                </td>
                                <td className="p-3">
                                  {item.isDuplicate && (
                                    <span className={cn(
                                      "px-2 py-0.5 text-[9px] rounded-full font-extrabold uppercase tracking-wide",
                                      item.duplicateType === 'database' 
                                        ? "bg-amber-100 text-amber-800 border border-amber-200" 
                                        : "bg-red-100 text-red-800 border border-red-200"
                                    )}>
                                      {item.duplicateType === 'database' ? 'Já no Banco' : 'Repetido na Planilha'}
                                    </span>
                                  )}
                                </td>
                                <td className="p-3 text-center">
                                  <button
                                    onClick={() => {
                                      const updatedList = previewItems.filter(p => p.id !== item.id);
                                      const reCheckedList = checkDuplicates(
                                        updatedList.map(({isDuplicate, duplicateType, key, ...rest}) => rest), 
                                        batches
                                      );
                                      setPreviewItems(reCheckedList);
                                    }}
                                    className="text-red-500 hover:text-red-700 p-1 hover:bg-red-50 rounded-lg transition-colors inline-block"
                                    title="Excluir esta linha para não importar"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* Danger Zone */}
              <div className="pt-8 border-t border-slate-200">
                <div className="bg-red-50 rounded-2xl p-6 border border-red-100">
                  <div className="flex items-center gap-3 mb-4">
                    <AlertCircle className="text-red-600" size={20} />
                    <h5 className="font-bold text-red-900">Zona de Perigo</h5>
                  </div>
                  <p className="text-sm text-red-700 mb-6">
                    Se a importação falhou ou você deseja recomeçar do zero, você pode excluir todos os lotes cadastrados no sistema. Esta ação é irreversível.
                  </p>
                  
                  {showDeleteAllConfirm ? (
                    <div className="flex flex-col sm:flex-row gap-3">
                      <button 
                        onClick={handleDeleteAllBatches}
                        disabled={isDeletingAll}
                        className="flex-1 bg-red-600 text-white py-3 rounded-xl font-bold hover:bg-red-700 disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        {isDeletingAll ? <Loader2 className="animate-spin" size={18} /> : <Trash2 size={18} />}
                        Sim, Excluir Tudo
                      </button>
                      <button 
                        onClick={() => setShowDeleteAllConfirm(false)}
                        disabled={isDeletingAll}
                        className="flex-1 bg-white text-[#0F4C5C] border border-slate-200 py-3 rounded-xl font-bold hover:bg-slate-50"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button 
                      onClick={() => setShowDeleteAllConfirm(true)}
                      className="w-full bg-white text-red-600 border border-red-200 py-3 rounded-xl font-bold hover:bg-red-50 transition-colors flex items-center justify-center gap-2"
                    >
                      <Trash2 size={18} />
                      Excluir Todos os Lotes
                    </button>
                  )}
                </div>
              </div>
            </div>

            {importStatus && (
              <div className={cn(
                "mt-6 p-4 rounded-xl flex items-center gap-3 animate-in zoom-in duration-200",
                importStatus.type === 'success' ? "bg-emerald-50 text-emerald-700 border border-emerald-100" : 
                importStatus.type === 'error' ? "bg-red-50 text-red-700 border border-red-100" : 
                "bg-blue-50 text-blue-700 border border-blue-100"
              )}>
                {importStatus.type === 'success' ? <CheckCircle2 size={20} /> : 
                 importStatus.type === 'error' ? <AlertCircle size={20} /> : 
                 <Loader2 className="animate-spin" size={20} />}
                <p className="text-sm font-medium">{importStatus.message}</p>
                {importStatus.type !== 'info' && (
                  <button onClick={() => setImportStatus(null)} className="ml-auto opacity-50 hover:opacity-100"><X size={16} /></button>
                )}
              </div>
            )}
          </div>
        </div>
      ) : activeConfig === 'branding' ? (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300 text-[#1e293b]">
          
          {/* Card 1: Logotipo */}
          <div className="bg-slate-50 p-6 rounded-2xl border border-dashed border-[#0F4C5C]/20 space-y-6">
            <div>
              <h4 className="font-display font-bold tracking-tight text-lg mb-1">Logotipo da Instituição</h4>
              <p className="text-sm text-slate-500">
                Faça o upload do logotipo da sua instituição (por exemplo, IPEM-PR). Esta imagem será exibida nos cabeçalhos de todos os modelos de notificação oficiais gerados pelo sistema.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
              <div className="space-y-4">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600 block">Upload do Logotipo</span>
                <div className="border border-gray-200 bg-white rounded-2xl p-6 shadow-sm flex flex-col gap-6">
                  <div className="flex flex-col items-center justify-center border-2 border-dashed border-[#0F4C5C]/30 rounded-2xl p-8 bg-gray-50 hover:bg-gray-100/50 transition-all cursor-pointer relative">
                    <Upload size={32} className="text-slate-500 mb-3" />
                    <span className="text-xs font-bold text-gray-700">Arraste a imagem da logo para cá...</span>
                    <span className="text-[10px] text-gray-400 mt-1">ou clique para selecionar do computador</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="absolute inset-0 opacity-0 cursor-pointer"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (file.size > 2 * 1024 * 1024) {
                          alert("A imagem selecionada é muito grande. Escolha uma imagem de até 2MB.");
                          return;
                        }
                        const compressed = await compressImageFile(file, 480, 200);
                        saveLogoUrl(compressed);
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600 block">Visualização do Logotipo Ativo</span>
                <div className="bg-white border border-gray-200 rounded-2xl p-8 shadow-sm flex flex-col items-center justify-center min-h-[220px]">
                  {logoUrl ? (
                    <div className="space-y-6 text-center w-full">
                      <div className="max-w-[240px] max-h-[100px] border border-gray-100 p-4 rounded-xl bg-gray-50 flex items-center justify-center mx-auto overflow-hidden">
                        <img src={logoUrl} alt="Logo Ativa" className="max-h-[80px] w-auto object-contain" referrerPolicy="no-referrer" />
                      </div>
                      <div className="space-y-2">
                        <p className="text-xs text-gray-550 font-medium">Logotipo personalizado ativo com sucesso.</p>
                        <button
                          type="button"
                          onClick={() => saveLogoUrl('')}
                          className="bg-red-50 text-red-650 hover:bg-red-100/60 font-bold text-xs py-2 px-4 rounded-xl transition-all"
                        >
                          Remover Logotipo Personalizado
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center space-y-4">
                      <div className="text-xs font-bold bg-gray-100 border border-gray-300 py-2 px-4 rounded-xl text-[#0F4C5C] inline-block font-display">
                        IPEM-PR (Texto Padrão)
                      </div>
                      <p className="text-xs text-gray-400 max-w-[240px]">Nenhum logotipo personalizado carregado. O sistema usará o texto padrão "IPEM-PR".</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Assinaturas */}
          <div className="bg-slate-50 p-6 rounded-2xl border border-dashed border-[#0F4C5C]/20 space-y-6">
            <div>
              <h4 className="font-display font-bold tracking-tight text-lg mb-1">Assinaturas Autorizadas</h4>
              <p className="text-sm text-slate-500">
                Cadastre e gerencie as assinaturas digitalizadas dos responsáveis e agentes que assinam as notificações oficiais geradas pelo sistema. Recomenda-se assinaturas com fundo transparente.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Form to Register Signature */}
              <div className="lg:col-span-5 bg-white border border-gray-200 rounded-3xl p-6 shadow-sm space-y-4">
                <h5 className="font-bold text-sm text-[#1e293b] border-b border-gray-100 pb-2 flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Upload size={16} className="text-[#0F4C5C]" />
                    {editingSigId ? "Alterar Assinatura" : "Cadastrar Assinatura"}
                  </span>
                  {editingSigId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSigId(null);
                        setSigName("");
                        setSigRole("");
                        setSigImage("");
                      }}
                      className="text-[10px] text-[#0F4C5C] hover:text-red-500 font-bold uppercase transition-colors"
                      title="Cancelar edição e voltar a cadastrar"
                    >
                      Cancelar
                    </button>
                  )}
                </h5>
                <form 
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!sigName.trim() || !sigRole.trim() || !sigImage) {
                      alert("Por favor, preencha o nome, cargo e selecione a imagem da assinatura.");
                      return;
                    }
                    const currentSigs = Array.isArray(signatures) ? signatures : [];
                    if (editingSigId) {
                      const updated = currentSigs.map((s: any) => 
                        s.id === editingSigId 
                          ? { ...s, name: sigName.trim(), role: sigRole.trim(), imageUrl: sigImage }
                          : s
                      );
                      saveSignatures(updated);
                      setEditingSigId(null);
                    } else {
                      const newSig = {
                        id: 'sig_' + Date.now(),
                        name: sigName.trim(),
                        role: sigRole.trim(),
                        imageUrl: sigImage
                      };
                      saveSignatures([...currentSigs, newSig]);
                    }
                    setSigName('');
                    setSigRole('');
                    setSigImage('');
                  }} 
                  className="space-y-4"
                >
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-gray-500 block">Nome do Signatário</label>
                    <input
                      type="text"
                      className="w-full text-xs font-semibold p-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#0F4C5C]"
                      placeholder="Ex: João da Silva"
                      value={sigName}
                      onChange={(e) => setSigName(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-gray-500 block">Cargo / Função</label>
                    <input
                      type="text"
                      className="w-full text-xs font-semibold p-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#0F4C5C]"
                      placeholder="Ex: Agente Fiscal Metrológico"
                      value={sigRole}
                      onChange={(e) => setSigRole(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-gray-500 block">Imagem da Assinatura Digitalizada</label>
                    
                    {sigImage ? (
                      <div className="space-y-3">
                        <div className="border border-dashed border-gray-200 rounded-xl bg-gray-50 p-4 flex items-center justify-center max-h-[100px] overflow-hidden">
                          <img src={sigImage} alt="Assinatura Previsualização" className="max-h-[85px] w-auto object-contain" />
                        </div>
                        <button
                          type="button"
                          onClick={() => setSigImage('')}
                          className="text-[10px] font-bold text-red-650 hover:bg-red-50 py-1.5 px-3 rounded-lg transition-colors border border-red-250 w-full"
                        >
                          Trocar Imagem
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center border border-dashed border-[#0F4C5C]/30 rounded-xl p-6 bg-gray-50 hover:bg-gray-150/40 cursor-pointer relative min-h-[110px] transition-colors">
                        <Upload size={20} className="text-slate-500 mb-1" />
                        <span className="text-[10px] font-bold text-gray-600">Fazer Upload de Assinatura</span>
                        <span className="text-[8px] text-gray-400 mt-0.5">PNG, JPG, BMP até 1MB</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="absolute inset-0 opacity-0 cursor-pointer"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            if (file.size > 1 * 1024 * 1024) {
                              alert("A imagem selecionada é muito grande. Escolha uma imagem de até 1MB.");
                              return;
                            }
                            const compressed = await compressImageFile(file, 420, 160);
                            setSigImage(compressed);
                          }}
                        />
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-[#0F4C5C] text-white hover:bg-[#0B3B48] font-bold text-xs py-2.5 px-4 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 mt-2"
                  >
                    {editingSigId ? (
                      <>
                        <Check size={14} />
                        Salvar Alterações
                      </>
                    ) : (
                      <>
                        <Plus size={14} />
                        Cadastrar Assinatura
                      </>
                    )}
                  </button>
                </form>
              </div>

              {/* List of Registered Signatures */}
              <div className="lg:col-span-7 bg-white border border-gray-200 rounded-3xl p-6 shadow-sm min-h-[380px] flex flex-col">
                <h5 className="font-bold text-sm text-[#1e293b] border-b border-gray-100 pb-2 flex justify-between items-center">
                  <span>Assinaturas Cadastradas ({signatures?.length || 0})</span>
                </h5>

                <div className="flex-1 overflow-y-auto mt-4 max-h-[400px]">
                  {Array.isArray(signatures) && signatures.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {signatures.map((sig: any) => (
                        <div key={sig.id} className="border border-gray-150 rounded-2xl p-4 bg-gray-50 flex flex-col justify-between hover:shadow-sm transition-all relative group">
                          
                          {/* Action Buttons: Edit and Delete */}
                          <div className="absolute top-2 right-2 flex gap-1 bg-white/90 rounded-lg p-0.5 shadow-sm border border-gray-200 backdrop-blur-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSigId(sig.id);
                                setSigName(sig.name);
                                setSigRole(sig.role);
                                setSigImage(sig.imageUrl || '');
                              }}
                              className="p-1 text-[#0F4C5C] hover:bg-gray-150 rounded transition-colors"
                              title="Alterar / Substituir Assinatura"
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (confirm(`Excluir a assinatura de ${sig.name}?`)) {
                                  saveSignatures((signatures || []).filter((s: any) => s.id !== sig.id));
                                  if (editingSigId === sig.id) {
                                    setEditingSigId(null);
                                    setSigName('');
                                    setSigRole('');
                                    setSigImage('');
                                  }
                                }
                              }}
                              className="p-1 text-red-500 hover:bg-red-50 rounded transition-colors"
                              title="Remover Assinatura"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>

                          {/* Signature stamp representation */}
                          <div className="flex flex-col items-center text-center mt-3 mb-1">
                            <div className="h-[60px] flex items-center justify-center mb-1">
                              <img src={sig.imageUrl} alt={sig.name} className="max-h-[55px] max-w-[150px] object-contain" referrerPolicy="no-referrer" />
                            </div>
                            <div className="w-11/12 border-t border-gray-200 pt-1.5 mt-1">
                              <h6 className="font-bold text-[11px] text-gray-800 leading-tight">{sig.name}</h6>
                              <p className="text-[9px] text-gray-400 uppercase font-mono mt-0.5 tracking-tight">{sig.role}</p>
                            </div>
                          </div>

                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-16 flex flex-col items-center justify-center h-full text-gray-400">
                      <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center text-gray-400 mb-2">
                        <Upload size={20} />
                      </div>
                      <p className="text-xs font-semibold">Nenhuma assinatura cadastrada.</p>
                      <p className="text-[10px] text-gray-400 max-w-[200px] mt-1 mx-auto text-center">Cadastre uma assinatura no formulário ao lado para utilizá-la nos documentos oficiais.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

        </div>
      ) : activeConfig === 'security' ? (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300 text-slate-900">
          <div className="bg-slate-50 p-6 rounded-2xl border border-dashed border-[#0F4C5C]/20 space-y-6">
            <div>
              <h4 className="font-display font-bold tracking-tight text-lg mb-1">Configurações de Segurança e Acesso</h4>
              <p className="text-sm text-slate-500">
                Gerencie as permissões e o controle de acesso às configurações estruturais do sistema de controle de lotes.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
              {/* Form de Alterar Senha */}
              <div className="border border-gray-200 bg-white rounded-2xl p-6 shadow-sm space-y-4">
                <h5 className="font-display font-bold text-sm uppercase tracking-wider text-[#0F4C5C] flex items-center gap-2">
                  <Lock size={16} />
                  Alterar Senha de Acesso
                </h5>
                <p className="text-xs text-gray-500 leading-relaxed">
                  Defina uma nova senha para proteger o acesso à área de configurações.
                </p>

                <form onSubmit={handleSavePassword} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Nova Senha</label>
                    <div className="relative">
                      <input 
                        type={showNewPassword ? "text" : "password"}
                        placeholder="Digite a nova senha..."
                        className="w-full bg-slate-50 hover:bg-slate-100 focus:bg-white border border-slate-200 focus:border-[#0F4C5C] focus:ring-1 focus:ring-[#0F4C5C] rounded-xl px-3 py-2.5 text-xs text-slate-900 outline-none transition-all pr-10"
                        value={newPassword}
                        onChange={e => {
                          setNewPassword(e.target.value);
                          if (securityStatus) setSecurityStatus(null);
                        }}
                      />
                      <button 
                        type="button"
                        onClick={() => setShowNewPassword(!showNewPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 rounded-full hover:bg-black/5 transition"
                      >
                        {showNewPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Confirmar Nova Senha</label>
                    <div className="relative">
                      <input 
                        type={showConfirmPassword ? "text" : "password"}
                        placeholder="Confirme a nova senha..."
                        className="w-full bg-slate-50 hover:bg-slate-100 focus:bg-white border border-slate-200 focus:border-[#0F4C5C] focus:ring-1 focus:ring-[#0F4C5C] rounded-xl px-3 py-2.5 text-xs text-slate-900 outline-none transition-all pr-10"
                        value={confirmPassword}
                        onChange={e => {
                          setConfirmPassword(e.target.value);
                          if (securityStatus) setSecurityStatus(null);
                        }}
                      />
                      <button 
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 rounded-full hover:bg-black/5 transition"
                      >
                        {showConfirmPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  {securityStatus && (
                    <div className={cn(
                      "p-3 rounded-xl flex items-center gap-2 text-xs font-medium border",
                      securityStatus.type === 'success' ? "bg-emerald-50 text-emerald-700 border-emerald-100" : "bg-rose-50 text-rose-700 border-rose-100"
                    )}>
                      {securityStatus.type === 'success' ? <Check size={16} /> : <AlertCircle size={16} />}
                      <span>{securityStatus.message}</span>
                    </div>
                  )}

                  <button 
                    type="submit"
                    className="w-full px-4 py-2.5 bg-[#0F4C5C] hover:bg-[#0B3B48] text-white font-bold text-xs rounded-xl transition-colors shadow-sm cursor-pointer"
                  >
                    Salvar Nova Senha
                  </button>
                </form>
              </div>

              {/* Revogar Permissão */}
              <div className="border border-gray-200 bg-white rounded-2xl p-6 shadow-sm space-y-4">
                <h5 className="font-display font-bold text-sm uppercase tracking-wider text-[#0F4C5C] flex items-center gap-2">
                  <Lock size={16} />
                  Controle de Sessão e Bloqueio
                </h5>
                <p className="text-xs text-gray-500 leading-relaxed">
                  Para garantir a segurança dos dados, principalmente em computadores compartilhados ou de uso coletivo, revogue a autorização atual do painel de configurações.
                </p>
                
                <div className="bg-amber-50 border border-amber-100 p-3.5 rounded-xl space-y-2">
                  <p className="text-xs text-amber-800 font-medium">
                    Sua permissão está atualmente <strong>Ativa (Desbloqueada)</strong>.
                  </p>
                  <p className="text-[10px] text-amber-700 leading-relaxed">
                    Ao revogar a permissão, o painel será bloqueado imediatamente e será obrigatório digitar a senha novamente na próxima tentativa de acesso.
                  </p>
                </div>

                <button 
                  type="button"
                  onClick={() => {
                    localStorage.removeItem('lotes_config_unlocked');
                    setIsConfigUnlocked(false);
                    setActiveTab('dashboard');
                  }}
                  className="w-full px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl transition-colors shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Lock size={14} />
                  Revogar Permissão e Bloquear Painel
                </button>
              </div>
            </div>

            {isUserAdmin && (
              <DatabaseBackupPanel
                isLocalMode={isLocalMode}
                isUserAdmin={isUserAdmin}
                currentUserEmail={currentUserEmail}
                onRestoreComplete={onBackupRestored}
              />
            )}
          </div>
        </div>
      ) : activeConfig === 'notification_rules' ? (
        <NotificationRulesPanel
          rules={notificationRules}
          onSave={saveNotificationRules}
        />
      ) : activeConfig === 'productivity_weights' ? (
        <ProductivityWeightsPanel
          weights={productivityWeights}
          onSave={saveProductivityWeights}
          onGoToStats={() => setActiveTab('stats')}
        />
      ) : activeConfig === 'announcements' ? (
        <AnnouncementsManagerPanel
          announcements={announcements}
          onSaveAnnouncement={onSaveAnnouncement}
          onToggleActive={onToggleAnnouncementActive}
          onDeleteAnnouncement={onDeleteAnnouncement}
          onPreviewBanner={onPreviewAnnouncement}
          onResetDismissedInBrowser={onResetDismissedBannersInBrowser}
          dismissedCount={dismissedBannersCount}
        />
      ) : activeConfig === 'deadlines' ? (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300 text-[#1e293b]">
          {/* Cabeçalho Explicativo da Regra de Prazos e Recessos */}
          <div className="bg-slate-50 p-6 rounded-2xl border border-dashed border-[#0F4C5C]/20 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h4 className="font-display font-bold tracking-tight text-lg text-[#0F4C5C] flex items-center gap-2">
                  <Calendar size={20} />
                  Gestão de Prazos, Feriados e Períodos de Recesso (PAC)
                </h4>
                <p className="text-sm text-slate-600 mt-1 max-w-3xl">
                  Em períodos de recesso, feriados prolongados ou paralisações postais, o recebimento dos lotes pode ser comprometido sem culpa do PAC. Cadastre abaixo os intervalos de datas nomeados para que os prazos sejam <strong>desconsiderados</strong> ou <strong>adicionados automaticamente</strong> ao limite de tolerância em todas as áreas do sistema.
                </p>
              </div>
              <button
                type="button"
                disabled={isSyncingBatchDeadlines}
                onClick={() => handleSyncBatchesWithExtensions(deadlineExtensions)}
                className="px-4 py-2.5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition-all shrink-0 cursor-pointer disabled:opacity-50"
                title="Atualiza a flag de prazo salvo nos lotes do banco de acordo com as ampliações ativas"
              >
                {isSyncingBatchDeadlines ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
                Sincronizar Lotes Existentes
              </button>
            </div>

            {/* Resumo da Regra Oficial */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold font-mono tabular-nums text-xs shrink-0">
                  {notificationRules.prazoBaseDias}d
                </div>
                <div>
                  <p className="text-xs font-bold text-gray-800">Prazo Base do PAC</p>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Até {notificationRules.prazoBaseDias} dias corridos a partir da Data Inicial do lote para envio pelo PAC.
                  </p>
                </div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center font-bold font-mono tabular-nums text-xs shrink-0">
                  +{notificationRules.toleranciaCorreiosDias}d
                </div>
                <div>
                  <p className="text-xs font-bold text-gray-800">Tolerância Correios ({notificationRules.prazoBaseDias + notificationRules.toleranciaCorreiosDias}d)</p>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Mais {notificationRules.toleranciaCorreiosDias} dias para trânsito postal. Em Recebimento de Lotes, o <strong>Alerta</strong> só é sinalizado após passar da data de tolerância.
                  </p>
                </div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-teal-200 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center font-bold text-xs shrink-0">
                  +Recesso
                </div>
                <div>
                  <p className="text-xs font-bold text-teal-900">Ampliações & Feriados</p>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Intervalos cadastrados abaixo somam dias à tolerância ou isentam lotes que cruzem o período.
                  </p>
                </div>
              </div>
            </div>

            {extStatusMsg && (
              <div className={cn(
                "p-4 rounded-xl flex items-center gap-3 text-xs font-medium border animate-in fade-in duration-200",
                extStatusMsg.type === 'success'
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : "bg-red-50 text-red-800 border-red-200"
              )}>
                {extStatusMsg.type === 'success' ? <CheckCircle2 size={18} className="text-emerald-600 shrink-0" /> : <AlertCircle size={18} className="text-red-600 shrink-0" />}
                <span className="flex-1">{extStatusMsg.message}</span>
                <button type="button" onClick={() => setExtStatusMsg(null)} className="opacity-60 hover:opacity-100">
                  <X size={15} />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Formulário de Cadastro / Edição de Ampliação */}
              <div className="lg:col-span-5 bg-white border border-gray-200 rounded-3xl p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                  <h5 className="font-bold text-sm text-[#1e293b] flex items-center gap-2">
                    <Plus size={16} className="text-[#0F4C5C]" />
                    {editingExtId ? 'Editar Ampliação / Recesso' : 'Nova Ampliação de Prazo'}
                  </h5>
                  {editingExtId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingExtId(null);
                        setExtName('');
                        setExtStartDate('');
                        setExtEndDate('');
                        setExtMode('add_days');
                        setExtCustomDays('');
                      }}
                      className="text-[10px] font-bold uppercase text-red-600 hover:underline"
                    >
                      Cancelar Edição
                    </button>
                  )}
                </div>

                <form onSubmit={handleSaveDeadlineExtension} className="space-y-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-gray-500 block">
                      Nome da Inserção / Controle *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Recesso Final de Ano 2025/2026, Carnaval 2026..."
                      className="w-full text-xs font-semibold p-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20"
                      value={extName}
                      onChange={e => setExtName(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase text-gray-500 block">
                        Data Inicial *
                      </label>
                      <input
                        type="date"
                        required
                        className="w-full text-xs font-semibold p-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20"
                        value={extStartDate}
                        onChange={e => {
                          const nextStart = e.target.value;
                          setExtStartDate(nextStart);
                          if (nextStart && extEndDate) {
                            const diff = differenceInDays(startOfDay(parseLocalDate(extEndDate)), startOfDay(parseLocalDate(nextStart))) + 1;
                            if (diff > 0) setExtCustomDays(String(diff));
                          }
                        }}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase text-gray-500 block">
                        Data Final *
                      </label>
                      <input
                        type="date"
                        required
                        className="w-full text-xs font-semibold p-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20"
                        value={extEndDate}
                        onChange={e => {
                          const nextEnd = e.target.value;
                          setExtEndDate(nextEnd);
                          if (extStartDate && nextEnd) {
                            const diff = differenceInDays(startOfDay(parseLocalDate(nextEnd)), startOfDay(parseLocalDate(extStartDate))) + 1;
                            if (diff > 0) setExtCustomDays(String(diff));
                          }
                        }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase text-gray-500 block">
                      Regra de Compensação no Prazo *
                    </label>
                    <div className="grid grid-cols-1 gap-2">
                      <label className={cn(
                        "flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all text-xs",
                        extMode === 'add_days'
                          ? "bg-teal-50/70 border-teal-500 text-teal-950 font-semibold"
                          : "bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100"
                      )}>
                        <input
                          type="radio"
                          name="extMode"
                          className="mt-0.5"
                          checked={extMode === 'add_days'}
                          onChange={() => setExtMode('add_days')}
                        />
                        <div>
                          <span className="block font-bold">Adicionar dias ao prazo de tolerância</span>
                          <span className="text-[10px] text-gray-500 font-normal">
                            Soma os dias deste período ao limite de 17 dias dos lotes que cruzarem o intervalo.
                          </span>
                        </div>
                      </label>

                      <label className={cn(
                        "flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all text-xs",
                        extMode === 'disregard'
                          ? "bg-teal-50/70 border-teal-500 text-teal-950 font-semibold"
                          : "bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100"
                      )}>
                        <input
                          type="radio"
                          name="extMode"
                          className="mt-0.5"
                          checked={extMode === 'disregard'}
                          onChange={() => setExtMode('disregard')}
                        />
                        <div>
                          <span className="block font-bold">Desconsiderar prazo no intervalo (Isentar Atraso)</span>
                          <span className="text-[10px] text-gray-500 font-normal">
                            Desconsidera o indicativo de atraso para qualquer lote cujo período ou envio ocorra neste intervalo.
                          </span>
                        </div>
                      </label>
                    </div>
                  </div>

                  {extMode === 'add_days' && (
                    <div className="space-y-1 bg-teal-50/40 p-3 rounded-xl border border-teal-200/70">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-bold uppercase text-teal-900">
                          Quantidade de Dias a Adicionar
                        </label>
                        {calculatedExtIntervalDays > 0 && (
                          <span className="text-[10px] font-mono text-teal-700">
                            Intervalo selecionado: {calculatedExtIntervalDays} dia(s)
                          </span>
                        )}
                      </div>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        placeholder={calculatedExtIntervalDays > 0 ? String(calculatedExtIntervalDays) : 'Ex: 10'}
                        className="w-full text-xs font-bold p-2 bg-white border border-teal-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                        value={extCustomDays}
                        onChange={e => setExtCustomDays(e.target.value)}
                      />
                      <p className="text-[10px] text-teal-800/80">
                        Novo limite para lotes afetados: <strong>{17 + (Number(extCustomDays) || calculatedExtIntervalDays || 0)} dias corridos</strong> (10d PAC + 7d Correios + {Number(extCustomDays) || calculatedExtIntervalDays || 0}d ampliação).
                      </p>
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full bg-[#0F4C5C] hover:bg-[#0B3B48] text-white font-bold text-xs py-3 px-4 rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {editingExtId ? <Check size={15} /> : <Plus size={15} />}
                    {editingExtId ? 'Salvar Alterações na Ampliação' : 'Adicionar Ampliação de Prazo'}
                  </button>
                </form>
              </div>

              {/* Lista de Ampliações Cadastradas */}
              <div className="lg:col-span-7 bg-white border border-gray-200 rounded-3xl p-6 shadow-sm min-h-[420px] flex flex-col">
                <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
                  <div>
                    <h5 className="font-bold text-sm text-[#1e293b]">
                      Ampliações e Períodos Cadastrados ({Array.isArray(deadlineExtensions) ? deadlineExtensions.length : 0})
                    </h5>
                    <p className="text-[11px] text-gray-500">
                      Controle nominal de todos os recessos, feriados e ampliações aplicados aos lotes.
                    </p>
                  </div>
                </div>

                {Array.isArray(deadlineExtensions) && deadlineExtensions.length > 0 ? (
                  <div className="space-y-3 overflow-y-auto max-h-[520px] pr-1">
                    {deadlineExtensions.map((ext: DeadlineExtension) => {
                      const sDate = startOfDay(parseLocalDate(ext.startDate));
                      const eDate = startOfDay(parseLocalDate(ext.endDate));
                      const intervalDays = (!isNaN(sDate.getTime()) && !isNaN(eDate.getTime()))
                        ? Math.max(1, differenceInDays(eDate, sDate) + 1)
                        : 1;
                      const effectiveDaysAdded = ext.mode === 'add_days'
                        ? (ext.customDays && ext.customDays > 0 ? ext.customDays : intervalDays)
                        : 0;

                      // Count how many batches overlap this extension
                      const affectedBatchesCount = (batches || []).filter((b: Batch) => {
                        const pDate = toSafeDate(b.periodoInicial);
                        if (!pDate || isNaN(sDate.getTime()) || isNaN(eDate.getTime())) return false;
                        const bStart = startOfDay(pDate);
                        const rDate = toSafeDate(b.recebidoEm);
                        const baseMax = addDays(bStart, PRAZO_MAXIMO_ENTREGA_PAC_DIAS);
                        const bEnd = rDate ? (isAfter(startOfDay(rDate), baseMax) ? startOfDay(rDate) : baseMax) : baseMax;
                        return !isAfter(bStart, eDate) && !isBefore(bEnd, sDate);
                      }).length;

                      return (
                        <div
                          key={ext.id}
                          className={cn(
                            "p-4 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4",
                            ext.active !== false
                              ? "bg-teal-50/30 border-teal-200/80 hover:border-teal-300"
                              : "bg-gray-50 border-gray-200 opacity-60"
                          )}
                        >
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-display font-bold text-sm text-gray-900">
                                {ext.name}
                              </span>
                              <span className={cn(
                                "text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border",
                                ext.active !== false
                                  ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                                  : "bg-gray-200 text-gray-600 border-gray-300"
                              )}>
                                {ext.active !== false ? 'Ativo' : 'Inativo'}
                              </span>
                              <span className={cn(
                                "text-[10px] font-bold px-2 py-0.5 rounded-lg border",
                                ext.mode === 'disregard'
                                  ? "bg-purple-50 text-purple-800 border-purple-200"
                                  : "bg-teal-100 text-teal-900 border-teal-200"
                              )}>
                                {ext.mode === 'disregard'
                                  ? 'Prazo Desconsiderado (Isento)'
                                  : `+${effectiveDaysAdded} dia(s) no prazo (Limite ${17 + effectiveDaysAdded}d)`}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600 font-mono">
                              <span className="flex items-center gap-1">
                                <Calendar size={12} className="text-[#0F4C5C]" />
                                {ext.startDate ? format(parseLocalDate(ext.startDate), 'dd/MM/yyyy') : '-'} até {ext.endDate ? format(parseLocalDate(ext.endDate), 'dd/MM/yyyy') : '-'}
                              </span>
                              <span className="text-[11px] text-gray-500 font-sans">
                                • {affectedBatchesCount} lote(s) abrangido(s) no período
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={async () => {
                                const updated = deadlineExtensions.map((item: DeadlineExtension) =>
                                  item.id === ext.id ? { ...item, active: item.active === false ? true : false } : item
                                );
                                await saveDeadlineExtensions(updated);
                              }}
                              className={cn(
                                "px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer",
                                ext.active !== false
                                  ? "bg-white text-gray-700 border-gray-200 hover:bg-gray-100"
                                  : "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700"
                              )}
                              title={ext.active !== false ? 'Pausar / Desativar esta ampliação' : 'Reativar esta ampliação'}
                            >
                              {ext.active !== false ? 'Desativar' : 'Ativar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingExtId(ext.id);
                                setExtName(ext.name);
                                setExtStartDate(ext.startDate);
                                setExtEndDate(ext.endDate);
                                setExtMode(ext.mode);
                                setExtCustomDays(ext.customDays ? String(ext.customDays) : '');
                              }}
                              className="p-2 text-[#0F4C5C] hover:bg-white rounded-xl border border-transparent hover:border-gray-200 transition-all cursor-pointer"
                              title="Editar Ampliação"
                            >
                              <Edit3 size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const updated = deadlineExtensions.filter((item: DeadlineExtension) => item.id !== ext.id);
                                await saveDeadlineExtensions(updated);
                                if (editingExtId === ext.id) {
                                  setEditingExtId(null);
                                  setExtName('');
                                  setExtStartDate('');
                                  setExtEndDate('');
                                }
                              }}
                              className="p-2 text-red-500 hover:bg-red-50 rounded-xl transition-all cursor-pointer"
                              title="Excluir Ampliação"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-14 text-gray-400">
                    <div className="w-12 h-12 rounded-2xl bg-gray-100 flex items-center justify-center text-gray-400 mb-3">
                      <Calendar size={22} />
                    </div>
                    <p className="text-xs font-bold text-gray-600">Nenhum período de recesso ou ampliação cadastrado</p>
                    <p className="text-[11px] text-gray-400 max-w-xs mt-1">
                      Utilize o formulário ao lado para registrar recessos de fim de ano, feriados ou ampliações de prazo sempre que necessário.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="mb-6">
            <h3 className="font-display font-bold text-xl text-[#0F4C5C] tracking-tight">
              {activeConfig === 'pacs' ? 'Gerenciar PACs' : 
               activeConfig === 'collabs' ? 'Gerenciar Colaboradores' : 
               activeConfig === 'status' ? 'Gerenciar Status' : 
               activeConfig === 'notification_types' ? 'Gerenciar Tipos de Notificações' :
               'Gerenciar Motivos de Não-Conformidade'}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {activeConfig === 'pacs'
                ? 'Cadastre dados cadastrais (Nome Amigável, Razão Social, CNPJ) e múltiplos contatos por PAC para acesso rápido dos analistas.'
                : 'Adicione, edite ou exclua opções de preenchimento para as telas de recebimento de lotes.'}
            </p>
          </div>

          {activeConfig === 'non_conformities' ? (
            <div className="flex flex-col md:flex-row gap-3 mb-6 bg-slate-50/40 p-4 rounded-2xl border border-slate-200">
              <div className="flex-1 space-y-1">
                <label className="text-[10px] font-bold uppercase text-[#0F4C5C] block">Descrição do Motivo de Não-Conformidade</label>
                <input 
                  type="text" 
                  placeholder="Novo Motivo de Não-Conformidade..."
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-[#0F4C5C]/20 font-medium"
                  value={newItemName}
                  onChange={e => setNewItemName(e.target.value)}
                />
              </div>
              <div className="w-full md:w-80 space-y-1">
                <label className="text-[10px] font-bold uppercase text-[#0F4C5C] block">Enquadramento Vinculado</label>
                <select
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-[#0F4C5C]/20 font-semibold text-gray-700 h-[42px]"
                  value={selectedFramingId}
                  onChange={e => setSelectedFramingId(e.target.value)}
                >
                  <option value="">-- Sem Enquadramento --</option>
                  {sortedFramings.map((f: any) => (
                    <option key={f.id} value={f.id}>
                      N° {f.number} - {f.description.length > 50 ? f.description.substring(0, 50) + '...' : f.description}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <button 
                  type="button"
                  disabled={isSavingConfigAction}
                  onClick={handleAdd}
                  className="w-full md:w-auto bg-[#0F4C5C] text-white px-6 py-2.5 rounded-xl font-bold text-xs hover:bg-[#0B3B48] transition-colors h-[42px] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isSavingConfigAction ? 'Salvando...' : 'Adicionar'}
                </button>
              </div>
            </div>
          ) : activeConfig === 'pacs' ? (
            <div className="flex flex-col sm:flex-row gap-3 mb-6">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Buscar PAC por nome, razão social, CNPJ ou contato..."
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20 focus:border-[#0F4C5C] focus:bg-white transition-colors"
                  value={pacSearch}
                  onChange={(e) => setPacSearch(e.target.value)}
                />
              </div>
              {canEditData && (
                <button
                  type="button"
                  onClick={() => onOpenPacModal?.(null, 'edit')}
                  className="inline-flex items-center justify-center gap-1.5 bg-[#0F4C5C] text-white px-5 py-2.5 rounded-xl font-semibold text-xs sm:text-sm hover:bg-[#0B3B48] transition-colors shrink-0 cursor-pointer"
                >
                  <Plus size={16} />
                  <span>Novo PAC</span>
                </button>
              )}
            </div>
          ) : (
            <div className="flex gap-2 mb-6">
              <input 
                type="text" 
                placeholder={
                  activeConfig === 'collabs' ? 'Novo Colaborador...' : 
                  activeConfig === 'status' ? 'Novo Status...' : 
                  activeConfig === 'notification_types' ? 'Novo Tipo de Notificação...' :
                  'Novo Motivo de Não-Conformidade...'
                }
                className="flex-1 p-3 bg-slate-50 border-none rounded-xl focus:ring-2 focus:ring-[#0F4C5C]/20 text-sm"
                value={newItemName}
                onChange={e => setNewItemName(e.target.value)}
              />
              <button 
                type="button"
                disabled={isSavingConfigAction}
                onClick={handleAdd}
                className="bg-[#0F4C5C] text-white px-6 rounded-xl font-bold hover:bg-[#0B3B48] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {isSavingConfigAction ? 'Salvando...' : 'Adicionar'}
              </button>
            </div>
          )}

          <div className="space-y-2">
            {activeConfig === 'pacs' && items.length === 0 && (
              <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50">
                <p className="text-sm font-medium text-slate-700">
                  {pacSearch.trim() ? 'Nenhum PAC encontrado para a busca informada.' : 'Nenhum PAC cadastrado ainda.'}
                </p>
                {canEditData && !pacSearch.trim() && (
                  <button
                    type="button"
                    onClick={() => onOpenPacModal?.(null, 'edit')}
                    className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3B48] transition-colors cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Cadastrar primeiro PAC</span>
                  </button>
                )}
              </div>
            )}
            {items.map((item: any) => {
              const pacContacts: PacContact[] = activeConfig === 'pacs' ? sanitizePacContacts(item.contacts) : [];
              const contactRolesSummary = pacContacts.length > 0
                ? Array.from(new Set(pacContacts.map((c) => c.role).filter(Boolean))).slice(0, 3).join(', ')
                : '';

              return (
              <div key={item.id} className="flex items-center justify-between gap-3 p-4 bg-slate-50 rounded-xl border border-slate-200/70 hover:border-slate-300 transition-colors group">
                {editingId === item.id && activeConfig !== 'pacs' ? (
                  <div className="flex flex-col md:flex-row flex-1 gap-3 bg-white p-3 rounded-lg border border-slate-200">
                    <div className="flex-1">
                      <label className="text-[9px] font-bold uppercase text-gray-400 block mb-1">Nome Amigável / Descrição</label>
                      <input 
                        type="text"
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20 font-medium"
                        value={editingValue}
                        onChange={(e) => setEditingValue(e.target.value)}
                        autoFocus
                      />
                    </div>
                    {activeConfig === 'non_conformities' && (
                      <div className="w-full md:w-60">
                        <label className="text-[9px] font-bold uppercase text-gray-400 block mb-1">Enquadramento Vinculado</label>
                        <select
                          className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20 font-semibold text-gray-700"
                          value={editingConfigFramingId}
                          onChange={e => setEditingConfigFramingId(e.target.value)}
                        >
                          <option value="">-- Sem Enquadramento --</option>
                          {sortedFramings.map((f: any) => (
                            <option key={f.id} value={f.id}>
                              N° {f.number} - {f.description.length > 30 ? f.description.substring(0, 30) + '...' : f.description}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="flex gap-2 items-end justify-end">
                      <button 
                        type="button"
                        disabled={isSavingConfigAction}
                        onClick={handleSaveEdit}
                        className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        title="Salvar"
                      >
                        <Check size={18} />
                      </button>
                      <button 
                        onClick={() => {
                          setEditingId(null);
                          setEditingConfigFramingId('');
                        }}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                        title="Cancelar"
                      >
                        <X size={18} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex-1 min-w-0 pr-2">
                      {activeConfig === 'pacs' ? (
                        <button
                          type="button"
                          onClick={() => onOpenPacModal?.(item, 'view')}
                          className="text-left font-semibold text-slate-900 hover:text-[#0F4C5C] hover:underline underline-offset-2 text-sm block cursor-pointer transition-colors"
                          title="Abrir ficha cadastral e contatos do PAC"
                        >
                          {item.name}
                        </button>
                      ) : (
                        <span className="font-semibold text-gray-800 text-sm block">{item.name}</span>
                      )}
                      {activeConfig === 'pacs' && (
                        <div className="mt-1.5 text-xs text-slate-500 flex flex-wrap gap-x-3 gap-y-1.5 items-center">
                          {item.razaoSocial && (
                            <span className="inline-flex items-center text-[11px] text-slate-600">
                              <strong className="text-slate-500 mr-1">Razão Social:</strong> {item.razaoSocial}
                            </span>
                          )}
                          {item.cnpj && (
                            <span className="inline-flex items-center text-[11px] font-mono text-slate-700 bg-white border border-slate-200 px-1.5 py-0.5 rounded">
                              <strong className="text-slate-500 mr-1 font-sans font-semibold text-[10px]">CNPJ:</strong> {item.cnpj}
                            </span>
                          )}
                          {!item.razaoSocial && !item.cnpj && (
                            <span className="text-[11px] text-slate-400 italic">Sem Razão Social e CNPJ cadastrados</span>
                          )}
                          <span className={cn(
                            "inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded border",
                            pacContacts.length > 0
                              ? "bg-[#ECF6F8] text-[#0F4C5C] border-[#0F4C5C]/20 font-medium"
                              : "bg-white text-slate-400 border-slate-200"
                          )}>
                            <Users size={11} className="shrink-0" />
                            <span>
                              {pacContacts.length > 0
                                ? `${pacContacts.length} ${pacContacts.length === 1 ? 'contato' : 'contatos'}${contactRolesSummary ? ` · ${contactRolesSummary}` : ''}`
                                : 'Sem contatos'}
                            </span>
                          </span>
                        </div>
                      )}
                      {activeConfig === 'non_conformities' && (
                        <div className="mt-1 text-xs text-slate-500 flex flex-wrap gap-2 items-center">
                          {item.framingNumber ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#0F4C5C]/10 text-[#0F4C5C] font-mono text-[10px] font-bold">
                              Enquadramento: N° {item.framingNumber} - {item.framingDescription}
                            </span>
                          ) : (
                            <span className="text-[10px] text-gray-400 italic">-- Nenhum enquadramento vinculado --</span>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {activeConfig === 'pacs' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenPacModal?.(item, 'view')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-[#0F4C5C]/40 hover:text-[#0F4C5C] rounded-lg transition-colors cursor-pointer"
                            title="Ver ficha e contatos do PAC"
                          >
                            <Phone size={13} />
                            <span className="hidden sm:inline">Contatos</span>
                          </button>
                          {canEditData && (
                            <button
                              type="button"
                              onClick={() => onOpenPacModal?.(item, 'edit')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F4C5C] bg-white border border-slate-200 hover:bg-[#ECF6F8] hover:border-[#0F4C5C]/30 rounded-lg transition-colors cursor-pointer"
                              title="Editar dados e contatos do PAC"
                            >
                              <Edit3 size={14} />
                              <span className="hidden sm:inline">Editar</span>
                            </button>
                          )}
                          {isUserAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDelete(item.id)}
                              className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                              title="Excluir PAC (somente Administrador)"
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          {activeConfig === 'notification_types' && (
                            <button 
                              onClick={() => handleCopyNotificationType(item)}
                              className="p-2 text-[#0F4C5C] hover:bg-white rounded-lg transition-all mr-1"
                              title="Copiar Modelo de Notificação"
                            >
                              <Copy size={16} />
                            </button>
                          )}
                          <button 
                            onClick={() => handleEdit(item)}
                            className="p-2 text-[#0F4C5C] hover:bg-white rounded-lg transition-colors"
                            title="Editar"
                          >
                            <Edit3 size={18} />
                          </button>
                          {isUserAdmin && (
                            <button 
                              onClick={() => handleDelete(item.id)}
                              className="p-2 text-red-500 hover:bg-white rounded-lg transition-colors"
                              title="Excluir"
                            >
                              <Trash2 size={18} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
              );
            })}
          </div>

          {activeConfig === 'non_conformities' && (
            <div className="mt-12 pt-8 border-t border-slate-200 space-y-6">
              <div>
                <h4 className="font-display font-bold text-lg text-[#0F4C5C] tracking-tight">
                  Gerenciar enquadramentos
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Associe leis, normas ou portarias de enquadramento legal aos motivos de não-conformidade.
                </p>
              </div>

              {/* Form to add framing */}
              <div className="bg-slate-50/40 p-4 rounded-2xl border border-slate-200 flex flex-col md:flex-row gap-3">
                <div className="w-full md:w-1/3 space-y-1 font-sans">
                  <label className="text-[10px] font-bold uppercase text-[#0F4C5C] block">N° do Enquadramento</label>
                  <input
                    type="text"
                    placeholder="Ex: Art. 10..."
                    className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-[#0F4C5C]/20 font-medium"
                    value={newFramingNumber}
                    onChange={(e) => setNewFramingNumber(e.target.value)}
                  />
                </div>
                <div className="flex-1 space-y-1">
                  <label className="text-[10px] font-bold uppercase text-[#0F4C5C] block">Descrição do Enquadramento</label>
                  <input
                    type="text"
                    placeholder="Ex: Inobservância do padrão regulamentar..."
                    className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-[#0F4C5C]/20 font-medium"
                    value={newFramingDescription}
                    onChange={(e) => setNewFramingDescription(e.target.value)}
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    disabled={isSavingConfigAction}
                    onClick={handleAddFraming}
                    className="w-full md:w-auto bg-[#0F4C5C] text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-[#0B3B48] transition-colors h-[42px] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {isSavingConfigAction ? 'Salvando...' : 'Salvar Enquadramento'}
                  </button>
                </div>
              </div>

              {/* Search query */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="🔍 Buscar enquadramento por número..."
                  className="w-full md:w-80 p-2 py-1.5 bg-slate-50 border border-transparent rounded-xl text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/10"
                  value={framingSearch}
                  onChange={(e) => setFramingSearch(e.target.value)}
                />
                {framingSearch && (
                  <button
                    onClick={() => setFramingSearch('')}
                    className="text-xs text-red-500 hover:underline font-bold"
                  >
                    Limpar
                  </button>
                )}
              </div>

              {/* Framings list */}
              <div className="space-y-2">
                {sortedFramings.filter((f: any) => {
                  if (!framingSearch.trim()) return true;
                  const query = framingSearch.toLowerCase().trim();
                  return (f.number || '').toLowerCase().includes(query) || (f.description || '').toLowerCase().includes(query);
                }).length > 0 ? (
                  sortedFramings.filter((f: any) => {
                    if (!framingSearch.trim()) return true;
                    const query = framingSearch.toLowerCase().trim();
                    return (f.number || '').toLowerCase().includes(query) || (f.description || '').toLowerCase().includes(query);
                  }).map((f: any) => (
                    <div key={f.id} className="flex items-center justify-between p-3.5 bg-slate-50/50 rounded-xl border border-transparent hover:border-slate-200 transition-all group">
                      {editingFramingId === f.id ? (
                        <div className="flex flex-col md:flex-row flex-1 gap-3 bg-white p-3 rounded-lg border border-slate-200">
                          <div className="w-full md:w-1/3">
                            <label className="text-[9px] font-bold uppercase text-gray-400 block mb-1">N°</label>
                            <input
                              type="text"
                              className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20 font-semibold"
                              value={editingFramingNumber}
                              onChange={(e) => setEditingFramingNumber(e.target.value)}
                            />
                          </div>
                          <div className="flex-1">
                            <label className="text-[9px] font-bold uppercase text-gray-400 block mb-1">Descrição</label>
                            <input
                              type="text"
                              className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20 font-medium"
                              value={editingFramingDescription}
                              onChange={(e) => setEditingFramingDescription(e.target.value)}
                            />
                          </div>
                          <div className="flex gap-2 items-end justify-end">
                            <button
                              type="button"
                              disabled={isSavingConfigAction}
                              onClick={handleSaveEditFraming}
                              className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                              title="Salvar"
                            >
                              <Check size={16} />
                            </button>
                            <button
                              onClick={() => {
                                setEditingFramingId(null);
                                setEditingFramingNumber('');
                                setEditingFramingDescription('');
                              }}
                              className="p-1.5 text-red-650 hover:bg-red-50 rounded-lg"
                              title="Cancelar"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex-1 pr-4">
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#0F4C5C]/10 text-[#0F4C5C] font-mono text-[10px] font-bold">
                                N° {f.number}
                              </span>
                              <span className="text-xs text-gray-800 font-medium">{f.description}</span>
                            </div>
                          </div>
                          <div className="flex gap-1">
                            <button
                              onClick={() => handleStartEditFraming(f)}
                              className="p-2 text-[#0F4C5C] hover:bg-white rounded-lg transition-colors"
                              title="Editar Enquadramento"
                            >
                              <Edit3 size={15} />
                            </button>
                            <button
                              onClick={() => {
                                if (confirm(`Deseja realmente excluir o enquadramento N° ${f.number}? Motivos de não-conformidade vinculados a ele perderão o vínculo.`)) {
                                  handleDeleteFraming(f.id);
                                }
                              }}
                              className="p-2 text-red-500 hover:bg-white rounded-lg transition-colors"
                              title="Excluir Enquadramento"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-gray-400 italic bg-gray-50 p-4 rounded-xl border border-dashed border-gray-150 text-center">Nenhum enquadramento correspondente aos termos de busca.</p>
                )}
              </div>
            </div>
          )}
        </>
      )}

  {activeConfig === 'notification_types' && (
    <div className="mt-10 pt-10 border-t border-gray-200">
      <NotificationTemplatesManager
        notificationTypes={notificationTypes}
        setNotificationTypes={setNotificationTypes}
        isLocalMode={isLocalMode}
        handleFirestoreError={handleFirestoreError}
        batches={batches}
        pacs={pacs}
        setPacs={setPacs}
        nonConformityRecords={nonConformityRecords}
        nonConformitiesConfigs={nonConformitiesConfigs}
        logoUrl={logoUrl}
        signatures={signatures}
      />
    </div>
  )}
</div>
);
}

function StatsPanel({
  batches,
  collaborators,
  pacs,
  nonConformityRecords,
  nonConformitiesConfigs,
  generatedNotifications = [],
  notificationTypes = [],
  isLocalMode,
  productivityWeights = DEFAULT_PRODUCTIVITY_WEIGHTS,
  isUserAdmin = false,
  onEditProductivityWeights
}: {
  batches: any[];
  collaborators: any[];
  pacs: any[];
  nonConformityRecords?: any[];
  nonConformitiesConfigs?: any[];
  generatedNotifications?: any[];
  notificationTypes?: any[];
  isLocalMode?: boolean;
  productivityWeights?: ProductivityWeightsConfig;
  isUserAdmin?: boolean;
  onEditProductivityWeights?: () => void;
}) {
  // Default filter dates: last 30 days
  const defaultStatsStart = useMemo(() => format(addDays(new Date(), -30), 'yyyy-MM-dd'), []);
  const defaultStatsEnd = useMemo(() => format(new Date(), 'yyyy-MM-dd'), []);

  const [selectedCollab, setSelectedCollab] = useState<string>('');
  const [filterPreset, setFilterPreset] = useState<'30days' | 'period' | 'year' | 'month'>('30days');
  const [statsStartDate, setStatsStartDate] = useState<string>(defaultStatsStart);
  const [statsEndDate, setStatsEndDate] = useState<string>(defaultStatsEnd);

  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth()); // 0-indexed

  // Synchronize start and end dates based on filter preset
  useEffect(() => {
    if (filterPreset === '30days') {
      setStatsStartDate(format(addDays(new Date(), -30), 'yyyy-MM-dd'));
      setStatsEndDate(format(new Date(), 'yyyy-MM-dd'));
    } else if (filterPreset === 'year') {
      setStatsStartDate(`${selectedYear}-01-01`);
      setStatsEndDate(`${selectedYear}-12-31`);
    } else if (filterPreset === 'month') {
      const firstDay = format(new Date(selectedYear, selectedMonth, 1), 'yyyy-MM-dd');
      const lastDay = format(new Date(selectedYear, selectedMonth + 1, 0), 'yyyy-MM-dd');
      setStatsStartDate(firstDay);
      setStatsEndDate(lastDay);
    }
  }, [filterPreset, selectedYear, selectedMonth]);

  // Compute unique list of collaborators with actual production in the filtered period
  // Evaluated based on the insertion date of each production field (recebidoEm, lidoEm, conferidoEm)
  const collabsWithProductionInPeriod = useMemo(() => {
    const list: string[] = [];
    const startDate = statsStartDate ? startOfDay(parseLocalDate(statsStartDate)) : null;
    const endDate = statsEndDate ? startOfDay(parseLocalDate(statsEndDate)) : null;

    batches.forEach(b => {
      // Recebido por
      if (b.recebidoPor && b.recebidoPor.trim() !== '') {
        const rDate = toSafeDate(b.recebidoEm) || toSafeDate(b.periodoInicial);
        if (rDate && (!startDate || rDate >= startDate) && (!endDate || startOfDay(rDate) <= endDate)) {
          list.push(b.recebidoPor.trim());
        }
      }

      // Lido por
      if (b.lidoPor && b.lidoPor.trim() !== '') {
        const lDate = toSafeDate(b.lidoEm) || toSafeDate(b.recebidoEm) || toSafeDate(b.periodoInicial);
        if (lDate && (!startDate || lDate >= startDate) && (!endDate || startOfDay(lDate) <= endDate)) {
          list.push(b.lidoPor.trim());
        }
      }

      // Informado por (conferidoPor)
      if (b.conferidoPor && b.conferidoPor.trim() !== '') {
        const cDate = toSafeDate(b.conferidoEm) || toSafeDate(b.recebidoEm) || toSafeDate(b.periodoInicial);
        if (cDate && (!startDate || cDate >= startDate) && (!endDate || startOfDay(cDate) <= endDate)) {
          list.push(b.conferidoPor.trim());
        }
      }
    });
    return Array.from(new Set(list)).sort((a, b) => a.localeCompare(b));
  }, [batches, statsStartDate, statsEndDate]);

  // Compute stats on batches using individual activity insertion dates
  // (recebidoPor uses recebidoEm, lidoPor uses lidoEm, conferidoPor uses conferidoEm)
  // Dynamic activity weights configured by Admin (default: Recebidos 3%, Lidos 27%, Informados 70%)
  const activeWeights = useMemo(
    () => sanitizeProductivityWeights(productivityWeights),
    [productivityWeights]
  );
  const WEIGHT_RECEBIDO = activeWeights.recebido / 100;
  const WEIGHT_LIDO = activeWeights.lido / 100;
  const WEIGHT_INFORMADO = activeWeights.informado / 100;
  const weightRecebidoLabel = formatWeightPercent(activeWeights.recebido);
  const weightLidoLabel = formatWeightPercent(activeWeights.lido);
  const weightInformadoLabel = formatWeightPercent(activeWeights.informado);

  const computedStats = useMemo(() => {
    const productivity: Record<string, {
      recebido: number;
      lotesRecebido: number;
      lido: number;
      lotesLido: number;
      informado: number;
      lotesInformado: number;
      total: number;
      totalLotes: number;
      weightedTotal: number;
      leadTimeSum: number;
      leadTimeCount: number;
    }> = {};
    
    let onTimeCount = 0;
    let lateCount = 0;
    let totalEnsaiosFinished = 0;
    let totalEnsaiosOpen = 0;

    // Executive KPI accumulators
    let totalEnsaiosReceivedPeriod = 0;
    let totalBatchesReceivedPeriod = 0;
    let totalEnsaiosLidoPeriod = 0;
    let totalBatchesLidoPeriod = 0;
    let totalBatchesFinishedPeriod = 0;

    // Team-wide weighted total (unfiltered by selectedCollab so single-collab filter still shows real team share %)
    let teamTotalWeightedPeriod = 0;

    let readLeadTimeDaysSum = 0;
    let readLeadTimeCount = 0;
    let closeLeadTimeDaysSum = 0;
    let closeLeadTimeCount = 0;
    let totalCycleDaysSum = 0;
    let totalCycleCount = 0;

    // Funnel counters
    let awaitingReadBatches = 0;
    let awaitingReadEnsaios = 0;
    let awaitingInformBatches = 0;
    let awaitingInformEnsaios = 0;

    const startDate = statsStartDate ? startOfDay(parseLocalDate(statsStartDate)) : null;
    const endDate = statsEndDate ? startOfDay(parseLocalDate(statsEndDate)) : null;

    // NC map by batch ID for Top NC Pareto
    const ncMapByBatch = new Map<string, any[]>();
    (nonConformityRecords || []).forEach((nc: any) => {
      if (nc.recebimento_lote_id) {
        const list = ncMapByBatch.get(nc.recebimento_lote_id) || [];
        list.push(nc);
        ncMapByBatch.set(nc.recebimento_lote_id, list);
      }
    });
    const ncReasonCounts: Record<string, { name: string; occurrences: number; platesCount: number }> = {};

    const ensureCollab = (name: string) => {
      if (!productivity[name]) {
        productivity[name] = {
          recebido: 0,
          lotesRecebido: 0,
          lido: 0,
          lotesLido: 0,
          informado: 0,
          lotesInformado: 0,
          total: 0,
          totalLotes: 0,
          weightedTotal: 0,
          leadTimeSum: 0,
          leadTimeCount: 0
        };
      }
    };

    batches.forEach(b => {
      const ensaios = Number(b.numEnsaios) || 0;
      const rDate = toSafeDate(b.recebidoEm) || toSafeDate(b.periodoInicial);
      const lDate = toSafeDate(b.lidoEm) || toSafeDate(b.recebidoEm) || toSafeDate(b.periodoInicial);
      const cDate = toSafeDate(b.conferidoEm) || toSafeDate(b.recebidoEm) || toSafeDate(b.periodoInicial);

      const hasRecebido = Boolean(b.recebidoPor && b.recebidoPor.trim() !== '');
      const hasLido = Boolean(b.lidoPor && b.lidoPor.trim() !== '');
      const hasInformado = Boolean(b.conferidoPor && b.conferidoPor.trim() !== '');

      const rInRange = Boolean(rDate && (!startDate || rDate >= startDate) && (!endDate || startOfDay(rDate) <= endDate));
      const lInRange = Boolean(lDate && (!startDate || lDate >= startDate) && (!endDate || startOfDay(lDate) <= endDate));
      const cInRange = Boolean(cDate && (!startDate || cDate >= startDate) && (!endDate || startOfDay(cDate) <= endDate));

      // 1. Recebido Por: date of insertion is b.recebidoEm (Weight: 3%)
      if (hasRecebido && rInRange) {
        const rName = b.recebidoPor.trim();
        teamTotalWeightedPeriod += ensaios * WEIGHT_RECEBIDO;
        if (!selectedCollab || rName === selectedCollab) {
          ensureCollab(rName);
          productivity[rName].recebido += ensaios;
          productivity[rName].lotesRecebido += 1;
          productivity[rName].total += ensaios;
          productivity[rName].totalLotes += 1;
          productivity[rName].weightedTotal += ensaios * WEIGHT_RECEBIDO;

          totalEnsaiosReceivedPeriod += ensaios;
          totalBatchesReceivedPeriod += 1;
        }
      }

      // 2. Lido Por: date of insertion is b.lidoEm (Weight: 27%)
      if (hasLido && lInRange) {
        const lName = b.lidoPor.trim();
        teamTotalWeightedPeriod += ensaios * WEIGHT_LIDO;
        if (!selectedCollab || lName === selectedCollab) {
          ensureCollab(lName);
          productivity[lName].lido += ensaios;
          productivity[lName].lotesLido += 1;
          productivity[lName].total += ensaios;
          productivity[lName].totalLotes += 1;
          productivity[lName].weightedTotal += ensaios * WEIGHT_LIDO;

          totalEnsaiosLidoPeriod += ensaios;
          totalBatchesLidoPeriod += 1;

          if (rDate && lDate) {
            const diffRead = Math.max(0, differenceInDays(startOfDay(lDate), startOfDay(rDate)));
            readLeadTimeDaysSum += diffRead;
            readLeadTimeCount += 1;
            productivity[lName].leadTimeSum += diffRead;
            productivity[lName].leadTimeCount += 1;
          }
        }
      }

      // 3. Informado Por: date of insertion is b.conferidoEm (Weight: 70%)
      if (hasInformado && cInRange) {
        const cName = b.conferidoPor.trim();
        teamTotalWeightedPeriod += ensaios * WEIGHT_INFORMADO;
        if (!selectedCollab || cName === selectedCollab) {
          ensureCollab(cName);
          productivity[cName].informado += ensaios;
          productivity[cName].lotesInformado += 1;
          productivity[cName].total += ensaios;
          productivity[cName].totalLotes += 1;
          productivity[cName].weightedTotal += ensaios * WEIGHT_INFORMADO;

          totalEnsaiosFinished += ensaios;
          totalBatchesFinishedPeriod += 1;

          if (lDate && cDate) {
            const diffClose = Math.max(0, differenceInDays(startOfDay(cDate), startOfDay(lDate)));
            closeLeadTimeDaysSum += diffClose;
            closeLeadTimeCount += 1;
          }
          if (rDate && cDate) {
            const diffTotal = Math.max(0, differenceInDays(startOfDay(cDate), startOfDay(rDate)));
            totalCycleDaysSum += diffTotal;
            totalCycleCount += 1;
            productivity[cName].leadTimeSum += diffTotal;
            productivity[cName].leadTimeCount += 1;
          }

          // Delivery Quality (tracked for batches informed/concluded in this period using 10d + 7d Correios = 17d rule)
          const pacDelivery = evaluatePacDeliveryDeadline(b.periodoInicial, b.recebidoEm, b.ensaioForaDoPrazo);
          if (pacDelivery.isLate) {
            lateCount++;
          } else {
            onTimeCount++;
          }
        }
      }

      // Bottleneck / Funnel tracking for open batches in period
      if (!hasInformado) {
        if (hasLido && lInRange) {
          if (!selectedCollab || b.lidoPor.trim() === selectedCollab) {
            awaitingInformBatches += 1;
            awaitingInformEnsaios += ensaios;
            totalEnsaiosOpen += ensaios;
          }
        } else if (!hasLido && rInRange) {
          if (!selectedCollab || (hasRecebido && b.recebidoPor.trim() === selectedCollab)) {
            awaitingReadBatches += 1;
            awaitingReadEnsaios += ensaios;
            totalEnsaiosOpen += ensaios;
          }
        }
      }

      // Non-conformity Pareto tracking for batches active in the selected period
      if (rInRange || lInRange || cInRange) {
        const matchesCollabAny = !selectedCollab ||
          (hasRecebido && b.recebidoPor.trim() === selectedCollab) ||
          (hasLido && b.lidoPor.trim() === selectedCollab) ||
          (hasInformado && b.conferidoPor.trim() === selectedCollab);

        if (matchesCollabAny) {
          const ncListLocal = b.nonConformities || [];
          const ncListFirestore = ncMapByBatch.get(b.id) || [];
          const batchNCs = ncListLocal.length > 0 ? ncListLocal : ncListFirestore;

          batchNCs.forEach((nc: any) => {
            const configObj = (nonConformitiesConfigs || []).find((c: any) => c.id === nc.nao_conformidade_id);
            const reasonName = configObj?.name || nc.nao_conformidade_name || nc.nao_conformidade_id || 'Outro Enquadramento';
            if (!ncReasonCounts[reasonName]) {
              ncReasonCounts[reasonName] = { name: reasonName, occurrences: 0, platesCount: 0 };
            }
            ncReasonCounts[reasonName].occurrences += 1;
            const platesLen = Array.isArray(nc.placas) ? nc.placas.length : 1;
            ncReasonCounts[reasonName].platesCount += platesLen;
          });
        }
      }
    });

    // Sort collaborators primarily by weighted productivity score (3% Recebidos + 27% Lidos + 70% Informados)
    const productivityList = Object.entries(productivity).sort((a, b) => {
      return b[1].weightedTotal - a[1].weightedTotal || b[1].total - a[1].total || a[0].localeCompare(b[0]);
    });

    const grandTotalProduced = productivityList.reduce((acc, [, d]) => acc + d.total, 0);
    const grandTotalWeighted = productivityList.reduce((acc, [, d]) => acc + d.weightedTotal, 0);

    const topNonConformities = Object.values(ncReasonCounts)
      .sort((a, b) => b.platesCount - a.platesCount || b.occurrences - a.occurrences)
      .slice(0, 4);

    const totalFinished = onTimeCount + lateCount;
    const throughputRate = totalEnsaiosReceivedPeriod > 0
      ? Math.round((totalEnsaiosFinished / totalEnsaiosReceivedPeriod) * 100)
      : (totalEnsaiosFinished > 0 ? 100 : 0);

    const avgReadDays = readLeadTimeCount > 0 ? (readLeadTimeDaysSum / readLeadTimeCount).toFixed(1) : '0.0';
    const avgCloseDays = closeLeadTimeCount > 0 ? (closeLeadTimeDaysSum / closeLeadTimeCount).toFixed(1) : '0.0';
    const avgTotalCycleDays = totalCycleCount > 0 ? (totalCycleDaysSum / totalCycleCount).toFixed(1) : '0.0';

    return {
      productivity: productivityList,
      grandTotalProduced,
      grandTotalWeighted,
      teamTotalWeightedPeriod,
      onTimeCount,
      lateCount,
      totalFinished,
      totalEnsaiosFinished,
      totalBatchesFinishedPeriod,
      totalEnsaiosOpen,
      totalEnsaiosReceivedPeriod,
      totalBatchesReceivedPeriod,
      totalEnsaiosLidoPeriod,
      totalBatchesLidoPeriod,
      throughputRate,
      avgReadDays,
      avgCloseDays,
      avgTotalCycleDays,
      awaitingReadBatches,
      awaitingReadEnsaios,
      awaitingInformBatches,
      awaitingInformEnsaios,
      topNonConformities
    };
  }, [batches, selectedCollab, statsStartDate, statsEndDate, nonConformityRecords, nonConformitiesConfigs, WEIGHT_RECEBIDO, WEIGHT_LIDO, WEIGHT_INFORMADO]);

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200">
      {/* Filtros da Tela Estatísticas */}
      <div className="bg-white p-4 sm:p-6 rounded-xl border border-slate-200">
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-slate-100 pb-4">
            <div className="space-y-1">
              <h3 className="text-sm font-bold uppercase tracking-wider text-[#0F4C5C]">Filtros de Estatística & Desempenho</h3>
              <p className="text-xs text-slate-500">Selecione o período de análise de produtividade, nível do serviço e conformidade dos PACs.</p>
            </div>
            <div className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap gap-1 bg-slate-50 p-1 rounded-xl shrink-0">
              <button
                onClick={() => setFilterPreset('30days')}
                className={cn(
                  "min-h-[36px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0",
                  filterPreset === '30days' ? "bg-white text-[#0F4C5C] shadow-sm" : "text-slate-500 hover:text-[#0F4C5C]"
                )}
              >
                Últimos 30 Dias
              </button>
              <button
                onClick={() => setFilterPreset('period')}
                className={cn(
                  "min-h-[36px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0",
                  filterPreset === 'period' ? "bg-white text-[#0F4C5C] shadow-sm" : "text-slate-500 hover:text-[#0F4C5C]"
                )}
              >
                Por Período
              </button>
              <button
                onClick={() => setFilterPreset('year')}
                className={cn(
                  "min-h-[36px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0",
                  filterPreset === 'year' ? "bg-white text-[#0F4C5C] shadow-sm" : "text-slate-500 hover:text-[#0F4C5C]"
                )}
              >
                Por Ano
              </button>
              <button
                onClick={() => setFilterPreset('month')}
                className={cn(
                  "min-h-[36px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0",
                  filterPreset === 'month' ? "bg-white text-[#0F4C5C] shadow-sm" : "text-slate-500 hover:text-[#0F4C5C]"
                )}
              >
                Por Mês
              </button>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row gap-6 items-end justify-between">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 flex-1 w-full">
              {/* Filtro por Colaborador */}
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase text-[#0F4C5C]">Filtrar por Colaborador</label>
                <select
                  className="w-full p-3 bg-slate-50 border-none rounded-xl text-sm focus:ring-2 focus:ring-[#0F4C5C]/20 focus:outline-none font-medium text-gray-700"
                  value={selectedCollab}
                  onChange={(e) => setSelectedCollab(e.target.value)}
                >
                  <option value="">Todos os Colaboradores</option>
                  {collabsWithProductionInPeriod.map(name => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                  {collabsWithProductionInPeriod.length === 0 && (
                    <option disabled value="">Nenhum colaborador com produção</option>
                  )}
                </select>
              </div>

              {/* Dynamic controls based on filterPreset */}
              {filterPreset === 'period' && (
                <>
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase text-[#0F4C5C]">Período Inicial</label>
                    <input
                      type="date"
                      className="w-full p-3 bg-slate-50 border-none rounded-xl text-sm focus:ring-2 focus:ring-[#0F4C5C]/20 focus:outline-none font-medium text-gray-700"
                      value={statsStartDate}
                      onChange={(e) => setStatsStartDate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase text-[#0F4C5C]">Período Final</label>
                    <input
                      type="date"
                      className="w-full p-3 bg-slate-50 border-none rounded-xl text-sm focus:ring-2 focus:ring-[#0F4C5C]/20 focus:outline-none font-medium text-gray-700"
                      value={statsEndDate}
                      onChange={(e) => setStatsEndDate(e.target.value)}
                    />
                  </div>
                </>
              )}

              {filterPreset === '30days' && (
                <div className="md:col-span-2 space-y-2">
                  <label className="text-xs font-bold uppercase text-[#0F4C5C]">Período Selecionado (Automático)</label>
                  <div className="w-full p-3 bg-gray-50 border border-gray-100 rounded-xl text-sm text-slate-600 font-medium">
                    De <span className="font-bold underline">{format(parseLocalDate(statsStartDate), 'dd/MM/yyyy')}</span> até <span className="font-bold underline">{format(parseLocalDate(statsEndDate), 'dd/MM/yyyy')}</span> (Últimos 30 dias)
                  </div>
                </div>
              )}

              {filterPreset === 'year' && (
                <>
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase text-[#0F4C5C]">Selecionar Ano</label>
                    <select
                      className="w-full p-3 bg-slate-50 border-none rounded-xl text-sm focus:ring-2 focus:ring-[#0F4C5C]/20 focus:outline-none font-medium text-gray-700"
                      value={selectedYear}
                      onChange={(e) => setSelectedYear(Number(e.target.value))}
                    >
                      {[currentYear, currentYear - 1, currentYear - 2, currentYear - 3].map(y => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase text-[#0F4C5C]">Período do Ano</label>
                    <div className="w-full h-[48px] flex items-center px-4 bg-gray-50 border border-gray-100 rounded-xl text-xs text-slate-600 font-medium whitespace-nowrap overflow-hidden text-ellipsis">
                      {format(parseLocalDate(statsStartDate), 'dd/MM/yyyy')} - {format(parseLocalDate(statsEndDate), 'dd/MM/yyyy')}
                    </div>
                  </div>
                </>
              )}

              {filterPreset === 'month' && (
                <>
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase text-[#0F4C5C]">Selecionar Mês</label>
                    <select
                      className="w-full p-3 bg-slate-50 border-none rounded-xl text-sm focus:ring-2 focus:ring-[#0F4C5C]/20 focus:outline-none font-medium text-gray-700"
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(Number(e.target.value))}
                    >
                      {['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'].map((m, idx) => (
                        <option key={idx} value={idx}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase text-[#0F4C5C]">Selecionar Ano</label>
                    <select
                      className="w-full p-3 bg-slate-50 border-none rounded-xl text-sm focus:ring-2 focus:ring-[#0F4C5C]/20 focus:outline-none font-medium text-gray-700"
                      value={selectedYear}
                      onChange={(e) => setSelectedYear(Number(e.target.value))}
                    >
                      {[currentYear, currentYear - 1, currentYear - 2, currentYear - 3].map(y => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </div>

            {/* Clear button if customized */}
            {(selectedCollab || filterPreset !== '30days' || selectedYear !== currentYear || selectedMonth !== new Date().getMonth()) && (
              <button
                onClick={() => {
                  setSelectedCollab('');
                  setFilterPreset('30days');
                  setSelectedYear(currentYear);
                  setSelectedMonth(new Date().getMonth());
                }}
                className="w-full lg:w-auto px-6 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs rounded-xl transition-all h-[44px] shrink-0 cursor-pointer"
              >
                Limpar Filtros
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 1. FAIXA EXECUTIVA DE KPIS DA OPERAÇÃO (Padrão Dashboard) */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden" aria-label="Indicadores executivos do período">
        <div className="grid grid-cols-2 lg:grid-cols-4">
          {/* KPI 1: Taxa de Vazão (Throughput) */}
          <div className="p-3.5 sm:p-5 border-b border-r border-slate-200 lg:border-b-0">
            <p className="text-[11px] sm:text-xs font-medium text-slate-500">Taxa de Vazão</p>
            <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5 mt-1">
              <p className={cn(
                "text-xl sm:text-[28px] font-mono font-semibold tabular-nums leading-tight",
                computedStats.throughputRate >= 90
                  ? "text-[#0F4C5C]"
                  : computedStats.throughputRate >= 70
                    ? "text-amber-700"
                    : "text-rose-700"
              )}>
                {computedStats.throughputRate}%
              </p>
              <span className={cn(
                "text-[11px] font-medium",
                computedStats.throughputRate >= 100
                  ? "text-emerald-700"
                  : computedStats.throughputRate >= 80
                    ? "text-[#0F4C5C]"
                    : "text-amber-700"
              )}>
                · {computedStats.throughputRate >= 100 ? 'Fila reduzindo' : 'Em fluxo'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              <span className="font-mono tabular-nums font-medium text-slate-600">
                {computedStats.totalEnsaiosFinished.toLocaleString('pt-BR')}
              </span>{' '}
              informados de{' '}
              <span className="font-mono tabular-nums font-medium text-slate-600">
                {computedStats.totalEnsaiosReceivedPeriod.toLocaleString('pt-BR')}
              </span>{' '}
              recebidos
            </p>
          </div>

          {/* KPI 2: Tempo Médio até Leitura */}
          <div className="p-3.5 sm:p-5 border-b border-slate-200 lg:border-b-0 lg:border-r">
            <p className="text-[11px] sm:text-xs font-medium text-slate-500">Nível de Serviço: Recebido → Lido</p>
            <div className="flex items-baseline gap-1.5 mt-1">
              <p className="text-xl sm:text-[28px] font-mono font-semibold text-slate-900 tabular-nums leading-tight">
                {computedStats.avgReadDays}
              </p>
              <span className="text-xs font-medium text-slate-400">dias</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Média até a leitura (
              <span className="font-mono tabular-nums font-medium text-slate-600">
                {computedStats.totalBatchesLidoPeriod}
              </span>{' '}
              {computedStats.totalBatchesLidoPeriod === 1 ? 'lote' : 'lotes'})
            </p>
          </div>

          {/* KPI 3: Tempo Médio de Fechamento */}
          <div className="p-3.5 sm:p-5 border-r border-slate-200">
            <p className="text-[11px] sm:text-xs font-medium text-slate-500">Nível de Serviço: Lido → Informado</p>
            <div className="flex items-baseline gap-1.5 mt-1">
              <p className="text-xl sm:text-[28px] font-mono font-semibold text-emerald-700 tabular-nums leading-tight">
                {computedStats.avgCloseDays}
              </p>
              <span className="text-xs font-medium text-slate-400">dias</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Ciclo total:{' '}
              <span className="font-mono tabular-nums font-medium text-slate-600">
                {computedStats.avgTotalCycleDays} dias
              </span>
            </p>
          </div>

          {/* KPI 4: Gargalo Atual (Aguardando Fechamento) */}
          <div className="p-3.5 sm:p-5">
            <p className="text-[11px] sm:text-xs font-medium text-slate-500">Pendências de Fluxo</p>
            <div className="flex items-baseline gap-1.5 mt-1">
              <p className={cn(
                "text-xl sm:text-[28px] font-mono font-semibold tabular-nums leading-tight",
                (computedStats.awaitingReadBatches + computedStats.awaitingInformBatches) > 0
                  ? "text-amber-700"
                  : "text-slate-900"
              )}>
                {(computedStats.awaitingReadBatches + computedStats.awaitingInformBatches).toLocaleString('pt-BR')}
              </p>
              <span className="text-xs font-medium text-slate-400">
                {(computedStats.awaitingReadBatches + computedStats.awaitingInformBatches) === 1 ? 'lote' : 'lotes'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              <span className="font-mono tabular-nums font-medium text-amber-700">
                {computedStats.awaitingReadBatches}
              </span>{' '}
              s/ leitura ·{' '}
              <span className="font-mono tabular-nums font-medium text-[#0F4C5C]">
                {computedStats.awaitingInformBatches}
              </span>{' '}
              lidos s/ informar
            </p>
          </div>
        </div>
      </section>

      {/* 2. BLOCO CENTRAL: PRODUTIVIDADE POR COLABORADOR (2/3) + SAÚDE DO FLUXO & SLA (1/3) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Productivity by Collaborator x Activity */}
        <div className="lg:col-span-2 bg-white rounded-xl p-6 sm:p-7 border border-slate-200 flex flex-col justify-between">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <BarChart3 className="text-[#0F4C5C] shrink-0" size={22} />
                <div>
                  <h3 className="text-lg sm:text-xl font-display font-bold tracking-tight text-slate-900">Produtividade por Atividade</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Apuração ponderada por complexidade da etapa (Recebidos: <span className="font-mono tabular-nums">{weightRecebidoLabel}</span>, Lidos: <span className="font-mono tabular-nums">{weightLidoLabel}</span>, Informados: <span className="font-mono tabular-nums">{weightInformadoLabel}</span>) pelas datas de inserção.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                {selectedCollab && (
                  <button
                    onClick={() => setSelectedCollab('')}
                    className="text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Filtrado: <strong className="text-slate-900">{selectedCollab}</strong></span>
                    <X size={13} />
                  </button>
                )}
                {isUserAdmin && onEditProductivityWeights && (
                  <button
                    type="button"
                    onClick={onEditProductivityWeights}
                    className="text-xs font-semibold text-[#0F4C5C] bg-slate-50 hover:bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <SlidersHorizontal size={13} />
                    <span>Ajustar Pesos</span>
                  </button>
                )}
              </div>
            </div>

            {/* Faixa de Pesos de Avaliação por Etapa */}
            <div className="mb-5 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-600 text-[11px]">
                Pesos na participação:
              </span>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium">
                <span className="text-amber-800">
                  Recebidos <span className="font-mono font-semibold tabular-nums">{weightRecebidoLabel}</span>
                </span>
                <span className="text-slate-300">·</span>
                <span className="text-blue-800">
                  Lidos <span className="font-mono font-semibold tabular-nums">{weightLidoLabel}</span>
                </span>
                <span className="text-slate-300">·</span>
                <span className="text-emerald-800">
                  Informados <span className="font-mono font-semibold tabular-nums">{weightInformadoLabel}</span>
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="text-[11px] font-medium text-slate-500 border-b border-slate-200">
                    <th className="pb-3.5">Colaborador</th>
                    <th className="pb-3.5 text-center">
                      Recebidos
                      <span className="block text-[10px] font-mono tabular-nums text-amber-700 font-medium">Peso {weightRecebidoLabel}</span>
                    </th>
                    <th className="pb-3.5 text-center">
                      Lidos
                      <span className="block text-[10px] font-mono tabular-nums text-blue-700 font-medium">Peso {weightLidoLabel}</span>
                    </th>
                    <th className="pb-3.5 text-center">
                      Informados
                      <span className="block text-[10px] font-mono tabular-nums text-emerald-700 font-medium">Peso {weightInformadoLabel}</span>
                    </th>
                    <th className="pb-3.5 text-center">
                      Score Ponderado
                      <span className="block text-[10px] text-slate-400 font-normal">bruto / ações</span>
                    </th>
                    <th className="pb-3.5 text-right">
                      Participação
                      <span className="block text-[10px] text-slate-400 font-normal">ponderada</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {computedStats.productivity.map(([name, data]: [string, any]) => {
                    const denominator = computedStats.teamTotalWeightedPeriod > 0
                      ? computedStats.teamTotalWeightedPeriod
                      : computedStats.grandTotalWeighted;
                    const rawShare = denominator > 0
                      ? (data.weightedTotal / denominator) * 100
                      : 0;
                    const shareFormatted = rawShare.toLocaleString('pt-BR', {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1
                    });
                    const avgCollabDays = data.leadTimeCount > 0
                      ? (data.leadTimeSum / data.leadTimeCount).toFixed(1)
                      : null;

                    const ptsRecebido = (data.recebido || 0) * WEIGHT_RECEBIDO;
                    const ptsLido = (data.lido || 0) * WEIGHT_LIDO;
                    const ptsInformado = (data.informado || 0) * WEIGHT_INFORMADO;

                    return (
                      <tr
                        key={name}
                        onClick={() => setSelectedCollab(selectedCollab === name ? '' : name)}
                        title="Clique para filtrar este colaborador"
                        className={cn(
                          "group hover:bg-slate-50/60 transition-colors cursor-pointer",
                          selectedCollab === name && "bg-slate-50"
                        )}
                      >
                        <td className="py-3.5 pr-2">
                          <div className="font-semibold text-slate-900 text-sm">{name}</div>
                          {avgCollabDays !== null && (
                            <span className="text-[11px] text-slate-400 block">
                              Média: <span className="font-mono tabular-nums">{avgCollabDays}d</span> por lote
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 text-center">
                          <span className="px-2 py-0.5 bg-amber-50 text-amber-800 rounded-md text-xs font-mono font-semibold tabular-nums inline-block">
                            {(data.recebido || 0).toLocaleString('pt-BR')}
                          </span>
                          <span className="block text-[10px] text-slate-400 mt-0.5 font-mono tabular-nums">
                            {data.lotesRecebido || 0} {data.lotesRecebido === 1 ? 'lote' : 'lotes'} · {ptsRecebido.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} pts
                          </span>
                        </td>
                        <td className="py-3.5 text-center">
                          <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-md text-xs font-mono font-semibold tabular-nums inline-block">
                            {(data.lido || 0).toLocaleString('pt-BR')}
                          </span>
                          <span className="block text-[10px] text-slate-400 mt-0.5 font-mono tabular-nums">
                            {data.lotesLido || 0} {data.lotesLido === 1 ? 'lote' : 'lotes'} · {ptsLido.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} pts
                          </span>
                        </td>
                        <td className="py-3.5 text-center">
                          <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-md text-xs font-mono font-semibold tabular-nums inline-block">
                            {(data.informado || 0).toLocaleString('pt-BR')}
                          </span>
                          <span className="block text-[10px] text-slate-400 mt-0.5 font-mono tabular-nums">
                            {data.lotesInformado || 0} {data.lotesInformado === 1 ? 'lote' : 'lotes'} · {ptsInformado.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} pts
                          </span>
                        </td>
                        <td className="py-3.5 text-center">
                          <span className="px-2 py-0.5 bg-[#ECF6F8] text-[#0F4C5C] rounded-md text-xs font-mono font-semibold tabular-nums inline-block">
                            {data.weightedTotal.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} pts
                          </span>
                          <span className="block text-[10px] text-slate-400 mt-0.5 font-mono tabular-nums">
                            Bruto: {(data.total || 0).toLocaleString('pt-BR')} ({data.totalLotes || 0} ações)
                          </span>
                        </td>
                        <td className="py-3.5 pl-2 text-right min-w-[115px]">
                          <div className="flex items-center justify-end gap-2">
                            <span className="text-xs font-mono font-semibold tabular-nums text-slate-800">{shareFormatted}%</span>
                          </div>
                          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-1">
                            <div
                              className="bg-[#0F4C5C] h-full rounded-full transition-all duration-300"
                              style={{ width: `${Math.min(100, rawShare)}%` }}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {computedStats.productivity.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-slate-400 italic">
                        Nenhuma atividade registrada para este período / filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
                {computedStats.productivity.length > 1 && (
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900">
                      <td className="py-3.5 pl-2 text-[11px] font-semibold text-[#0F4C5C]">
                        Total da Equipe (<span className="font-mono tabular-nums">{computedStats.productivity.length}</span>)
                      </td>
                      <td className="py-3.5 text-center text-amber-800 font-mono tabular-nums">
                        {computedStats.totalEnsaiosReceivedPeriod.toLocaleString('pt-BR')}
                        <span className="block text-[10px] font-normal text-slate-500">
                          {computedStats.totalBatchesReceivedPeriod} lotes · {(computedStats.totalEnsaiosReceivedPeriod * WEIGHT_RECEBIDO).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} pts
                        </span>
                      </td>
                      <td className="py-3.5 text-center text-blue-800 font-mono tabular-nums">
                        {computedStats.totalEnsaiosLidoPeriod.toLocaleString('pt-BR')}
                        <span className="block text-[10px] font-normal text-slate-500">
                          {computedStats.totalBatchesLidoPeriod} lotes · {(computedStats.totalEnsaiosLidoPeriod * WEIGHT_LIDO).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} pts
                        </span>
                      </td>
                      <td className="py-3.5 text-center text-emerald-800 font-mono tabular-nums">
                        {computedStats.totalEnsaiosFinished.toLocaleString('pt-BR')}
                        <span className="block text-[10px] font-normal text-slate-500">
                          {computedStats.totalBatchesFinishedPeriod} lotes · {(computedStats.totalEnsaiosFinished * WEIGHT_INFORMADO).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} pts
                        </span>
                      </td>
                      <td className="py-3.5 text-center text-[#0F4C5C] font-mono tabular-nums">
                        {computedStats.grandTotalWeighted.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} pts
                        <span className="block text-[10px] font-normal text-slate-500">
                          Bruto: {computedStats.grandTotalProduced.toLocaleString('pt-BR')}
                        </span>
                      </td>
                      <td className="py-3.5 pr-2 text-right text-[#0F4C5C] font-mono tabular-nums">100,0%</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>Dica: clique no nome de um colaborador na tabela para filtrar seus indicadores.</span>
            <span className="font-mono tabular-nums">Fórmula: (Rec × 0,03) + (Lid × 0,27) + (Inf × 0,70)</span>
          </div>
        </div>

        {/* Painel Substituto: Saúde do Fluxo, SLA & Top Não-Conformidades */}
        <div className="bg-white rounded-xl p-6 sm:p-7 border border-slate-200 flex flex-col justify-between space-y-6">
          {/* Sub-bloco 1: Funil de Tramitação de Lotes */}
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <History className="text-[#0F4C5C] shrink-0" size={20} />
              <div>
                <h3 className="text-lg font-display font-bold tracking-tight text-slate-900">Fluxo & Nível de Serviço</h3>
                <p className="text-[11px] text-slate-500">Situação dos lotes movimentados no período</p>
              </div>
            </div>

            <div className="space-y-2.5">
              {/* Etapa 1: Aguardando Leitura */}
              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                  <div>
                    <span className="text-xs font-semibold text-slate-900 block">Aguardando Leitura</span>
                    <span className="text-[10px] text-slate-500">Recebidos, mas sem leitor</span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-sm font-mono font-semibold tabular-nums text-amber-700">{computedStats.awaitingReadBatches} lotes</span>
                  <span className="block text-[10px] text-slate-500 font-mono tabular-nums">{computedStats.awaitingReadEnsaios.toLocaleString('pt-BR')} ensaios</span>
                </div>
              </div>

              {/* Etapa 2: Aguardando Informação */}
              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-2 h-2 rounded-full bg-[#0F4C5C] shrink-0" />
                  <div>
                    <span className="text-xs font-semibold text-slate-900 block">Aguardando Informação</span>
                    <span className="text-[10px] text-slate-500">Lidos, pendentes de baixa</span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-sm font-mono font-semibold tabular-nums text-[#0F4C5C]">{computedStats.awaitingInformBatches} lotes</span>
                  <span className="block text-[10px] text-slate-500 font-mono tabular-nums">{computedStats.awaitingInformEnsaios.toLocaleString('pt-BR')} ensaios</span>
                </div>
              </div>

              {/* Etapa 3: Finalizados (No Prazo vs Atrasados) */}
              <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                    <div>
                      <span className="text-xs font-semibold text-slate-900 block">Concluídos / Informados</span>
                      <span className="text-[10px] text-slate-500">
                        <span className="font-mono font-semibold tabular-nums text-emerald-700">
                          {computedStats.totalFinished > 0 ? Math.round((computedStats.onTimeCount / computedStats.totalFinished) * 100) : 100}%
                        </span>{' '}
                        no prazo PAC (<span className="font-mono tabular-nums">10d + 7d = 17d</span>)
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-sm font-mono font-semibold tabular-nums text-emerald-700">{computedStats.totalFinished} lotes</span>
                    <span className="block text-[10px] text-slate-500 font-mono tabular-nums">{computedStats.totalEnsaiosFinished.toLocaleString('pt-BR')} ensaios</span>
                  </div>
                </div>

                {/* Barra de proporção No Prazo vs Atrasado */}
                <div className="w-full h-1.5 bg-rose-200 rounded-full overflow-hidden flex">
                  <div
                    className="bg-emerald-600 h-full transition-all duration-300"
                    style={{
                      width: `${computedStats.totalFinished > 0 ? (computedStats.onTimeCount / computedStats.totalFinished) * 100 : 100}%`
                    }}
                  />
                </div>
                <div className="flex justify-between text-[10px] font-medium pt-0.5">
                  <span className="text-emerald-700">No prazo (≤17d): <span className="font-mono font-semibold tabular-nums">{computedStats.onTimeCount}</span></span>
                  <span className="text-rose-700">Fora do prazo (&gt;17d): <span className="font-mono font-semibold tabular-nums">{computedStats.lateCount}</span></span>
                </div>
              </div>
            </div>
          </div>

          {/* Sub-bloco 2: Top Motivos de Não-Conformidades no Período */}
          <div className="pt-5 border-t border-slate-100 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                Principais Não-Conformidades
              </span>
              <span className="text-[11px] text-slate-400">No período</span>
            </div>

            {computedStats.topNonConformities.length > 0 ? (
              <div className="space-y-2">
                {computedStats.topNonConformities.map((nc, idx) => (
                  <div key={nc.name} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded-md bg-rose-50 text-rose-700 text-[10px] font-mono font-semibold tabular-nums flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-xs font-medium text-slate-800 truncate" title={nc.name}>
                        {nc.name}
                      </span>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xs font-mono font-semibold tabular-nums text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md">
                        {nc.platesCount} {nc.platesCount === 1 ? 'placa' : 'placas'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-400 italic">
                Nenhuma não-conformidade apontada nos lotes deste período.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3. CENTRAL UNIFICADA DE DESEMPENHO, VOLUME E CONFORMIDADE POR PAC */}
      <PacUnifiedAnalyticsSection
        batches={batches}
        pacs={pacs}
        nonConformityRecords={nonConformityRecords}
        nonConformitiesConfigs={nonConformitiesConfigs}
        generatedNotifications={generatedNotifications}
        notificationTypes={notificationTypes}
        statsStartDate={statsStartDate}
        statsEndDate={statsEndDate}
        defaultStatsStart={defaultStatsStart}
        defaultStatsEnd={defaultStatsEnd}
      />
    </div>
  );
}

interface PacUnifiedAnalyticsSectionProps {
  batches: any[];
  pacs: any[];
  nonConformityRecords?: any[];
  nonConformitiesConfigs?: any[];
  generatedNotifications?: any[];
  notificationTypes?: any[];
  statsStartDate: string;
  statsEndDate: string;
  defaultStatsStart: string;
  defaultStatsEnd: string;
}

function PacUnifiedAnalyticsSection({
  batches,
  pacs,
  nonConformityRecords = [],
  nonConformitiesConfigs = [],
  generatedNotifications = [],
  notificationTypes = [],
  statsStartDate,
  statsEndDate,
  defaultStatsStart,
  defaultStatsEnd
}: PacUnifiedAnalyticsSectionProps) {
  const [viewMode, setViewMode] = useState<'ranking' | 'evolution'>('ranking');
  const [complianceTab, setComplianceTab] = useState<'all' | 'compliant' | 'nonCompliant' | 'highRisk' | 'inactive'>('all');
  const [pacSortOrder, setPacSortOrder] = useState<'score_asc' | 'score_desc' | 'ensaios_desc' | 'nc_desc' | 'leadtime_desc' | 'alphabetical'>('ensaios_desc');
  const [searchTerm, setSearchTerm] = useState('');
  const [copied, setCopied] = useState(false);
  const [selectedPacForModal, setSelectedPacForModal] = useState<any | null>(null);
  const [selectedPacEvolution, setSelectedPacEvolution] = useState<string>('all');

  // Compute complete KPIs per PAC in the selected period + historical regularity & regulatory risk
  const pacMetrics = useMemo(() => {
    const configPacNames = (pacs || []).map((p: any) => p.name || p.id).filter(Boolean);
    const batchPacNames = (batches || []).map((b: any) => b.pac).filter(Boolean);
    const allPacNames = Array.from(new Set([...configPacNames, ...batchPacNames])).sort((a, b) => a.localeCompare(b));

    const startDate = statsStartDate ? startOfDay(parseLocalDate(statsStartDate)) : null;
    const endDate = statsEndDate ? startOfDay(parseLocalDate(statsEndDate)) : null;
    const now = startOfDay(new Date());

    // Build NC Map by batch ID once
    const ncMapByBatch = new Map<string, any[]>();
    (nonConformityRecords || []).forEach((nc: any) => {
      if (nc.recebimento_lote_id) {
        const list = ncMapByBatch.get(nc.recebimento_lote_id) || [];
        list.push(nc);
        ncMapByBatch.set(nc.recebimento_lote_id, list);
      }
    });

    // Build set of already notified batch IDs
    const notifiedBatchIds = new Set<string>();
    (generatedNotifications || []).forEach((n: any) => {
      (n.batches || []).forEach((nb: any) => {
        if (nb?.id) notifiedBatchIds.add(nb.id);
      });
    });

    // Determine delay repetition threshold from configured notification rules (default 4)
    let delayLimitRepetitions = 4;
    let errorRateThreshold = 10;
    (notificationTypes || []).forEach((nt: any) => {
      if (nt?.rule?.active) {
        if (nt.rule.regraAtraso_ativa && typeof nt.rule.regraAtraso_limiteRepeticoes === 'number' && nt.rule.regraAtraso_limiteRepeticoes > 0) {
          delayLimitRepetitions = nt.rule.regraAtraso_limiteRepeticoes;
        }
        if (nt.rule.criterioA_ativo && typeof nt.rule.criterioA_limite === 'number' && nt.rule.criterioA_limite > 0) {
          errorRateThreshold = nt.rule.criterioA_limite;
        }
      }
    });

    // Filter batches belonging to the selected statistics period (by recebidoEm)
    const periodBatches = batches.filter(b => {
      const dateObj = toSafeDate(b.recebidoEm) || toSafeDate(b.periodoInicial);
      if (!dateObj) return false;
      if (startDate && dateObj < startDate) return false;
      if (endDate && startOfDay(dateObj) > endDate) return false;
      return true;
    });

    const results = allPacNames.map(pacName => {
      const pacBatches = periodBatches.filter(b => b.pac === pacName);
      const allHistoricalPacBatches = batches.filter(b => b.pac === pacName);
      const totalBatches = pacBatches.length;
      let totalEnsaiosDelivered = 0;
      let totalEnsaios = 0;

      let ncCount = 0;
      let ncPlatesCount = 0;
      let delayCount = 0;
      let baseOnTimeCount = 0; // <= 10 days
      let correiosToleranceCount = 0; // 11 to 17 days
      let cleanBatchesCount = 0; // 0 NCs and 0 delay

      let deliveryDaysSum = 0;
      let deliveryDaysCount = 0;

      const ncReasonMap: Record<string, { name: string; plates: number; occurrences: number }> = {};

      pacBatches.forEach(b => {
        const numEns = Number(b.numEnsaios) || 0;
        totalEnsaios += numEns;

        const isFinished = (b.conferidoPor && b.conferidoPor.trim() !== '') || b.status === 'FINALIZADO';
        if (isFinished) {
          totalEnsaiosDelivered += numEns;
        }

        const ncListLocal = b.nonConformities || [];
        const ncListFirestore = ncMapByBatch.get(b.id) || [];
        const batchNCs = ncListLocal.length > 0 ? ncListLocal : ncListFirestore;

        let hasBatchNc = false;
        if (batchNCs.length > 0) {
          hasBatchNc = true;
          ncCount += batchNCs.length;
          batchNCs.forEach((ncItem: any) => {
            const platesLen = Array.isArray(ncItem.placas) && ncItem.placas.length > 0 ? ncItem.placas.length : 1;
            ncPlatesCount += platesLen;
            const cfg = (nonConformitiesConfigs || []).find((c: any) => c.id === ncItem.nao_conformidade_id);
            const reasonName = cfg?.name || ncItem.nao_conformidade_name || ncItem.nao_conformidade_id || 'Outro Enquadramento';
            if (!ncReasonMap[reasonName]) {
              ncReasonMap[reasonName] = { name: reasonName, plates: 0, occurrences: 0 };
            }
            ncReasonMap[reasonName].plates += platesLen;
            ncReasonMap[reasonName].occurrences += 1;
          });
        }

        // Check PAC Delivery Deadline (Rule: 10d from periodoInicial + 7d Correios tolerance = 17 days to recebidoEm)
        const pacDelivery = evaluatePacDeliveryDeadline(b.periodoInicial, b.recebidoEm, b.ensaioForaDoPrazo);
        if (pacDelivery.elapsedDays !== null && pacDelivery.elapsedDays >= 0) {
          deliveryDaysSum += pacDelivery.elapsedDays;
          deliveryDaysCount += 1;
        }

        if (pacDelivery.isLate) {
          delayCount++;
        } else if (pacDelivery.isWithinCorreiosTolerance) {
          correiosToleranceCount++;
        } else {
          baseOnTimeCount++;
        }

        if (!hasBatchNc && !pacDelivery.isLate) {
          cleanBatchesCount++;
        }
      });

      const isFullyCompliant = ncCount === 0 && delayCount === 0;
      const errorRatePercent = totalEnsaios > 0 ? Number(((ncPlatesCount / totalEnsaios) * 100).toFixed(2)) : 0;
      const cleanBatchesRatePercent = totalBatches > 0 ? Math.round((cleanBatchesCount / totalBatches) * 100) : 100;
      const onTimeDeliveryRatePercent = totalBatches > 0 ? Math.round(((totalBatches - delayCount) / totalBatches) * 100) : 100;
      const avgDeliveryDays = deliveryDaysCount > 0 ? Number((deliveryDaysSum / deliveryDaysCount).toFixed(1)) : null;

      // Top #1 Non-conformity reason for this PAC in the period
      const sortedReasons = Object.values(ncReasonMap).sort((a, b) => b.plates - a.plates || b.occurrences - a.occurrences);
      const topNcReason = sortedReasons.length > 0 ? sortedReasons[0] : null;

      // KPI 4: Regulatory Risk / Notification Proximity (evaluated on unnotified batches + period metrics)
      const unnotifiedLateBatches = allHistoricalPacBatches.filter(b => {
        if (notifiedBatchIds.has(b.id)) return false;
        const evalRes = evaluatePacDeliveryDeadline(b.periodoInicial, b.recebidoEm, b.ensaioForaDoPrazo);
        return evalRes.isLate;
      });
      const unnotifiedLateCount = unnotifiedLateBatches.length;

      const pacNotifications = (generatedNotifications || []).filter(
        (n: any) => n.pac_name === pacName || n.pac_id === pacName
      );
      const notificationsCount = pacNotifications.length;
      const defensesCount = pacNotifications.filter((n: any) => n.status === 'DEFESA_APRESENTADA' || n.defenseText).length;

      // Risk level:
      // HIGH: unnotifiedLateCount >= delayLimitRepetitions OR errorRatePercent >= errorRateThreshold
      // MEDIUM: unnotifiedLateCount === delayLimitRepetitions - 1 OR (unnotifiedLateCount >= 2) OR errorRatePercent >= (errorRateThreshold * 0.6)
      // LOW: otherwise
      let regulatoryRiskLevel: 'ALTO' | 'MODERADO' | 'BAIXO' = 'BAIXO';
      let regulatoryRiskLabel = 'Regular';
      if (unnotifiedLateCount >= delayLimitRepetitions || errorRatePercent >= errorRateThreshold) {
        regulatoryRiskLevel = 'ALTO';
        regulatoryRiskLabel = unnotifiedLateCount >= delayLimitRepetitions
          ? `Gatilho Atraso (${unnotifiedLateCount}/${delayLimitRepetitions})`
          : `Erro ≥ ${errorRateThreshold}% (${errorRatePercent}%)`;
      } else if (unnotifiedLateCount >= Math.max(2, delayLimitRepetitions - 1) || errorRatePercent >= errorRateThreshold * 0.5 || delayCount > 0 || ncPlatesCount > 0) {
        regulatoryRiskLevel = 'MODERADO';
        regulatoryRiskLabel = unnotifiedLateCount > 0
          ? `${unnotifiedLateCount}/${delayLimitRepetitions} Atrasos Acum.`
          : `Monitoramento (${errorRatePercent}% erro)`;
      }

      // KPI 5: Regularity / Days since last shipment (considering only PACs with movement in the current year)
      let lastReceiptDate: Date | null = null;
      let hasCurrentYearActivity = false;
      const currentYear = now.getFullYear();
      allHistoricalPacBatches.forEach(b => {
        const d = toSafeDate(b.recebidoEm) || toSafeDate(b.periodoFinal) || toSafeDate(b.periodoInicial);
        if (d) {
          if (d.getFullYear() === currentYear) {
            hasCurrentYearActivity = true;
          }
          if (!lastReceiptDate || d.getTime() > lastReceiptDate.getTime()) {
            lastReceiptDate = d;
          }
        }
      });
      const daysSinceLastDelivery = lastReceiptDate
        ? Math.max(0, differenceInDays(now, startOfDay(lastReceiptDate)))
        : null;
      // Regra (Opção B): Considera apenas PACs que já tiveram movimentação no ano vigente e estão há mais de 30 dias sem enviar novo lote
      const isInactiveAlert = hasCurrentYearActivity && daysSinceLastDelivery !== null && daysSinceLastDelivery > 30;

      // KPI 1: PAC Quality Score (0 to 100) & Concept (A / B / C)
      // 60 points for Technical Quality (penalizes errorRatePercent) + 40 points for Punctuality (10d+7d=17d rule)
      const technicalScore = Math.max(0, 60 - (errorRatePercent * 6));
      const punctualityScore = (onTimeDeliveryRatePercent / 100) * 40;
      const qualityScore = totalBatches > 0 ? Math.round(Math.min(100, Math.max(0, technicalScore + punctualityScore))) : 100;
      const qualityConcept: 'A' | 'B' | 'C' =
        qualityScore >= 90 && regulatoryRiskLevel !== 'ALTO'
          ? 'A'
          : qualityScore >= 75 && regulatoryRiskLevel !== 'ALTO'
            ? 'B'
            : 'C';

      return {
        pac: pacName,
        totalBatches,
        totalEnsaios,
        totalEnsaiosDelivered,
        ncCount,
        ncPlatesCount,
        errorRatePercent,
        delayCount,
        baseOnTimeCount,
        correiosToleranceCount,
        cleanBatchesCount,
        cleanBatchesRatePercent,
        onTimeDeliveryRatePercent,
        avgDeliveryDays,
        topNcReason,
        sortedReasons,
        unnotifiedLateCount,
        delayLimitRepetitions,
        notificationsCount,
        defensesCount,
        regulatoryRiskLevel,
        regulatoryRiskLabel,
        lastReceiptDate,
        daysSinceLastDelivery,
        hasCurrentYearActivity,
        isInactiveAlert,
        qualityScore,
        qualityConcept,
        isFullyCompliant,
        pacBatches
      };
    });

    const activePacs = results.filter(r => r.totalBatches > 0);
    const compliantPacs = activePacs.filter(r => r.isFullyCompliant);
    const nonCompliantPacs = activePacs.filter(r => !r.isFullyCompliant);
    const highRiskPacs = activePacs.filter(r => r.regulatoryRiskLevel === 'ALTO' || r.qualityConcept === 'C');
    const inactivePacs = results.filter(r => r.isInactiveAlert);

    // Average score & average lead time across active PACs
    const avgQualityScore = activePacs.length > 0
      ? Math.round(activePacs.reduce((acc, p) => acc + p.qualityScore, 0) / activePacs.length)
      : 100;

    const pacsWithLeadTime = activePacs.filter(p => p.avgDeliveryDays !== null);
    const globalAvgDeliveryDays = pacsWithLeadTime.length > 0
      ? Number((pacsWithLeadTime.reduce((acc, p) => acc + (p.avgDeliveryDays || 0), 0) / pacsWithLeadTime.length).toFixed(1))
      : 0;

    const totalCorreiosToleranceBatches = activePacs.reduce((acc, p) => acc + p.correiosToleranceCount, 0);
    const totalLateBatches = activePacs.reduce((acc, p) => acc + p.delayCount, 0);

    return {
      allPacNames,
      allResults: results,
      periodBatches,
      activePacs,
      compliantPacs,
      nonCompliantPacs,
      highRiskPacs,
      inactivePacs,
      totalActivePacsCount: activePacs.length,
      compliantPacsCount: compliantPacs.length,
      nonCompliantPacsCount: nonCompliantPacs.length,
      highRiskPacsCount: highRiskPacs.length,
      inactivePacsCount: inactivePacs.length,
      compliancePercentage: activePacs.length > 0 ? Math.round((compliantPacs.length / activePacs.length) * 100) : 100,
      avgQualityScore,
      globalAvgDeliveryDays,
      totalCorreiosToleranceBatches,
      totalLateBatches,
      totalEnsaiosPeriod: activePacs.reduce((acc, p) => acc + p.totalEnsaios, 0),
      totalEnsaiosCompliant: compliantPacs.reduce((acc, p) => acc + p.totalEnsaios, 0)
    };
  }, [pacs, batches, nonConformityRecords, nonConformitiesConfigs, generatedNotifications, notificationTypes, statsStartDate, statsEndDate]);

  // Filter and sort list for the main table
  const displayedPacs = useMemo(() => {
    let list = [...pacMetrics.activePacs];
    if (complianceTab === 'compliant') {
      list = [...pacMetrics.compliantPacs];
    } else if (complianceTab === 'nonCompliant') {
      list = [...pacMetrics.nonCompliantPacs];
    } else if (complianceTab === 'highRisk') {
      list = [...pacMetrics.highRiskPacs];
    } else if (complianceTab === 'inactive') {
      list = [...pacMetrics.inactivePacs];
    }

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase().trim();
      list = list.filter(item => item.pac.toLowerCase().includes(term));
    }

    if (pacSortOrder === 'ensaios_desc') {
      list.sort((a, b) => b.totalEnsaios - a.totalEnsaios || a.pac.localeCompare(b.pac));
    } else if (pacSortOrder === 'nc_desc') {
      list.sort((a, b) => b.ncPlatesCount - a.ncPlatesCount || b.delayCount - a.delayCount || b.totalEnsaios - a.totalEnsaios);
    } else if (pacSortOrder === 'score_asc') {
      list.sort((a, b) => a.qualityScore - b.qualityScore || b.ncPlatesCount - a.ncPlatesCount || b.delayCount - a.delayCount);
    } else if (pacSortOrder === 'score_desc') {
      list.sort((a, b) => b.qualityScore - a.qualityScore || b.totalEnsaios - a.totalEnsaios);
    } else if (pacSortOrder === 'leadtime_desc') {
      list.sort((a, b) => (b.avgDeliveryDays ?? -1) - (a.avgDeliveryDays ?? -1) || b.delayCount - a.delayCount);
    } else {
      list.sort((a, b) => a.pac.localeCompare(b.pac));
    }

    return list;
  }, [pacMetrics, complianceTab, searchTerm, pacSortOrder]);

  // Evolution grouping logic
  const rangeInDays = useMemo(() => {
    const start = parseLocalDate(statsStartDate || defaultStatsStart);
    const end = parseLocalDate(statsEndDate || defaultStatsEnd);
    return differenceInDays(end, start);
  }, [statsStartDate, statsEndDate, defaultStatsStart, defaultStatsEnd]);

  const groupingType = useMemo<'day' | 'month' | 'year'>(() => {
    if (rangeInDays <= 31) return 'day';
    if (rangeInDays <= 365) return 'month';
    return 'year';
  }, [rangeInDays]);

  const getGroupKeyAndLabel = (date: Date, type: 'day' | 'month' | 'year') => {
    if (type === 'day') {
      return { key: format(date, 'yyyy-MM-dd'), label: format(date, 'dd/MM/yyyy', { locale: ptBR }) };
    } else if (type === 'month') {
      return { key: format(date, 'yyyy-MM'), label: format(date, "MMM/yyyy", { locale: ptBR }) };
    }
    return { key: format(date, 'yyyy'), label: format(date, 'yyyy') };
  };

  const evolutionData = useMemo(() => {
    const groups: Record<string, { key: string; label: string; totalEnsaios: number; totalLotes: number; dateObj: Date }> = {};

    pacMetrics.periodBatches.forEach(b => {
      if (selectedPacEvolution !== 'all' && b.pac !== selectedPacEvolution) return;
      const date = toSafeDate(b.recebidoEm) || toSafeDate(b.periodoInicial);
      if (!date) return;
      const { key, label } = getGroupKeyAndLabel(date, groupingType);
      if (!groups[key]) {
        groups[key] = { key, label, totalEnsaios: 0, totalLotes: 0, dateObj: date };
      }
      groups[key].totalEnsaios += Number(b.numEnsaios) || 0;
      groups[key].totalLotes += 1;
    });

    return Object.values(groups).sort((a, b) => a.dateObj.getTime() - b.dateObj.getTime());
  }, [pacMetrics.periodBatches, selectedPacEvolution, groupingType]);

  // Export excel handler
  const handleExportExcel = () => {
    const exportData = displayedPacs.map(item => ({
      'PAC': item.pac,
      'Score de Qualidade (0-100)': item.qualityScore,
      'Conceito': `Nível ${item.qualityConcept}`,
      'Lotes no Período': item.totalBatches,
      'Lotes 100% Limpos (%)': `${item.cleanBatchesRatePercent}%`,
      'Total de Ensaios': item.totalEnsaios,
      'Ensaios Concluídos': item.totalEnsaiosDelivered,
      'Lead Time Médio Envio (Dias)': item.avgDeliveryDays !== null ? item.avgDeliveryDays : 'N/A',
      'Entregas ≤ 10d (Prazo Base)': item.baseOnTimeCount,
      'Entregas 11-17d (Tolerância Correios)': item.correiosToleranceCount,
      'Atrasos > 17d (Fora do Prazo)': item.delayCount,
      'Ocorrências de NC': item.ncCount,
      'Placas com NC': item.ncPlatesCount,
      'Taxa de Erro (%)': `${item.errorRatePercent}%`,
      'Principal Não-Conformidade': item.topNcReason ? `${item.topNcReason.name} (${item.topNcReason.plates} pl.)` : 'Nenhuma',
      'Risco Regulatório': `${item.regulatoryRiskLevel} (${item.regulatoryRiskLabel})`,
      'Notificações Emitidas': item.notificationsCount,
      'Último Envio': item.lastReceiptDate ? format(item.lastReceiptDate, 'dd/MM/yyyy') : 'Sem registro',
      'Dias Sem Enviar': item.daysSinceLastDelivery !== null ? item.daysSinceLastDelivery : 'N/A',
      'Status de Conformidade': item.isFullyCompliant ? '100% CONFORME (SEM NC / SEM ATRASO >17D)' : 'COM OCORRÊNCIA'
    }));

    const ws = utils.json_to_sheet(exportData);
    const wb = utils.book_new();
    utils.book_append_sheet(wb, ws, 'Desempenho_PACs');
    
    const startStr = statsStartDate || 'inicio';
    const endStr = statsEndDate || 'fim';
    writeFile(wb, `Desempenho_e_Conformidade_PACs_${startStr}_ate_${endStr}.xlsx`);
  };

  // Copy list handler
  const handleCopyList = () => {
    const startStr = statsStartDate ? format(parseLocalDate(statsStartDate), 'dd/MM/yyyy') : 'Início';
    const endStr = statsEndDate ? format(parseLocalDate(statsEndDate), 'dd/MM/yyyy') : 'Fim';
    
    const lines = [
      `RELATÓRIO DE DESEMPENHO E CONFORMIDADE DOS PACS`,
      `Período Analisado: ${startStr} até ${endStr}`,
      `Regra de Prazo do PAC: 10 dias (base) + 7 dias (Correios) = 17 dias da Data Inicial até o Recebimento`,
      `PACs 100% Conformes: ${pacMetrics.compliantPacsCount} de ${pacMetrics.totalActivePacsCount} (${pacMetrics.compliancePercentage}%)`,
      `Score Médio da Rede: ${pacMetrics.avgQualityScore}/100 pts | Lead Time Médio de Envio: ${pacMetrics.globalAvgDeliveryDays} dias`,
      `Volume Total de Ensaios no Período: ${pacMetrics.totalEnsaiosPeriod.toLocaleString('pt-BR')}`,
      `--------------------------------------------------`,
      ...displayedPacs.map((p, idx) => 
        `${idx + 1}. ${p.pac} [Conceito ${p.qualityConcept} - ${p.qualityScore}pts] -> ${p.totalEnsaios.toLocaleString('pt-BR')} ensaios (${p.totalBatches} lotes) | Lead Time: ${p.avgDeliveryDays ?? '-'}d | NCs: ${p.ncPlatesCount} pl. (${p.errorRatePercent}%) | Atrasos (>17d): ${p.delayCount} | Risco: ${p.regulatoryRiskLabel}`
      )
    ].join('\n');

    navigator.clipboard.writeText(lines);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="bg-white rounded-xl p-6 sm:p-7 border border-slate-200 mt-6 space-y-6">
      {/* Header Unificado */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[#0F4C5C] shrink-0">
            <ShieldCheck size={22} />
          </div>
          <div>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h3 className="text-lg sm:text-xl font-display font-bold tracking-tight text-slate-900">
                Central de Desempenho, Qualidade e Conformidade por PAC
              </h3>
              <span className="text-[11px] font-medium text-[#0F4C5C]">
                · Prazo oficial: <span className="font-mono tabular-nums font-semibold">10d + 7d</span> Correios (<span className="font-mono tabular-nums font-semibold">17d</span>)
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Score Geral (A/B/C), Lead Time de Envio (<span className="font-mono tabular-nums">10d + 7d</span> tolerância postal), Diagnóstico Técnico, Risco Regulatório e Regularidade.
            </p>
          </div>
        </div>

        {/* Mode Switcher + Export Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-slate-50 p-1 rounded-xl border border-slate-200/80 mr-1">
            <button
              onClick={() => setViewMode('ranking')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                viewMode === 'ranking' ? "bg-white text-[#0F4C5C] shadow-xs" : "text-slate-500 hover:text-[#0F4C5C]"
              )}
            >
              Matriz de Desempenho & Ranking
            </button>
            <button
              onClick={() => setViewMode('evolution')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                viewMode === 'evolution' ? "bg-white text-[#0F4C5C] shadow-xs" : "text-slate-500 hover:text-[#0F4C5C]"
              )}
            >
              Gráfico de Evolução
            </button>
          </div>

          <button
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold transition-all cursor-pointer"
          >
            <FileSpreadsheet size={15} />
            Exportar Excel
          </button>
          <button
            onClick={handleCopyList}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[#0F4C5C] rounded-xl text-xs font-semibold transition-all cursor-pointer"
          >
            <Copy size={15} />
            {copied ? 'Copiado!' : 'Copiar'}
          </button>
        </div>
      </div>

      {/* 5 KPI Summary Strip dos PACs (Padrão Neutro do Dashboard) */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden" aria-label="Indicadores consolidados dos PACs">
        <div className="grid grid-cols-2 lg:grid-cols-5">
          {/* KPI 1: Score Médio & Conformidade */}
          <div className="p-3.5 sm:p-4 border-b border-r border-slate-200 lg:border-b-0">
            <p className="text-[11px] sm:text-xs font-medium text-slate-500">Score Médio da Rede</p>
            <div className="flex items-baseline gap-1 mt-1">
              <p className={cn(
                "text-xl sm:text-[26px] font-mono font-semibold tabular-nums leading-tight",
                pacMetrics.avgQualityScore >= 80
                  ? "text-emerald-700"
                  : pacMetrics.avgQualityScore >= 60
                    ? "text-amber-700"
                    : "text-rose-700"
              )}>
                {pacMetrics.avgQualityScore}
              </p>
              <span className="text-xs font-mono tabular-nums text-slate-400">/ 100</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              <span className="font-mono tabular-nums font-medium text-slate-600">{pacMetrics.compliantPacsCount}</span> de{' '}
              <span className="font-mono tabular-nums font-medium text-slate-600">{pacMetrics.totalActivePacsCount}</span> PACs conformes (
              <span className="font-mono tabular-nums font-medium text-emerald-700">{pacMetrics.compliancePercentage}%</span>)
            </p>
          </div>

          {/* KPI 2: Volume Total */}
          <div className="p-3.5 sm:p-4 border-b border-slate-200 lg:border-b-0 lg:border-r">
            <p className="text-[11px] sm:text-xs font-medium text-slate-500">Volume Total dos PACs</p>
            <p className="text-xl sm:text-[26px] font-mono font-semibold text-slate-900 tabular-nums mt-1 leading-tight">
              {pacMetrics.totalEnsaiosPeriod.toLocaleString('pt-BR')}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              <span className="font-mono tabular-nums font-medium text-slate-600">
                {pacMetrics.totalEnsaiosCompliant.toLocaleString('pt-BR')}
              </span>{' '}
              ensaios em PACs s/ ocorrências
            </p>
          </div>

          {/* KPI 3: Lead Time Médio de Envio (Regra 10d + 7d Correios = 17d) */}
          <div className="p-3.5 sm:p-4 border-b border-r border-slate-200 lg:border-b-0">
            <p className="text-[11px] sm:text-xs font-medium text-slate-500">Lead Time Médio Envio</p>
            <div className="flex items-baseline gap-1.5 mt-1">
              <p className="text-xl sm:text-[26px] font-mono font-semibold text-[#0F4C5C] tabular-nums leading-tight">
                {pacMetrics.globalAvgDeliveryDays}
              </p>
              <span className="text-xs font-medium text-slate-400">dias</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              <span className="font-mono tabular-nums font-medium text-slate-600">
                {pacMetrics.totalCorreiosToleranceBatches}
              </span>{' '}
              na tolerância Correios (<span className="font-mono tabular-nums">11–17d</span>)
            </p>
          </div>

          {/* KPI 4: Termômetro de Risco Regulatório */}
          <div className="p-3.5 sm:p-4 border-b border-slate-200 lg:border-b-0 lg:border-r">
            <p className="text-[11px] sm:text-xs font-medium text-slate-500">Risco Regulatório / NC</p>
            <div className="flex items-baseline gap-1.5 mt-1">
              <p className={cn(
                "text-xl sm:text-[26px] font-mono font-semibold tabular-nums leading-tight",
                pacMetrics.nonCompliantPacsCount > 0 ? "text-amber-700" : "text-slate-900"
              )}>
                {pacMetrics.nonCompliantPacsCount}
              </p>
              <span className="text-xs font-medium text-slate-400">c/ ocorrências</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              <span className="font-mono tabular-nums font-medium text-rose-700">{pacMetrics.highRiskPacsCount}</span> críticos ·{' '}
              <span className="font-mono tabular-nums font-medium text-amber-700">{pacMetrics.totalLateBatches}</span> lotes &gt;17d
            </p>
          </div>

          {/* KPI 5: Regularidade de Envio / Inatividade */}
          <div className="col-span-2 lg:col-span-1 p-3.5 sm:p-4">
            <p className="text-[11px] sm:text-xs font-medium text-slate-500">Alerta de Inatividade</p>
            <div className="flex items-baseline gap-1.5 mt-1">
              <p className={cn(
                "text-xl sm:text-[26px] font-mono font-semibold tabular-nums leading-tight",
                pacMetrics.inactivePacsCount > 0 ? "text-rose-700" : "text-slate-900"
              )}>
                {pacMetrics.inactivePacsCount}
              </p>
              <span className="text-xs font-medium text-slate-400">PACs &gt;30d</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Com movimentação no ano vigente
            </p>
          </div>
        </div>
      </div>

      {viewMode === 'ranking' ? (
        <>
          {/* Filter Bar: Status Tabs + Sort + Search */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap gap-1 bg-slate-50 p-1 rounded-xl border border-slate-200/80">
              <button
                onClick={() => setComplianceTab('all')}
                className={cn(
                  "px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                  complianceTab === 'all' ? "bg-white text-[#0F4C5C] shadow-xs" : "text-slate-500 hover:text-[#0F4C5C]"
                )}
              >
                Todos no Período (<span className="font-mono tabular-nums">{pacMetrics.totalActivePacsCount}</span>)
              </button>
              <button
                onClick={() => setComplianceTab('compliant')}
                className={cn(
                  "px-3 py-2 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer",
                  complianceTab === 'compliant' ? "bg-white text-emerald-800 shadow-xs" : "text-slate-500 hover:text-[#0F4C5C]"
                )}
              >
                <CheckCircle2 size={14} className={complianceTab === 'compliant' ? "text-emerald-600" : ""} />
                100% Conformes (<span className="font-mono tabular-nums">{pacMetrics.compliantPacsCount}</span>)
              </button>
              <button
                onClick={() => setComplianceTab('nonCompliant')}
                className={cn(
                  "px-3 py-2 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer",
                  complianceTab === 'nonCompliant' ? "bg-white text-amber-800 shadow-xs" : "text-slate-500 hover:text-[#0F4C5C]"
                )}
              >
                <AlertTriangle size={14} className={complianceTab === 'nonCompliant' ? "text-amber-600" : ""} />
                Com Ocorrências (<span className="font-mono tabular-nums">{pacMetrics.nonCompliantPacsCount}</span>)
              </button>
              <button
                onClick={() => setComplianceTab('highRisk')}
                className={cn(
                  "px-3 py-2 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer",
                  complianceTab === 'highRisk' ? "bg-white text-rose-800 shadow-xs" : "text-slate-500 hover:text-[#0F4C5C]"
                )}
              >
                <AlertCircle size={14} className={complianceTab === 'highRisk' ? "text-rose-600" : ""} />
                Risco Crítico / Nível C (<span className="font-mono tabular-nums">{pacMetrics.highRiskPacsCount}</span>)
              </button>
              <button
                onClick={() => setComplianceTab('inactive')}
                className={cn(
                  "px-3 py-2 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer",
                  complianceTab === 'inactive' ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-[#0F4C5C]"
                )}
              >
                <Clock size={14} className={complianceTab === 'inactive' ? "text-rose-600" : ""} />
                Inativos &gt;30d (<span className="font-mono tabular-nums">{pacMetrics.inactivePacsCount}</span>)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={pacSortOrder}
                onChange={(e) => setPacSortOrder(e.target.value as any)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20 focus:outline-none"
              >
                <option value="ensaios_desc">Ordenar: Maior Volume de Ensaios</option>
                <option value="score_asc">Ordenar: Pior Score / Maior Criticidade</option>
                <option value="score_desc">Ordenar: Melhor Score de Qualidade (A→C)</option>
                <option value="nc_desc">Ordenar: Maior Nº de Falhas / NCs</option>
                <option value="leadtime_desc">Ordenar: Maior Tempo de Envio (Lead Time)</option>
                <option value="alphabetical">Ordenar: Ordem Alfabética (A-Z)</option>
              </select>

              <div className="relative w-full sm:w-56">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                <input
                  type="text"
                  placeholder="Buscar PAC..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-[#0F4C5C]/20 focus:outline-none font-medium text-slate-700"
                />
              </div>
            </div>
          </div>

          {/* Unified PAC KPI Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50 text-[11px] font-medium text-slate-500 border-b border-slate-200">
                  <th className="py-3 px-4">PAC & Regularidade</th>
                  <th className="py-3 px-3 text-center">Score & Conceito</th>
                  <th className="py-3 px-3 text-center">Volume & Lotes Limpos</th>
                  <th className="py-3 px-3 text-center">Lead Time Envio (10d+7d)</th>
                  <th className="py-3 px-3 text-center">Falhas & Diagnóstico</th>
                  <th className="py-3 px-3 text-center">Atrasos (&gt;17d)</th>
                  <th className="py-3 px-3 text-center">Risco Regulatório</th>
                  <th className="py-3 px-4 text-right">Raio-X</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {displayedPacs.map((row, idx) => (
                  <tr key={row.pac} className="group hover:bg-slate-50/50 transition-colors">
                    {/* Coluna 1: PAC + Regularidade de Envio */}
                    <td className="py-3.5 px-4">
                      <div className="flex items-start gap-2">
                        <span className="text-[10px] font-mono tabular-nums font-semibold text-slate-400 w-5 mt-0.5">{idx + 1}º</span>
                        <div>
                          <span className="font-semibold text-sm text-slate-900 block">{row.pac}</span>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            {row.lastReceiptDate ? (
                              <span className={cn(
                                "text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded",
                                row.isInactiveAlert
                                  ? "bg-rose-50 text-rose-700 font-semibold"
                                  : "text-slate-500 bg-slate-100"
                              )}>
                                Último envio: {format(row.lastReceiptDate, 'dd/MM/yyyy')} ({row.daysSinceLastDelivery}d atrás)
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded">
                                Sem histórico de envio
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Coluna 2: Score de Qualidade & Conceito A/B/C */}
                    <td className="py-3.5 px-3 text-center">
                      <div className="inline-flex items-center gap-1.5">
                        <span className={cn(
                          "w-6 h-6 rounded-md text-xs font-mono font-semibold flex items-center justify-center border",
                          row.qualityConcept === 'A'
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : row.qualityConcept === 'B'
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-rose-50 text-rose-800 border-rose-200"
                        )}>
                          {row.qualityConcept}
                        </span>
                        <div className="text-left">
                          <span className="text-xs font-mono font-semibold tabular-nums text-slate-900 block leading-none">{row.qualityScore} pts</span>
                          <span className="text-[9px] font-mono tabular-nums text-slate-400">de 100</span>
                        </div>
                      </div>
                    </td>

                    {/* Coluna 3: Volume & Taxa de Lotes Limpos (First Pass Yield) */}
                    <td className="py-3.5 px-3 text-center">
                      <span className="font-mono font-semibold tabular-nums text-xs text-slate-900 bg-slate-100 px-2.5 py-1 rounded-md inline-block">
                        {row.totalEnsaios.toLocaleString('pt-BR')} ensaios
                      </span>
                      <span className="block text-[10px] text-slate-500 mt-1 font-mono tabular-nums">
                        {row.totalBatches} {row.totalBatches === 1 ? 'lote' : 'lotes'} ·{' '}
                        <strong className={row.cleanBatchesRatePercent === 100 ? "text-emerald-700 font-semibold" : "text-amber-700 font-semibold"}>
                          {row.cleanBatchesRatePercent}% limpos
                        </strong>
                      </span>
                    </td>

                    {/* Coluna 4: Lead Time Médio de Envio (10d + 7d Correios = 17d) */}
                    <td className="py-3.5 px-3 text-center">
                      {row.avgDeliveryDays !== null ? (
                        <div>
                          <span className={cn(
                            "px-2 py-0.5 rounded-md text-xs font-mono font-semibold tabular-nums inline-block",
                            row.avgDeliveryDays <= PRAZO_BASE_PAC_DIAS
                              ? "bg-emerald-50 text-emerald-800"
                              : row.avgDeliveryDays <= PRAZO_MAXIMO_ENTREGA_PAC_DIAS
                                ? "bg-[#ECF6F8] text-[#0F4C5C]"
                                : "bg-amber-50 text-amber-800"
                          )}>
                            {row.avgDeliveryDays} dias
                          </span>
                          <span className="block text-[10px] text-slate-400 mt-0.5 font-mono tabular-nums">
                            {row.baseOnTimeCount} ≤10d · {row.correiosToleranceCount} Correios (11-17d)
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs font-mono text-slate-400">-</span>
                      )}
                    </td>

                    {/* Coluna 5: Não Conformidades & Principal Diagnóstico */}
                    <td className="py-3.5 px-3 text-center max-w-[200px]">
                      {row.ncCount === 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-md text-xs font-mono font-semibold tabular-nums">
                          <Check size={12} /> 0 NCs (0%)
                        </span>
                      ) : (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-rose-50 text-rose-700 rounded-md text-xs font-mono font-semibold tabular-nums">
                            <AlertCircle size={11} /> {row.ncPlatesCount} pl. ({row.errorRatePercent}%)
                          </span>
                          {row.topNcReason && (
                            <span
                              className="block text-[10px] text-rose-800/80 font-medium truncate mt-0.5"
                              title={`Principal falha: ${row.topNcReason.name} (${row.topNcReason.plates} placas)`}
                            >
                              1º: {row.topNcReason.name}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Coluna 6: Atrasos (> 17 dias) */}
                    <td className="py-3.5 px-3 text-center">
                      {row.delayCount === 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-md text-xs font-mono font-semibold tabular-nums">
                          <Check size={12} /> 0 (&le;17d)
                        </span>
                      ) : (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 text-amber-800 rounded-md text-xs font-mono font-semibold tabular-nums">
                            <Clock size={12} /> {row.delayCount} {row.delayCount === 1 ? 'lote' : 'lotes'} &gt;17d
                          </span>
                          <span className="block text-[10px] text-amber-800/80 mt-0.5 font-mono tabular-nums">
                            Pontualidade: {row.onTimeDeliveryRatePercent}%
                          </span>
                        </div>
                      )}
                    </td>

                    {/* Coluna 7: Termômetro de Risco Regulatório */}
                    <td className="py-3.5 px-3 text-center">
                      <span className={cn(
                        "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold",
                        row.regulatoryRiskLevel === 'ALTO'
                          ? "bg-rose-50 text-rose-800 border border-rose-200"
                          : row.regulatoryRiskLevel === 'MODERADO'
                            ? "bg-amber-50 text-amber-800 border border-amber-200"
                            : "bg-emerald-50 text-emerald-800"
                      )}>
                        {row.regulatoryRiskLevel === 'ALTO' ? (
                          <AlertCircle size={12} className="text-rose-600 shrink-0" />
                        ) : row.regulatoryRiskLevel === 'MODERADO' ? (
                          <AlertTriangle size={12} className="text-amber-700 shrink-0" />
                        ) : (
                          <CheckCircle2 size={12} className="text-emerald-600 shrink-0" />
                        )}
                        <span>{row.regulatoryRiskLabel}</span>
                      </span>
                      {row.notificationsCount > 0 && (
                        <span className="block text-[10px] text-slate-500 mt-0.5 font-mono tabular-nums">
                          {row.notificationsCount} {row.notificationsCount === 1 ? 'notificação' : 'notificações'}
                        </span>
                      )}
                    </td>

                    {/* Coluna 8: Ação Raio-X / Ver Lotes */}
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => setSelectedPacForModal(row)}
                        className="px-3 py-1.5 bg-slate-50 hover:bg-[#0F4C5C] hover:text-white border border-slate-200 hover:border-[#0F4C5C] text-[#0F4C5C] rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
                      >
                        Raio-X / Lotes
                      </button>
                    </td>
                  </tr>
                ))}

                {displayedPacs.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-sm text-slate-500 italic">
                      Nenhum PAC encontrado para os filtros selecionados neste período.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        /* ABA DE EVOLUÇÃO TEMPORAL POR PAC */
        <div className="space-y-6 pt-1">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">Evolução Cronológica de Volume</h4>
              <p className="text-xs text-slate-500">
                Acompanhe o comportamento de entrega de ensaios ao longo do tempo ({groupingType === 'day' ? 'Diário' : groupingType === 'month' ? 'Mensal' : 'Anual'}).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-600">Selecionar PAC:</label>
              <select
                value={selectedPacEvolution}
                onChange={(e) => setSelectedPacEvolution(e.target.value)}
                className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-[#0F4C5C] focus:outline-none"
              >
                <option value="all">Todos os PACs Consolidados</option>
                {pacMetrics.allPacNames.map(p => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <div className="lg:col-span-2 bg-white p-5 rounded-xl border border-slate-200">
              {evolutionData.length > 1 ? (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={evolutionData} margin={{ top: 15, right: 25, left: 5, bottom: 10 }}>
                      <defs>
                        <linearGradient id="colorEnsaiosUnified" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#0F4C5C" stopOpacity={0.2}/>
                          <stop offset="95%" stopColor="#0F4C5C" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                      <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 10 }} axisLine={{ stroke: '#E2E8F0' }} />
                      <YAxis tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{ backgroundColor: 'white', borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px', fontFamily: 'JetBrains Mono, monospace' }}
                        labelStyle={{ fontWeight: '600', color: '#0F172A', fontFamily: 'Public Sans, sans-serif' }}
                      />
                      <Area type="monotone" dataKey="totalEnsaios" name="Total de Ensaios" stroke="#0F4C5C" fillOpacity={1} fill="url(#colorEnsaiosUnified)" strokeWidth={2.5} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center p-8 h-64 text-xs text-slate-500 text-center">
                  <Clock size={32} className="text-slate-300 mb-2" />
                  <span>Selecione um intervalo com entregas em ao menos 2 datas/meses distintos para visualizar a curva de evolução.</span>
                </div>
              )}
            </div>

            <div className="overflow-y-auto max-h-80 rounded-xl border border-slate-200">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50 text-[11px] font-medium text-slate-500 border-b border-slate-200">
                    <th className="py-3 px-4">Período</th>
                    <th className="py-3 px-4 text-center">Lotes</th>
                    <th className="py-3 px-4 text-right">Ensaios</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {evolutionData.map(item => (
                    <tr key={item.key} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 text-xs font-medium text-slate-800 capitalize">{item.label}</td>
                      <td className="py-2.5 px-4 text-center text-xs font-mono tabular-nums text-slate-500">{item.totalLotes}</td>
                      <td className="py-2.5 px-4 text-right text-xs font-mono font-semibold tabular-nums text-emerald-700">
                        {item.totalEnsaios.toLocaleString('pt-BR')}
                      </td>
                    </tr>
                  ))}
                  {evolutionData.length === 0 && (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-xs text-slate-400 italic">Sem registros no período.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Raio-X do PAC & Lotes no Período */}
      {selectedPacForModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-xl border border-slate-200 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3.5 sm:pb-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-500">Raio-X de Desempenho & Lotes do PAC</span>
                  <span className={cn(
                    "px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold tabular-nums",
                    selectedPacForModal.qualityConcept === 'A'
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : selectedPacForModal.qualityConcept === 'B'
                        ? "bg-amber-50 text-amber-800 border border-amber-200"
                        : "bg-rose-50 text-rose-800 border border-rose-200"
                  )}>
                    Conceito {selectedPacForModal.qualityConcept} ({selectedPacForModal.qualityScore}/100 pts)
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-display font-bold text-slate-900 mt-0.5 break-words">{selectedPacForModal.pac}</h3>
              </div>
              <button
                onClick={() => setSelectedPacForModal(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center hover:bg-slate-100 rounded-full text-slate-500 cursor-pointer shrink-0"
                aria-label="Fechar"
              >
                <X size={18} />
              </button>
            </div>

            {/* Resumo Executivo dos 4 KPIs do PAC no Modal (Faixa Neutra Padrão Dashboard) */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="grid grid-cols-2 lg:grid-cols-4">
                <div className="p-3.5 border-b border-r border-slate-200 lg:border-b-0">
                  <p className="text-[11px] font-medium text-slate-500">Qualidade & Limpos</p>
                  <p className="text-lg font-mono font-semibold tabular-nums text-emerald-700 mt-1 leading-tight">
                    {selectedPacForModal.cleanBatchesRatePercent}%
                  </p>
                  <p className="text-[10px] text-slate-400 mt-1 font-mono tabular-nums">
                    {selectedPacForModal.cleanBatchesCount}/{selectedPacForModal.totalBatches} lotes s/ falhas
                  </p>
                </div>

                <div className="p-3.5 border-b border-slate-200 lg:border-b-0 lg:border-r">
                  <p className="text-[11px] font-medium text-slate-500">Lead Time (Limite 17d)</p>
                  <p className="text-lg font-mono font-semibold tabular-nums text-[#0F4C5C] mt-1 leading-tight">
                    {selectedPacForModal.avgDeliveryDays !== null ? `${selectedPacForModal.avgDeliveryDays} dias` : 'N/A'}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-1 font-mono tabular-nums">
                    {selectedPacForModal.baseOnTimeCount} ≤10d · {selectedPacForModal.correiosToleranceCount} 11-17d · {selectedPacForModal.delayCount} &gt;17d
                  </p>
                </div>

                <div className="p-3.5 border-r border-slate-200">
                  <p className="text-[11px] font-medium text-slate-500">Risco Regulatório</p>
                  <p className={cn(
                    "text-base font-semibold mt-1 leading-tight",
                    selectedPacForModal.regulatoryRiskLevel === 'ALTO'
                      ? "text-rose-700"
                      : selectedPacForModal.regulatoryRiskLevel === 'MODERADO'
                        ? "text-amber-700"
                        : "text-emerald-700"
                  )}>
                    {selectedPacForModal.regulatoryRiskLabel}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-1 font-mono tabular-nums">
                    {selectedPacForModal.notificationsCount} notif. · {selectedPacForModal.defensesCount} defesas
                  </p>
                </div>

                <div className="p-3.5">
                  <p className="text-[11px] font-medium text-slate-500">Última Remessa</p>
                  <p className="text-base font-mono font-semibold tabular-nums text-slate-900 mt-1 leading-tight">
                    {selectedPacForModal.lastReceiptDate ? format(selectedPacForModal.lastReceiptDate, 'dd/MM/yyyy') : 'Sem envio'}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-1 font-mono tabular-nums">
                    {selectedPacForModal.daysSinceLastDelivery !== null ? `${selectedPacForModal.daysSinceLastDelivery}d atrás` : 'Nenhum lote'}
                  </p>
                </div>
              </div>
            </div>

            {/* Diagnóstico Técnico de Não-Conformidades do PAC */}
            {selectedPacForModal.sortedReasons && selectedPacForModal.sortedReasons.length > 0 && (
              <div className="p-3.5 rounded-xl bg-rose-50/50 border border-rose-200/80 space-y-2">
                <span className="text-[11px] font-semibold text-rose-900 block">
                  Diagnóstico Técnico — Principais Motivos de Não-Conformidade no Período
                </span>
                <div className="flex flex-wrap gap-2">
                  {selectedPacForModal.sortedReasons.map((r: any, idx: number) => (
                    <span key={r.name} className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-xs font-medium text-rose-800">
                      <span className="font-mono font-semibold tabular-nums">{idx + 1}º</span> {r.name}:{' '}
                      <span className="font-mono font-semibold tabular-nums">
                        {r.plates} {r.plates === 1 ? 'placa' : 'placas'} ({r.occurrences} {r.occurrences === 1 ? 'lote' : 'lotes'})
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-slate-700">
                Relação de Lotes no Período (<span className="font-mono tabular-nums">{selectedPacForModal.pacBatches.length}</span>)
              </h4>
              {selectedPacForModal.pacBatches.map((b: any) => {
                const batchNCs = (b.nonConformities && Array.isArray(b.nonConformities) && b.nonConformities.length > 0)
                  ? b.nonConformities
                  : (nonConformityRecords || []).filter((nc: any) => nc.recebimento_lote_id === b.id);
                const pacEval = evaluatePacDeliveryDeadline(b.periodoInicial, b.recebidoEm, b.ensaioForaDoPrazo);

                return (
                  <div key={b.id} className="p-4 bg-slate-50/70 rounded-xl border border-slate-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-800">
                          Período:{' '}
                          <span className="font-mono tabular-nums">
                            {pacEval.pInicialDate ? format(pacEval.pInicialDate, 'dd/MM/yyyy') : '-'}
                          </span>{' '}
                          a{' '}
                          <span className="font-mono tabular-nums">
                            {toSafeDate(b.periodoFinal) ? format(toSafeDate(b.periodoFinal)!, 'dd/MM/yyyy') : '-'}
                          </span>
                        </span>
                        {pacEval.elapsedDays !== null && (
                          <span className={cn(
                            "text-[10px] font-mono font-semibold tabular-nums px-2 py-0.5 rounded-md",
                            pacEval.isLate
                              ? "bg-amber-100 text-amber-900 border border-amber-300"
                              : pacEval.isWithinCorreiosTolerance
                                ? "bg-[#ECF6F8] text-[#0F4C5C]"
                                : "bg-emerald-100 text-emerald-800"
                          )}>
                            Envio em {pacEval.elapsedDays}d {pacEval.isLate ? `(Fora do prazo >17d)` : pacEval.isWithinCorreiosTolerance ? `(Tolerância Correios 10d+7d)` : `(No prazo ≤10d)`}
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-mono font-semibold tabular-nums text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-md">
                        {b.numEnsaios} ensaios
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-slate-600">
                      <div>
                        <span className="font-medium block text-[10px] text-slate-400">Recebido Por / Em</span>
                        {b.recebidoPor || '-'}{' '}
                        <span className="font-mono tabular-nums text-[11px] text-slate-500">
                          ({toSafeDate(b.recebidoEm) ? format(toSafeDate(b.recebidoEm)!, 'dd/MM/yyyy') : '-'})
                        </span>
                      </div>
                      <div>
                        <span className="font-medium block text-[10px] text-slate-400">Lido Por / Em</span>
                        {b.lidoPor || 'Pendente'}{' '}
                        {toSafeDate(b.lidoEm) && (
                          <span className="font-mono tabular-nums text-[11px] text-slate-500">
                            ({format(toSafeDate(b.lidoEm)!, 'dd/MM/yyyy')})
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="font-medium block text-[10px] text-slate-400">Informado Por / Em</span>
                        {b.conferidoPor || 'Pendente'}{' '}
                        {toSafeDate(b.conferidoEm) && (
                          <span className="font-mono tabular-nums text-[11px] text-slate-500">
                            ({format(toSafeDate(b.conferidoEm)!, 'dd/MM/yyyy')})
                          </span>
                        )}
                      </div>
                    </div>

                    {batchNCs.length > 0 ? (
                      <div className="bg-rose-50 border border-rose-200 rounded-xl p-2.5 space-y-1">
                        <span className="text-[10px] font-semibold text-rose-800 block">
                          Não Conformidades (<span className="font-mono tabular-nums">{batchNCs.length}</span>):
                        </span>
                        <ul className="text-xs text-rose-900 space-y-1 list-disc list-inside">
                          {batchNCs.map((ncItem: any, idx: number) => (
                            <li key={ncItem.id || idx}>
                              {ncItem.nao_conformidade_name || ncItem.nao_conformidade_id || 'Não Conformidade'}
                              {ncItem.placas && Array.isArray(ncItem.placas) && ncItem.placas.length > 0 && (
                                <span className="font-mono text-[11px] text-rose-700 ml-1">
                                  [Placa(s): {ncItem.placas.join(', ')}]
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <div className="text-[11px] text-emerald-700 bg-emerald-50/80 px-2.5 py-1 rounded-lg font-medium inline-block">
                        Nenhuma não conformidade neste lote
                      </div>
                    )}

                    {pacEval.isLate && (
                      <div className="text-xs text-amber-800 bg-amber-100 p-2 rounded-lg font-semibold flex items-center gap-1.5">
                        <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                        <span>
                          Entrega fora do prazo regulamentar (Regra <span className="font-mono tabular-nums">10d + 7d = 17d</span> da data inicial{pacEval.maxDeadlineDate ? <> · Limite era <span className="font-mono tabular-nums">{format(pacEval.maxDeadlineDate, 'dd/MM/yyyy')}</span></> : ''}).
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
              {selectedPacForModal.pacBatches.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-400 italic bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  Nenhum lote recebido para este PAC no período selecionado.
                </div>
              )}
            </div>

            <div className="pt-2 text-right">
              <button
                onClick={() => setSelectedPacForModal(null)}
                className="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
