import React, { useState, useRef } from 'react';
import {
  collection,
  getDocs,
  doc,
  writeBatch,
  Timestamp
} from 'firebase/firestore';
import {
  Download,
  Upload,
  ShieldCheck,
  Database,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  FileJson,
  X,
  RefreshCw
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { db } from '../firebase';
import firebaseConfig from '../../firebase-applet-config.json';

export const LAST_BACKUP_STORAGE_KEY = 'lotes_last_backup_at';

const BACKUP_COLLECTIONS = [
  { key: 'batches', label: 'Lotes de Ensaios', localKey: 'lotes_batches' },
  { key: 'pacs', label: 'PACs e Contatos', localKey: 'lotes_pacs' },
  { key: 'lote_nao_conformidades', label: 'Não-Conformidades dos Lotes', localKey: 'lotes_lote_nao_conformidades' },
  { key: 'notifications', label: 'Ofícios e Notificações Enviadas', localKey: 'lotes_notifications' },
  { key: 'notification_types', label: 'Modelos / Tipos de Notificação', localKey: 'lotes_notification_types' },
  { key: 'non_conformities_configs', label: 'Motivos de Não-Conformidade', localKey: 'lotes_non_conformities_configs' },
  { key: 'framings', label: 'Enquadramentos Regulatórios', localKey: 'lotes_framings' },
  { key: 'collaborators', label: 'Colaboradores', localKey: 'lotes_collaborators' },
  { key: 'statuses', label: 'Status de Lotes', localKey: 'lotes_statuses' },
  { key: 'configs', label: 'Configurações Globais (Regras, Prazos, Marca, Segurança)', localKey: null },
  { key: 'announcements', label: 'Avisos e Banners em Popup', localKey: 'lotes_announcements_v1' },
  { key: 'user_profiles', label: 'Perfis e Permissões de Usuários', localKey: null }
] as const;

type BackupCollectionKey = (typeof BACKUP_COLLECTIONS)[number]['key'];

interface BackupDocEntry {
  id: string;
  data: Record<string, any>;
}

interface BackupPayload {
  schemaVersion: 1;
  app: string;
  exportedAt: string;
  exportedBy: string;
  source: 'firestore' | 'local';
  projectId: string;
  firestoreDatabaseId: string;
  counts: Record<string, number>;
  collections: Record<string, BackupDocEntry[]>;
}

interface DatabaseBackupPanelProps {
  isLocalMode: boolean;
  isUserAdmin: boolean;
  currentUserEmail?: string | null;
  onRestoreComplete?: () => Promise<void> | void;
}

// Recursively serialize Firestore / Local Timestamps into portable JSON markers
function serializeValue(val: any): any {
  if (val === null || val === undefined) return val;
  if (val instanceof Timestamp) {
    return { __backupType: 'timestamp', seconds: val.seconds, nanoseconds: val.nanoseconds };
  }
  if (val instanceof Date) {
    return {
      __backupType: 'timestamp',
      seconds: Math.floor(val.getTime() / 1000),
      nanoseconds: (val.getTime() % 1000) * 1_000_000
    };
  }
  if (
    typeof val === 'object' &&
    typeof val.seconds === 'number' &&
    typeof val.nanoseconds === 'number' &&
    (typeof val.toDate === 'function' || val.type === 'timestamp' || Object.keys(val).length <= 3)
  ) {
    return { __backupType: 'timestamp', seconds: val.seconds, nanoseconds: val.nanoseconds };
  }
  if (Array.isArray(val)) {
    return val.map(serializeValue);
  }
  if (typeof val === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        out[k] = serializeValue(v);
      }
    }
    return out;
  }
  return val;
}

