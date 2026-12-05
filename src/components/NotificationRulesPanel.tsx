import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Save,
  Loader2,
  SlidersHorizontal
} from 'lucide-react';
import {
  NotificationRulesConfig,
  DEFAULT_NOTIFICATION_RULES,
  sanitizeNotificationRules
} from '../types/notificationRules';

interface NotificationRulesPanelProps {
  rules: NotificationRulesConfig;
  onSave: (nextRules: NotificationRulesConfig) => Promise<void> | void;
}

export default function NotificationRulesPanel({ rules, onSave }: NotificationRulesPanelProps) {
  const [prazoBaseDias, setPrazoBaseDias] = useState<string>(String(rules.prazoBaseDias));
  const [toleranciaCorreiosDias, setToleranciaCorreiosDias] = useState<string>(String(rules.toleranciaCorreiosDias));
  const [ncPercentualMinimo, setNcPercentualMinimo] = useState<string>(String(rules.ncPercentualMinimo));
  const [atrasoMinimoLotes, setAtrasoMinimoLotes] = useState<string>(String(rules.atrasoMinimoLotes));
  const [perdaoAtrasoAtivo, setPerdaoAtrasoAtivo] = useState<boolean>(rules.perdaoAtrasoAtivo);
  const [perdaoAtrasoDias, setPerdaoAtrasoDias] = useState<string>(String(rules.perdaoAtrasoDias));
  const [perdaoNcAtivo, setPerdaoNcAtivo] = useState<boolean>(rules.perdaoNcAtivo);
  const [perdaoNcDias, setPerdaoNcDias] = useState<string>(String(rules.perdaoNcDias));

  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    setPrazoBaseDias(String(rules.prazoBaseDias));
    setToleranciaCorreiosDias(String(rules.toleranciaCorreiosDias));
    setNcPercentualMinimo(String(rules.ncPercentualMinimo));
    setAtrasoMinimoLotes(String(rules.atrasoMinimoLotes));
    setPerdaoAtrasoAtivo(rules.perdaoAtrasoAtivo);
    setPerdaoAtrasoDias(String(rules.perdaoAtrasoDias));
    setPerdaoNcAtivo(rules.perdaoNcAtivo);
    setPerdaoNcDias(String(rules.perdaoNcDias));
  }, [rules]);

  const parsedBase = Number(prazoBaseDias);
  const parsedCorreios = Number(toleranciaCorreiosDias);
  const parsedNcPct = Number(ncPercentualMinimo);
  const parsedAtrasoMin = Number(atrasoMinimoLotes);
  const parsedPerdaoAtraso = Number(perdaoAtrasoDias);
  const parsedPerdaoNc = Number(perdaoNcDias);

  const effectiveLimitDays =
    (Number.isFinite(parsedBase) && parsedBase >= 0 ? Math.round(parsedBase) : rules.prazoBaseDias) +
    (Number.isFinite(parsedCorreios) && parsedCorreios >= 0 ? Math.round(parsedCorreios) : rules.toleranciaCorreiosDias);

  const hasUnsavedChanges =
    String(rules.prazoBaseDias) !== prazoBaseDias ||
    String(rules.toleranciaCorreiosDias) !== toleranciaCorreiosDias ||
    String(rules.ncPercentualMinimo) !== ncPercentualMinimo ||
    String(rules.atrasoMinimoLotes) !== atrasoMinimoLotes ||
    rules.perdaoAtrasoAtivo !== perdaoAtrasoAtivo ||
    String(rules.perdaoAtrasoDias) !== perdaoAtrasoDias ||
    rules.perdaoNcAtivo !== perdaoNcAtivo ||
    String(rules.perdaoNcDias) !== perdaoNcDias;

  const validateAndBuild = (): { config?: NotificationRulesConfig; error?: string } => {
    if (prazoBaseDias.trim() === '' || !Number.isFinite(parsedBase) || parsedBase < 1 || parsedBase > 365) {
      return { error: 'Informe um prazo base do PAC entre 1 e 365 dias.' };
    }
    if (toleranciaCorreiosDias.trim() === '' || !Number.isFinite(parsedCorreios) || parsedCorreios < 0 || parsedCorreios > 365) {
      return { error: 'Informe uma tolerância dos Correios entre 0 e 365 dias.' };
    }
    if (ncPercentualMinimo.trim() === '' || !Number.isFinite(parsedNcPct) || parsedNcPct < 0 || parsedNcPct > 100) {
      return { error: 'Informe um percentual mínimo de não-conformidade entre 0% e 100%.' };
    }
    if (atrasoMinimoLotes.trim() === '' || !Number.isFinite(parsedAtrasoMin) || parsedAtrasoMin < 1 || atrasoMinimoLotes.includes('.') || parsedAtrasoMin > 100) {
      return { error: 'Informe a quantidade mínima de entregas em atraso como um número inteiro entre 1 e 100.' };
    }
    if (perdaoAtrasoAtivo && (perdaoAtrasoDias.trim() === '' || !Number.isFinite(parsedPerdaoAtraso) || parsedPerdaoAtraso < 1 || parsedPerdaoAtraso > 3650)) {
      return { error: 'Informe o prazo de perdão de atrasos entre 1 e 3650 dias.' };
    }
    if (perdaoNcAtivo && (perdaoNcDias.trim() === '' || !Number.isFinite(parsedPerdaoNc) || parsedPerdaoNc < 1 || parsedPerdaoNc > 3650)) {
      return { error: 'Informe o prazo de perdão de não-conformidades entre 1 e 3650 dias.' };
    }

    return {
      config: sanitizeNotificationRules({
        prazoBaseDias: parsedBase,
        toleranciaCorreiosDias: parsedCorreios,
        ncPercentualMinimo: parsedNcPct,
        atrasoMinimoLotes: parsedAtrasoMin,
        perdaoAtrasoAtivo,
        perdaoAtrasoDias: perdaoAtrasoDias.trim() === '' ? DEFAULT_NOTIFICATION_RULES.perdaoAtrasoDias : parsedPerdaoAtraso,
        perdaoNcAtivo,
        perdaoNcDias: perdaoNcDias.trim() === '' ? DEFAULT_NOTIFICATION_RULES.perdaoNcDias : parsedPerdaoNc
      })
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const { config, error } = validateAndBuild();
    if (error || !config) {
      setFeedback({ type: 'error', message: error || 'Verifique os valores informados.' });
      return;
    }

    setIsSaving(true);
    try {
      await onSave(config);
      setFeedback({
        type: 'success',
        message: 'Regras de notificação salvas com sucesso e aplicadas em todo o sistema.'
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Não foi possível salvar as regras de notificação.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestoreDefaults = () => {
    setPrazoBaseDias(String(DEFAULT_NOTIFICATION_RULES.prazoBaseDias));
    setToleranciaCorreiosDias(String(DEFAULT_NOTIFICATION_RULES.toleranciaCorreiosDias));
    setNcPercentualMinimo(String(DEFAULT_NOTIFICATION_RULES.ncPercentualMinimo));
    setAtrasoMinimoLotes(String(DEFAULT_NOTIFICATION_RULES.atrasoMinimoLotes));
    setPerdaoAtrasoAtivo(DEFAULT_NOTIFICATION_RULES.perdaoAtrasoAtivo);
    setPerdaoAtrasoDias(String(DEFAULT_NOTIFICATION_RULES.perdaoAtrasoDias));
    setPerdaoNcAtivo(DEFAULT_NOTIFICATION_RULES.perdaoNcAtivo);
    setPerdaoNcDias(String(DEFAULT_NOTIFICATION_RULES.perdaoNcDias));
    setFeedback({
      type: 'success',
      message: 'Valores padrão restaurados no formulário. Clique em "Salvar Regras" para confirmar.'
    });
  };

  const previewNcPct = Number.isFinite(parsedNcPct) ? parsedNcPct : rules.ncPercentualMinimo;
  const previewAtrasoMin = Number.isFinite(parsedAtrasoMin) && parsedAtrasoMin >= 1 ? Math.round(parsedAtrasoMin) : rules.atrasoMinimoLotes;
  const previewPerdaoAtraso = Number.isFinite(parsedPerdaoAtraso) && parsedPerdaoAtraso >= 1 ? Math.round(parsedPerdaoAtraso) : rules.perdaoAtrasoDias;
  const previewPerdaoNc = Number.isFinite(parsedPerdaoNc) && parsedPerdaoNc >= 1 ? Math.round(parsedPerdaoNc) : rules.perdaoNcDias;

  return (
    <form onSubmit={handleSubmit} className="space-y-8 animate-in fade-in duration-200 text-slate-900">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2 text-[#0F4C5C]">
            <SlidersHorizontal size={18} />
            <h4 className="font-display font-bold tracking-tight text-lg text-slate-900">
              Regras de Geração de Notificações e Perdão Automático
            </h4>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Defina os parâmetros de prazo, os gatilhos que colocam um PAC na fila de pendências e após quantos dias ocorrências antigas não notificadas são perdoadas da listagem ativa — mantendo o histórico completo preservado para consulta e relatório do PAC.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw size={14} />
            Restaurar Padrões
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="min-h-[40px] px-5 py-2 rounded-lg bg-[#0F4C5C] hover:bg-[#0B3B48] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Salvar Regras
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`px-4 py-3 rounded-lg border text-sm flex items-center gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle size={16} className="text-red-600 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Block 1: Prazos e Gatilhos de Entrada em Pendentes */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <div>
            <h5 className="font-display font-semibold text-base text-slate-900">
              1. Prazos e Gatilhos de Entrada em Pendentes
            </h5>
            <p className="text-xs text-slate-500 mt-0.5">
              Controla quando um lote é considerado fora do prazo e quantos desvios ativos levam o PAC à fila de notificações.
            </p>
          </div>
          <div className="text-xs text-slate-600 whitespace-nowrap shrink-0">
            Limite efetivo sem recessos:{' '}
            <strong className="font-mono tabular-nums text-slate-900 text-sm">
              {effectiveLimitDays} dias corridos
            </strong>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">
          <div className="space-y-1.5">
            <label htmlFor="rule-prazo-base" className="block text-sm font-medium text-slate-800">
              Prazo base de entrega do PAC (dias)
            </label>
            <input
              id="rule-prazo-base"
              type="number"
              min={1}
              max={365}
              step={1}
              value={prazoBaseDias}
              onChange={(e) => setPrazoBaseDias(e.target.value)}
              className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20"
            />
            <p className="text-xs text-slate-500">
              Dias corridos contados a partir da Data Inicial do lote até o envio pelo PAC (padrão: 10).
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rule-tolerancia-correios" className="block text-sm font-medium text-slate-800">
              Tolerância dos Correios (dias)
            </label>
            <input
              id="rule-tolerancia-correios"
              type="number"
              min={0}
              max={365}
              step={1}
              value={toleranciaCorreiosDias}
              onChange={(e) => setToleranciaCorreiosDias(e.target.value)}
              className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20"
            />
            <p className="text-xs text-slate-500">
              Dias adicionais de trânsito postal somados ao prazo base e às ampliações/recessos (padrão: 7).
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rule-nc-percent" className="block text-sm font-medium text-slate-800">
              Percentual mínimo de Não-Conformidades no lote (%)
            </label>
            <input
              id="rule-nc-percent"
              type="number"
              min={0}
              max={100}
              step={0.5}
              value={ncPercentualMinimo}
              onChange={(e) => setNcPercentualMinimo(e.target.value)}
              className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20"
            />
            <p className="text-xs text-slate-500">
              Lotes com taxa de placas não-conformes estritamente acima deste valor indicam notificação (padrão: 10%).
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rule-atraso-min" className="block text-sm font-medium text-slate-800">
              Mínimo de entregas fora do prazo para indicar notificação
            </label>
            <input
              id="rule-atraso-min"
              type="number"
              min={1}
              max={100}
              step={1}
              value={atrasoMinimoLotes}
              onChange={(e) => setAtrasoMinimoLotes(e.target.value)}
              className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20"
            />
            <p className="text-xs text-slate-500">
              Quantidade de lotes entregues fora do prazo (ativos e sem perdão) necessária para o PAC aparecer em Pendentes (padrão: 3).
            </p>
          </div>
        </div>
      </section>

      <hr className="border-slate-200" />

      {/* Block 2: Perdão Automático de Ocorrências */}
      <section className="space-y-5">
        <div>
          <h5 className="font-display font-semibold text-base text-slate-900">
            2. Perdão Automático por Prazo (a partir da Data de Recebimento)
          </h5>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Quando ativado, erros não notificados cuja data de recebimento ultrapasse a quantidade de dias abaixo deixam a listagem de Pendentes automaticamente. Todos os registros permanecem salvos e visíveis no Histórico do PAC e nos Relatórios em PDF e Excel.
          </p>
        </div>

        <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-slate-50/40">
          {/* Forgiveness Row 1: Entregas fora do prazo */}
          <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 flex-1">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  role="switch"
                  aria-checked={perdaoAtrasoAtivo}
                  aria-label="Ativar perdão automático de entregas fora do prazo"
                  onClick={() => setPerdaoAtrasoAtivo(v => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C] focus-visible:ring-offset-2 ${
                    perdaoAtrasoAtivo ? 'bg-[#0F4C5C]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                      perdaoAtrasoAtivo ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
                <span className="text-sm font-semibold text-slate-900">
                  Perdoar entregas fora do prazo automaticamente
                </span>
                <span className="text-xs font-medium text-slate-500">
                  · {perdaoAtrasoAtivo ? 'Ativo' : 'Desativado'}
                </span>
              </div>
              <p className="text-xs text-slate-500 pl-14">
                Atrasos sem notificação emitida recebidos há mais de{' '}
                <span className="font-mono tabular-nums font-medium text-slate-700">{previewPerdaoAtraso} dias</span>{' '}
                deixam de contar para pendência ativa.
              </p>
            </div>

            <div className="flex items-center gap-2.5 pl-14 md:pl-0 shrink-0">
              <label htmlFor="rule-perdao-atraso-dias" className="text-xs font-medium text-slate-600 whitespace-nowrap">
                Perdoar após
              </label>
              <input
                id="rule-perdao-atraso-dias"
                type="number"
                min={1}
                max={3650}
                step={1}
                disabled={!perdaoAtrasoAtivo}
                value={perdaoAtrasoDias}
                onChange={(e) => setPerdaoAtrasoDias(e.target.value)}
                className="w-24 min-h-[40px] px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 text-right focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20 disabled:bg-slate-100 disabled:text-slate-400"
              />
              <span className="text-xs text-slate-600 whitespace-nowrap">dias do recebimento</span>
            </div>
          </div>

          {/* Forgiveness Row 2: Não-Conformidades (placas) */}
          <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 flex-1">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  role="switch"
                  aria-checked={perdaoNcAtivo}
                  aria-label="Ativar perdão automático de não-conformidades"
                  onClick={() => setPerdaoNcAtivo(v => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C] focus-visible:ring-offset-2 ${
                    perdaoNcAtivo ? 'bg-[#0F4C5C]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                      perdaoNcAtivo ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
                <span className="text-sm font-semibold text-slate-900">
                  Perdoar não-conformidades (placas) automaticamente
                </span>
                <span className="text-xs font-medium text-slate-500">
                  · {perdaoNcAtivo ? 'Ativo' : 'Desativado'}
                </span>
              </div>
              <p className="text-xs text-slate-500 pl-14">
                Lotes com não-conformidades sem notificação emitida recebidos há mais de{' '}
                <span className="font-mono tabular-nums font-medium text-slate-700">{previewPerdaoNc} dias</span>{' '}
                saem da listagem ativa e ficam registrados no histórico do PAC.
              </p>
            </div>

            <div className="flex items-center gap-2.5 pl-14 md:pl-0 shrink-0">
              <label htmlFor="rule-perdao-nc-dias" className="text-xs font-medium text-slate-600 whitespace-nowrap">
                Perdoar após
              </label>
              <input
                id="rule-perdao-nc-dias"
                type="number"
                min={1}
                max={3650}
                step={1}
                disabled={!perdaoNcAtivo}
                value={perdaoNcDias}
                onChange={(e) => setPerdaoNcDias(e.target.value)}
                className="w-24 min-h-[40px] px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 text-right focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20 disabled:bg-slate-100 disabled:text-slate-400"
              />
              <span className="text-xs text-slate-600 whitespace-nowrap">dias do recebimento</span>
            </div>
          </div>
        </div>
      </section>

      {/* Dynamic Plain-Language Summary */}
      <section className="rounded-xl bg-[#ECF6F8]/60 border border-[#0F4C5C]/15 p-5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h6 className="text-xs font-semibold text-[#0F4C5C]">
            Resumo da regra configurada
          </h6>
          {hasUnsavedChanges && (
            <span className="text-xs font-medium text-amber-700">
              Alterações pendentes — clique em Salvar Regras para aplicar
            </span>
          )}
        </div>
        <p className="text-sm text-slate-800 leading-relaxed">
          Um PAC entra em <strong>PACs Pendentes</strong> quando possuir pelo menos{' '}
          <strong className="font-mono tabular-nums">1 lote</strong> com mais de{' '}
          <strong className="font-mono tabular-nums">{previewNcPct}%</strong> de não-conformidade
          {perdaoNcAtivo ? (
            <>
              {' '}recebido nos últimos <strong className="font-mono tabular-nums">{previewPerdaoNc} dias</strong>
            </>
          ) : (
            <> (sem perdão automático por prazo)</>
          )}
          {' '}<strong>ou</strong> acumular{' '}
          <strong className="font-mono tabular-nums">
            {previewAtrasoMin} {previewAtrasoMin === 1 ? 'entrega' : 'entregas'}
          </strong>{' '}
          fora do prazo (acima de <strong className="font-mono tabular-nums">{effectiveLimitDays} dias</strong>
          {', '}somados eventuais recessos)
          {perdaoAtrasoAtivo ? (
            <>
              {' '}recebidas nos últimos <strong className="font-mono tabular-nums">{previewPerdaoAtraso} dias</strong>
            </>
          ) : (
            <> (sem perdão automático por prazo)</>
          )}
          . Ocorrências perdoadas permanecem acessíveis no Histórico do PAC e no Relatório em PDF/Excel.
        </p>
      </section>
    </form>
  );
}
