import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Save,
  Loader2,
  BarChart3,
  ArrowRight
} from 'lucide-react';
import {
  ProductivityWeightsConfig,
  DEFAULT_PRODUCTIVITY_WEIGHTS,
  formatWeightPercent,
  roundWeightToOneDecimal
} from '../types/productivityWeights';

interface ProductivityWeightsPanelProps {
  weights: ProductivityWeightsConfig;
  onSave: (nextWeights: ProductivityWeightsConfig) => Promise<void> | void;
  onGoToStats?: () => void;
}

function parseDraftNumber(raw: string): number {
  const normalized = raw.trim().replace(',', '.');
  if (normalized === '') return NaN;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : NaN;
}

function formatAuditDate(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export default function ProductivityWeightsPanel({
  weights,
  onSave,
  onGoToStats
}: ProductivityWeightsPanelProps) {
  const [recebidoInput, setRecebidoInput] = useState<string>(String(weights.recebido));
  const [lidoInput, setLidoInput] = useState<string>(String(weights.lido));
  const [informadoInput, setInformadoInput] = useState<string>(String(weights.informado));

  const [isSaving, setIsSaving] = useState(false);
  const savingLockRef = useRef(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    setRecebidoInput(String(weights.recebido));
    setLidoInput(String(weights.lido));
    setInformadoInput(String(weights.informado));
  }, [weights.recebido, weights.lido, weights.informado]);

  const parsedRecebido = parseDraftNumber(recebidoInput);
  const parsedLido = parseDraftNumber(lidoInput);
  const parsedInformado = parseDraftNumber(informadoInput);

  const isRecebidoValid = Number.isFinite(parsedRecebido) && parsedRecebido >= 0 && parsedRecebido <= 100;
  const isLidoValid = Number.isFinite(parsedLido) && parsedLido >= 0 && parsedLido <= 100;
  const isInformadoValid = Number.isFinite(parsedInformado) && parsedInformado >= 0 && parsedInformado <= 100;
  const allFieldsValid = isRecebidoValid && isLidoValid && isInformadoValid;

  const rRounded = isRecebidoValid ? roundWeightToOneDecimal(parsedRecebido) : 0;
  const lRounded = isLidoValid ? roundWeightToOneDecimal(parsedLido) : 0;
  const iRounded = isInformadoValid ? roundWeightToOneDecimal(parsedInformado) : 0;

  const totalTenths = Math.round(rRounded * 10) + Math.round(lRounded * 10) + Math.round(iRounded * 10);
  const totalPercent = totalTenths / 10;
  const deltaTenths = 1000 - totalTenths;
  const isSumExact = allFieldsValid && totalTenths === 1000;

  const hasUnsavedChanges =
    !allFieldsValid ||
    Math.round(rRounded * 10) !== Math.round(weights.recebido * 10) ||
    Math.round(lRounded * 10) !== Math.round(weights.lido * 10) ||
    Math.round(iRounded * 10) !== Math.round(weights.informado * 10);

  const isAlreadyDefault =
    allFieldsValid &&
    Math.round(rRounded * 10) === Math.round(DEFAULT_PRODUCTIVITY_WEIGHTS.recebido * 10) &&
    Math.round(lRounded * 10) === Math.round(DEFAULT_PRODUCTIVITY_WEIGHTS.lido * 10) &&
    Math.round(iRounded * 10) === Math.round(DEFAULT_PRODUCTIVITY_WEIGHTS.informado * 10);

  const barScale = totalPercent > 100 ? totalPercent : 100;
  const barRecebidoWidth = Math.max(0, (rRounded / barScale) * 100);
  const barLidoWidth = Math.max(0, (lRounded / barScale) * 100);
  const barInformadoWidth = Math.max(0, (iRounded / barScale) * 100);

  const handleRestoreDefaults = () => {
    setRecebidoInput(String(DEFAULT_PRODUCTIVITY_WEIGHTS.recebido));
    setLidoInput(String(DEFAULT_PRODUCTIVITY_WEIGHTS.lido));
    setInformadoInput(String(DEFAULT_PRODUCTIVITY_WEIGHTS.informado));
    setFeedback(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingLockRef.current || isSaving) return;
    setFeedback(null);

    if (!allFieldsValid) {
      setFeedback({
        type: 'error',
        message: 'Informe percentuais numéricos válidos entre 0% e 100% nas três etapas.'
      });
      return;
    }

    if (!isSumExact) {
      const diffText = formatWeightPercent(Math.abs(deltaTenths) / 10);
      setFeedback({
        type: 'error',
        message:
          deltaTenths > 0
            ? `A soma atual é ${formatWeightPercent(totalPercent)}. Faltam ${diffText} para fechar 100%.`
            : `A soma atual é ${formatWeightPercent(totalPercent)}. Reduza ${diffText} para fechar exatamente 100%.`
      });
      return;
    }

    savingLockRef.current = true;
    setIsSaving(true);
    try {
      await onSave({
        recebido: rRounded,
        lido: lRounded,
        informado: iRounded
      });
      setFeedback({
        type: 'success',
        message: 'Pesos de produtividade salvos na nuvem e aplicados em Estatísticas para toda a equipe.'
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Não foi possível salvar os pesos de produtividade.'
      });
    } finally {
      savingLockRef.current = false;
      setIsSaving(false);
    }
  };

  const formattedAuditDate = formatAuditDate(weights.updatedAt);

  return (
    <form onSubmit={handleSubmit} className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300 text-[#1e293b]">
      <div className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8 space-y-6">
        {/* Cabeçalho */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <BarChart3 size={20} className="text-[#0F4C5C] shrink-0" />
              <h4 className="font-display font-bold tracking-tight text-lg text-slate-900">
                Pesos da Produtividade por Atividade
              </h4>
            </div>
            <p className="text-sm text-slate-600 max-w-2xl">
              Defina o peso percentual de complexidade de cada etapa do fluxo interno. Os valores são aplicados dinamicamente no cálculo do <strong>Score Ponderado</strong> e da <strong>Participação (%)</strong> na aba Estatísticas sem alterar registros históricos de lotes.
            </p>
            {(formattedAuditDate || weights.updatedBy) && (
              <p className="text-xs text-slate-500 pt-1">
                Última atualização
                {formattedAuditDate ? (
                  <>
                    {' '}em <span className="font-mono tabular-nums text-slate-700">{formattedAuditDate}</span>
                  </>
                ) : null}
                {weights.updatedBy ? (
                  <>
                    {' '}· <span className="text-slate-700">{weights.updatedBy}</span>
                  </>
                ) : null}
              </p>
            )}
          </div>

          {onGoToStats && (
            <button
              type="button"
              onClick={onGoToStats}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F4C5C] bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Ver em Estatísticas</span>
              <ArrowRight size={14} />
            </button>
          )}
        </div>

        {/* Três etapas lado a lado */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Recebidos */}
          <div className="p-4 sm:p-5 rounded-xl bg-slate-50/70 border border-slate-200 space-y-3">
            <div className="space-y-1">
              <label htmlFor="weight-recebido" className="block text-sm font-semibold text-amber-900">
                Etapa Recebidos
              </label>
              <p className="text-xs text-slate-500 leading-relaxed">
                Registro inicial de entrada e triagem do lote no sistema.
              </p>
            </div>
            <div className="relative">
              <input
                id="weight-recebido"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="0.5"
                value={recebidoInput}
                onChange={(e) => {
                  setRecebidoInput(e.target.value);
                  setFeedback(null);
                }}
                className={`w-full pr-10 pl-3.5 py-2.5 bg-white border rounded-lg font-mono text-2xl font-bold tabular-nums text-slate-900 focus:outline-none focus:ring-2 transition-colors ${
                  isRecebidoValid
                    ? 'border-slate-300 focus:border-[#0F4C5C] focus:ring-[#0F4C5C]/20'
                    : 'border-red-300 focus:border-red-500 focus:ring-red-200'
                }`}
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 font-mono text-base font-semibold text-slate-400">
                %
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Padrão original: <span className="font-mono tabular-nums font-medium text-slate-700">3%</span>
            </p>
          </div>

          {/* Lidos */}
          <div className="p-4 sm:p-5 rounded-xl bg-slate-50/70 border border-slate-200 space-y-3">
            <div className="space-y-1">
              <label htmlFor="weight-lido" className="block text-sm font-semibold text-blue-900">
                Etapa Lidos
              </label>
              <p className="text-xs text-slate-500 leading-relaxed">
                Leitura técnica e conferência preliminar dos ensaios do lote.
              </p>
            </div>
            <div className="relative">
              <input
                id="weight-lido"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="0.5"
                value={lidoInput}
                onChange={(e) => {
                  setLidoInput(e.target.value);
                  setFeedback(null);
                }}
                className={`w-full pr-10 pl-3.5 py-2.5 bg-white border rounded-lg font-mono text-2xl font-bold tabular-nums text-slate-900 focus:outline-none focus:ring-2 transition-colors ${
                  isLidoValid
                    ? 'border-slate-300 focus:border-[#0F4C5C] focus:ring-[#0F4C5C]/20'
                    : 'border-red-300 focus:border-red-500 focus:ring-red-200'
                }`}
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 font-mono text-base font-semibold text-slate-400">
                %
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Padrão original: <span className="font-mono tabular-nums font-medium text-slate-700">27%</span>
            </p>
          </div>

          {/* Informados */}
          <div className="p-4 sm:p-5 rounded-xl bg-slate-50/70 border border-slate-200 space-y-3">
            <div className="space-y-1">
              <label htmlFor="weight-informado" className="block text-sm font-semibold text-emerald-900">
                Etapa Informados
              </label>
              <p className="text-xs text-slate-500 leading-relaxed">
                Validação final, conferência completa e conclusão formal do lote.
              </p>
            </div>
            <div className="relative">
              <input
                id="weight-informado"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="0.5"
                value={informadoInput}
                onChange={(e) => {
                  setInformadoInput(e.target.value);
                  setFeedback(null);
                }}
                className={`w-full pr-10 pl-3.5 py-2.5 bg-white border rounded-lg font-mono text-2xl font-bold tabular-nums text-slate-900 focus:outline-none focus:ring-2 transition-colors ${
                  isInformadoValid
                    ? 'border-slate-300 focus:border-[#0F4C5C] focus:ring-[#0F4C5C]/20'
                    : 'border-red-300 focus:border-red-500 focus:ring-red-200'
                }`}
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 font-mono text-base font-semibold text-slate-400">
                %
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Padrão original: <span className="font-mono tabular-nums font-medium text-slate-700">70%</span>
            </p>
          </div>
        </div>

        {/* Barra proporcional + Validação de soma exata de 100% */}
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700">Distribuição proporcional configurada</span>
            <div className="flex flex-wrap items-center gap-3 text-slate-600">
              <span>
                Recebidos <strong className="font-mono tabular-nums text-amber-800">{formatWeightPercent(rRounded)}</strong>
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                Lidos <strong className="font-mono tabular-nums text-blue-800">{formatWeightPercent(lRounded)}</strong>
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                Informados <strong className="font-mono tabular-nums text-emerald-800">{formatWeightPercent(iRounded)}</strong>
              </span>
            </div>
          </div>

          <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex border border-slate-200">
            {barRecebidoWidth > 0 && (
              <div
                style={{ width: `${barRecebidoWidth}%` }}
                className="h-full bg-amber-500 transition-all duration-200"
                title={`Recebidos: ${formatWeightPercent(rRounded)}`}
              />
            )}
            {barLidoWidth > 0 && (
              <div
                style={{ width: `${barLidoWidth}%` }}
                className="h-full bg-blue-500 transition-all duration-200"
                title={`Lidos: ${formatWeightPercent(lRounded)}`}
              />
            )}
            {barInformadoWidth > 0 && (
              <div
                style={{ width: `${barInformadoWidth}%` }}
                className="h-full bg-emerald-500 transition-all duration-200"
                title={`Informados: ${formatWeightPercent(iRounded)}`}
              />
            )}
          </div>

          <div
            className={`px-4 py-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
              isSumExact
                ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                : !allFieldsValid || deltaTenths < 0
                ? 'bg-red-50/70 border-red-200 text-red-900'
                : 'bg-amber-50/70 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-center gap-2 font-medium">
              {isSumExact ? (
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle size={16} className={!allFieldsValid || deltaTenths < 0 ? 'text-red-600 shrink-0' : 'text-amber-600 shrink-0'} />
              )}
              <span>
                {!allFieldsValid
                  ? 'Informe valores numéricos entre 0% e 100% em todas as três etapas.'
                  : isSumExact
                  ? 'Soma válida: os três percentuais fecham exatamente 100%.'
                  : deltaTenths > 0
                  ? `Faltam ${formatWeightPercent(deltaTenths / 10)} para atingir a soma obrigatória de 100%.`
                  : `Excede em ${formatWeightPercent(Math.abs(deltaTenths) / 10)} — reduza os valores para fechar exatamente 100%.`}
              </span>
            </div>
            <div className="font-mono font-bold tabular-nums text-sm whitespace-nowrap shrink-0">
              Total: {allFieldsValid ? formatWeightPercent(totalPercent) : '—'}
            </div>
          </div>
        </div>

        {/* Simulação prática por 100 ensaios */}
        <div className="px-4 py-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-700">Simulação rápida (a cada 100 ensaios):</span>
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Recebidos ={' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {rRounded.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} pts
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Lidos ={' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {lRounded.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} pts
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Informados ={' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {iRounded.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} pts
              </strong>
            </span>
          </div>
        </div>

        {/* Mensagem de retorno pós-salvamento */}
        {feedback && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle size={16} className="shrink-0 text-red-600" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        {/* Rodapé de ações */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-200">
          <button
            type="button"
            onClick={handleRestoreDefaults}
            disabled={isSaving || isAlreadyDefault}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw size={15} />
            <span>Restaurar Padrão (3% / 27% / 70%)</span>
          </button>

          <button
            type="submit"
            disabled={isSaving || !isSumExact || !hasUnsavedChanges}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#0F4C5C] hover:bg-[#0b3b47] rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSaving ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                <span>Salvando...</span>
              </>
            ) : (
              <>
                <Save size={15} />
                <span>Salvar Pesos</span>
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