// Recursively restore JSON timestamp markers back into real Firestore Timestamps (or Local JSON timestamps)
function deserializeValue(val: any, forFirestore: boolean): any {
  if (val === null || val === undefined) return val;
  if (Array.isArray(val)) {
    return val.map((item) => deserializeValue(item, forFirestore));
  }
  if (typeof val === 'object') {
    if (
      val.__backupType === 'timestamp' &&
      typeof val.seconds === 'number' &&
      typeof val.nanoseconds === 'number'
    ) {
      if (forFirestore) {
        return new Timestamp(val.seconds, val.nanoseconds);
      }
      return { seconds: val.seconds, nanoseconds: val.nanoseconds, type: 'timestamp' };
    }
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        out[k] = deserializeValue(v, forFirestore);
      }
    }
    return out;
  }
  return val;
}

function readLocalConfigsAsDocs(): BackupDocEntry[] {
  const docs: BackupDocEntry[] = [];
  const logoUrl = localStorage.getItem('lotes_logoUrl');
  const signaturesRaw = localStorage.getItem('lotes_signatures');
  if (logoUrl || signaturesRaw) {
    let signatures: any[] = [];
    try {
      signatures = signaturesRaw ? JSON.parse(signaturesRaw) : [];
    } catch {
      signatures = [];
    }
    docs.push({ id: 'branding', data: { logoUrl: logoUrl || '', signatures } });
  }
  const password = localStorage.getItem('lotes_config_password');
  if (password) {
    docs.push({ id: 'security', data: { password } });
  }
  const deadlinesRaw = localStorage.getItem('lotes_deadline_extensions');
  if (deadlinesRaw) {
    try {
      docs.push({ id: 'deadlines', data: { items: JSON.parse(deadlinesRaw) } });
    } catch {
      // skip invalid
    }
  }
  const rulesRaw = localStorage.getItem('lotes_notification_rules');
  if (rulesRaw) {
    try {
      docs.push({ id: 'notification_rules', data: JSON.parse(rulesRaw) });
    } catch {
      // skip invalid
    }
  }
  const weightsRaw = localStorage.getItem('lotes_productivity_weights');
  if (weightsRaw) {
    try {
      docs.push({ id: 'productivity_weights', data: JSON.parse(weightsRaw) });
    } catch {
      // skip invalid
    }
  }
  return docs;
}

export default function DatabaseBackupPanel({
  isLocalMode,
  isUserAdmin,
  currentUserEmail,
  onRestoreComplete
}: DatabaseBackupPanelProps) {
  const [isExporting, setIsExporting] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [lastExportSummary, setLastExportSummary] = useState<{
    fileName: string;
    totalDocs: number;
    counts: Record<string, number>;
  } | null>(null);

  const [parsedBackup, setParsedBackup] = useState<BackupPayload | null>(null);
  const [selectedCollections, setSelectedCollections] = useState<Record<string, boolean>>({});
  const [confirmText, setConfirmText] = useState('');
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState<{ done: number; total: number } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isUserAdmin) {
    return null;
  }

  const lastBackupDaysAgo = (() => {
    if (!lastBackupAt) return null;
    const dt = new Date(lastBackupAt);
    if (isNaN(dt.getTime())) return null;
    return Math.floor((Date.now() - dt.getTime()) / (1000 * 60 * 60 * 24));
  })();

  const handleExportBackup = async () => {
    setIsExporting(true);
    setStatusMessage(null);
    try {
      const collectionsData: Record<string, BackupDocEntry[]> = {};
      const counts: Record<string, number> = {};
      let totalDocs = 0;

      if (isLocalMode) {
        for (const col of BACKUP_COLLECTIONS) {
          let entries: BackupDocEntry[] = [];
          if (col.key === 'configs') {
            entries = readLocalConfigsAsDocs();
          } else if (col.localKey) {
            const raw = localStorage.getItem(col.localKey);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (Array.isArray(parsed)) {
                entries = parsed.map((item: any, idx: number) => {
                  const { id, ...rest } = item || {};
                  return {
                    id: typeof id === 'string' && id.trim() ? id : `local_${col.key}_${idx}`,
                    data: serializeValue(rest)
                  };
                });
              }
            }
          }
          collectionsData[col.key] = entries;
          counts[col.key] = entries.length;
          totalDocs += entries.length;
        }
      } else {
        const snapshots = await Promise.all(
          BACKUP_COLLECTIONS.map(async (col) => {
            const snap = await getDocs(collection(db, col.key));
            return { key: col.key, snap };
          })
        );

        for (const { key, snap } of snapshots) {
          const entries: BackupDocEntry[] = snap.docs.map((docSnap) => ({
            id: docSnap.id,
            data: serializeValue(docSnap.data())
          }));
          collectionsData[key] = entries;
          counts[key] = entries.length;
          totalDocs += entries.length;
        }
      }

      const now = new Date();
      const payload: BackupPayload = {
        schemaVersion: 1,
        app: 'Gestao de Lotes - IPEM-PR',
        exportedAt: now.toISOString(),
        exportedBy: currentUserEmail || (isLocalMode ? 'Modo Local' : 'Administrador'),
        source: isLocalMode ? 'local' : 'firestore',
        projectId: firebaseConfig.projectId,
        firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
        counts,
        collections: collectionsData
      };

      const fileName = `backup_lotes_ipem_${format(now, 'yyyy-MM-dd_HH-mm')}.json`;
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      const isoNow = now.toISOString();
      setLastBackupAt(isoNow);
      localStorage.setItem(LAST_BACKUP_STORAGE_KEY, isoNow);
      setLastExportSummary({ fileName, totalDocs, counts });
      setStatusMessage({
        type: 'success',
        text: `Backup completo gerado com sucesso (${totalDocs} registros em ${BACKUP_COLLECTIONS.length} coleções). Guarde o arquivo "${fileName}" em local seguro (Google Drive ou OneDrive).`
      });
    } catch (err: any) {
      console.error('Erro ao exportar backup:', err);
      setStatusMessage({
        type: 'error',
        text: `Não foi possível gerar o backup: ${err?.message || 'erro inesperado ao ler coleções.'}`
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleSelectBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMessage(null);
    setConfirmText('');

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (
          !parsed ||
          parsed.schemaVersion !== 1 ||
          typeof parsed.collections !== 'object' ||
          parsed.collections === null
        ) {
          setStatusMessage({
            type: 'error',
            text: 'Arquivo inválido. Selecione um arquivo .json gerado pela ferramenta de Backup Completo deste sistema.'
          });
          setParsedBackup(null);
          return;
        }

        const initialSelection: Record<string, boolean> = {};
        let hasAnyDocs = false;
        for (const col of BACKUP_COLLECTIONS) {
          const list = parsed.collections[col.key];
          const count = Array.isArray(list) ? list.length : 0;
          initialSelection[col.key] = count > 0;
          if (count > 0) hasAnyDocs = true;
        }

        if (!hasAnyDocs) {
          setStatusMessage({
            type: 'error',
            text: 'O arquivo de backup não contém registros válidos para restaurar.'
          });
          setParsedBackup(null);
          return;
        }

        setParsedBackup(parsed as BackupPayload);
        setSelectedCollections(initialSelection);
      } catch {
        setStatusMessage({
          type: 'error',
          text: 'Não foi possível ler o JSON. Verifique se o arquivo não está corrompido.'
        });
        setParsedBackup(null);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const totalSelectedToRestore = parsedBackup
    ? BACKUP_COLLECTIONS.reduce((sum, col) => {
        if (!selectedCollections[col.key]) return sum;
        const list = parsedBackup.collections[col.key];
        return sum + (Array.isArray(list) ? list.length : 0);
      }, 0)
    : 0;

  const handleExecuteRestore = async () => {
    if (!parsedBackup || totalSelectedToRestore === 0) return;
    if (confirmText.trim().toUpperCase() !== 'RESTAURAR') return;

    setIsRestoring(true);
    setStatusMessage(null);
    setRestoreProgress({ done: 0, total: totalSelectedToRestore });

    try {
      if (isLocalMode) {
        let done = 0;
        for (const col of BACKUP_COLLECTIONS) {
          if (!selectedCollections[col.key]) continue;
          const entries = parsedBackup.collections[col.key];
          if (!Array.isArray(entries) || entries.length === 0) continue;

          if (col.key === 'configs') {
            for (const entry of entries) {
              const restored = deserializeValue(entry.data, false);
              if (entry.id === 'branding') {
                if (restored.logoUrl !== undefined) localStorage.setItem('lotes_logoUrl', restored.logoUrl || '');
                if (restored.signatures !== undefined) localStorage.setItem('lotes_signatures', JSON.stringify(restored.signatures));
              } else if (entry.id === 'security' && restored.password) {
                localStorage.setItem('lotes_config_password', restored.password);
              } else if (entry.id === 'deadlines' && Array.isArray(restored.items)) {
                localStorage.setItem('lotes_deadline_extensions', JSON.stringify(restored.items));
              } else if (entry.id === 'notification_rules') {
                localStorage.setItem('lotes_notification_rules', JSON.stringify(restored));
              } else if (entry.id === 'productivity_weights') {
                localStorage.setItem('lotes_productivity_weights', JSON.stringify(restored));
              }
              done++;
            }
          } else if (col.localKey) {
            const existingRaw = localStorage.getItem(col.localKey);
            let existingMap = new Map<string, any>();
            if (existingRaw) {
              try {
                const arr = JSON.parse(existingRaw);
                if (Array.isArray(arr)) {
                  arr.forEach((item: any) => {
                    if (item?.id) existingMap.set(item.id, item);
                  });
                }
              } catch {
                // ignore malformed
              }
            }
            entries.forEach((entry) => {
              existingMap.set(entry.id, { id: entry.id, ...deserializeValue(entry.data, false) });
              done++;
            });
            localStorage.setItem(col.localKey, JSON.stringify(Array.from(existingMap.values())));
          }
          setRestoreProgress({ done, total: totalSelectedToRestore });
        }
      } else {
        // Chunked Firestore writeBatch (max 400 ops per commit, safely below Firestore 500 limit)
        const operations: { collectionKey: BackupCollectionKey; id: string; data: Record<string, any> }[] = [];
        for (const col of BACKUP_COLLECTIONS) {
          if (!selectedCollections[col.key]) continue;
          const entries = parsedBackup.collections[col.key];
          if (!Array.isArray(entries)) continue;
          for (const entry of entries) {
            if (!entry?.id || !entry?.data || typeof entry.data !== 'object') continue;
            operations.push({
              collectionKey: col.key,
              id: entry.id,
              data: deserializeValue(entry.data, true)
            });
          }
        }

        const CHUNK_SIZE = 400;
        let done = 0;
        for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
          const chunk = operations.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          for (const op of chunk) {
            batch.set(doc(db, op.collectionKey, op.id), op.data);
          }
          await batch.commit();
          done += chunk.length;
          setRestoreProgress({ done, total: operations.length });
        }
      }

      if (onRestoreComplete) {
        await onRestoreComplete();
      }

      setStatusMessage({
        type: 'success',
        text: `Restauração concluída com sucesso: ${totalSelectedToRestore} registros gravados e sincronizados.`
      });
      setParsedBackup(null);
      setConfirmText('');
    } catch (err: any) {
      console.error('Erro ao restaurar backup:', err);
      setStatusMessage({
        type: 'error',
        text: `Falha durante a restauração: ${err?.message || 'verifique as permissões de Administrador e tente novamente.'}`
      });
    } finally {
      setIsRestoring(false);
      setRestoreProgress(null);
    }
  };

  return (
    <div className="border-t border-slate-200 pt-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h4 className="font-display font-bold tracking-tight text-lg text-slate-900 flex items-center gap-2">
            <Database size={19} className="text-[#0F4C5C] shrink-0" />
            <span>Backup Completo e Restauração do Banco de Dados</span>
          </h4>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Exporte uma cópia integral de todas as coleções em arquivo <span className="font-mono font-medium">.json</span> para arquivamento externo (Google Drive / OneDrive) ou restaure registros a partir de um backup anterior. Ação restrita ao Administrador.
          </p>
        </div>

        <div className="text-xs text-slate-500 shrink-0">
          {lastBackupAt ? (
            <span className="block">
              Último backup baixado:{' '}
              <strong className="font-mono tabular-nums text-slate-800">
                {format(new Date(lastBackupAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
              </strong>
              {lastBackupDaysAgo !== null && lastBackupDaysAgo >= 7 && (
                <span className="block text-amber-700 font-medium mt-0.5">
                  Recomendado: já se passaram {lastBackupDaysAgo} dias desde o último backup.
                </span>
              )}
            </span>
          ) : (
            <span className="text-amber-700 font-medium">
              Nenhum backup manual registrado neste navegador ainda.
            </span>
          )}
        </div>
      </div>

      {/* Status feedback banner */}
      {statusMessage && (
        <div
          className={`p-4 rounded-xl border flex items-start gap-3 text-xs sm:text-sm ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle size={18} className="text-red-600 shrink-0 mt-0.5" />
          )}
          <span className="flex-1 leading-relaxed">{statusMessage.text}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            aria-label="Fechar aviso"
            className="opacity-60 hover:opacity-100 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Two Action Panels: Export & Restore */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Export Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h5 className="font-display font-semibold text-base text-slate-900 flex items-center gap-2">
              <Download size={16} className="text-[#0F4C5C]" />
              <span>Exportar Cópia Integral (.json)</span>
            </h5>
            <p className="text-xs text-slate-600 leading-relaxed">
              Inclui todos os lotes, PACs e múltiplos contatos, não-conformidades, ofícios enviados, modelos, enquadramentos, regras de notificação, prazos/recessos, marca/assinaturas e perfis de usuários.
            </p>
          </div>

          <button
            type="button"
            disabled={isExporting || isRestoring}
            onClick={handleExportBackup}
            className="w-full min-h-[42px] px-4 py-2.5 bg-[#0F4C5C] hover:bg-[#0B3B48] disabled:opacity-50 text-white font-semibold text-xs sm:text-sm rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            {isExporting ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Coletando coleções e gerando arquivo...</span>
              </>
            ) : (
              <>
                <Download size={16} />
                <span>Baixar Backup Completo agora</span>
              </>
            )}
          </button>

          {lastExportSummary && (
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <p className="text-xs font-medium text-slate-700 flex items-center justify-between gap-2">
                <span className="truncate font-mono text-[11px]">{lastExportSummary.fileName}</span>
                <span className="font-mono tabular-nums text-[#0F4C5C] font-semibold shrink-0">
                  {lastExportSummary.totalDocs} docs
                </span>
              </p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-600">
                {BACKUP_COLLECTIONS.map((col) => (
                  <div key={col.key} className="flex items-center justify-between gap-2 py-0.5 border-b border-slate-100">
                    <span className="truncate">{col.label.split(' (')[0]}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-800">
                      {lastExportSummary.counts[col.key] ?? 0}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Restore Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h5 className="font-display font-semibold text-base text-slate-900 flex items-center gap-2">
              <Upload size={16} className="text-[#0F4C5C]" />
              <span>Restaurar a partir de Backup (.json)</span>
            </h5>
            <p className="text-xs text-slate-600 leading-relaxed">
              Carregue um arquivo de backup para inspecionar a quantidade de registros antes de gravar. A restauração recupera documentos excluídos e atualiza os IDs presentes no arquivo sem apagar registros mais novos criados posteriormente.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleSelectBackupFile}
            className="hidden"
          />

          {!parsedBackup ? (
            <button
              type="button"
              disabled={isExporting || isRestoring}
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[42px] px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold text-xs sm:text-sm rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <FileJson size={16} className="text-[#0F4C5C]" />
              <span>Selecionar arquivo de backup (.json)</span>
            </button>
          ) : (
            <div className="space-y-4 pt-1">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">Prévia do arquivo carregado</span>
                  <button
                    type="button"
                    disabled={isRestoring}
                    onClick={() => {
                      setParsedBackup(null);
                      setConfirmText('');
                    }}
                    className="text-slate-500 hover:text-slate-800 text-xs font-medium cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
                <p className="text-slate-600">
                  Gerado em{' '}
                  <strong className="font-mono tabular-nums text-slate-800">
                    {format(new Date(parsedBackup.exportedAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                  </strong>{' '}
                  <span aria-hidden="true">·</span> Por {parsedBackup.exportedBy || 'Administrador'}
                </p>
              </div>

              {/* Collection checklist */}
              <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {BACKUP_COLLECTIONS.map((col) => {
                  const count = Array.isArray(parsedBackup.collections[col.key])
                    ? parsedBackup.collections[col.key].length
                    : 0;
                  return (
                    <label
                      key={col.key}
                      className={`flex items-center justify-between gap-3 px-3 py-2 text-xs ${
                        count === 0 ? 'opacity-45' : 'hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          disabled={count === 0 || isRestoring}
                          checked={!!selectedCollections[col.key]}
                          onChange={(e) =>
                            setSelectedCollections((prev) => ({ ...prev, [col.key]: e.target.checked }))
                          }
                          className="accent-[#0F4C5C] rounded"
                        />
                        <span className="truncate text-slate-800 font-medium">{col.label}</span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 shrink-0">{count}</span>
                    </label>
                  );
                })}
              </div>

              {/* Explicit Confirmation */}
              <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-amber-900">
                  <AlertTriangle size={15} className="text-amber-700 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    Serão restaurados <strong className="font-mono tabular-nums">{totalSelectedToRestore}</strong> registros nas coleções selecionadas. Documentos com o mesmo ID serão sobrescritos pela versão do backup.
                  </p>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-amber-950 block">
                    Digite <span className="font-mono">RESTAURAR</span> para liberar a gravação:
                  </label>
                  <input
                    type="text"
                    value={confirmText}
                    disabled={isRestoring}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder="RESTAURAR"
                    className="w-full px-3 py-2 bg-white border border-amber-300 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={
                  isRestoring ||
                  totalSelectedToRestore === 0 ||
                  confirmText.trim().toUpperCase() !== 'RESTAURAR'
                }
                onClick={handleExecuteRestore}
                className="w-full min-h-[42px] px-4 py-2.5 bg-amber-700 hover:bg-amber-800 disabled:opacity-45 text-white font-semibold text-xs sm:text-sm rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {isRestoring ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>
                      Restaurando{restoreProgress ? ` (${restoreProgress.done}/${restoreProgress.total})` : '...'}
                    </span>
                  </>
                ) : (
                  <>
                    <RefreshCw size={15} />
                    <span>Confirmar Restauração ({totalSelectedToRestore} registros)</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Server-side RBAC Summary Footnote */}
      <div className="flex items-start gap-2.5 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
        <ShieldCheck size={16} className="text-[#0F4C5C] shrink-0 mt-0.5" />
        <p>
          <strong className="text-slate-800">Proteção ativa no servidor (Firestore Rules):</strong> exclusões de lotes, PACs, notificações e alterações de configurações globais ou perfis de usuários são validadas diretamente no servidor como exclusivas de contas <strong>Administrador</strong>. Recomendação de rotina: realize um backup semanal e sempre antes de grandes importações de planilhas.
        </p>
      </div>
    </div>
  );
}
