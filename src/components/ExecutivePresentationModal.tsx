import React, { useMemo, useState } from 'react';
import { X, Download, Check, FileText, ArrowRight } from 'lucide-react';
import {
  buildExecutivePresentationData,
  generateExecutivePresentationPdf,
  type ExecutivePresentationOptions,
} from '../utils/executivePresentationPdf';

interface ExecutivePresentationModalProps extends ExecutivePresentationOptions {
  isOpen: boolean;
  onClose: () => void;
}

export function ExecutivePresentationModal({
  isOpen,
  onClose,
  logoUrl,
  productivityWeights,
  notificationRules,
}: ExecutivePresentationModalProps) {
  const [downloaded, setDownloaded] = useState(false);

  const data = useMemo(
    () =>
      buildExecutivePresentationData({
        logoUrl,
        productivityWeights,
        notificationRules,
      }),
    [logoUrl, productivityWeights, notificationRules]
  );

  if (!isOpen) return null;

  const handleDownloadPdf = () => {
    generateExecutivePresentationPdf({
      logoUrl,
      productivityWeights,
      notificationRules,
    });
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 3000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="executive-presentation-title"
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Sticky Modal Toolbar */}
        <div className="px-5 sm:px-7 py-4 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-xs text-slate-500">
              Documento Institucional <span aria-hidden="true">·</span> 5 páginas A4 <span aria-hidden="true">·</span> {data.generatedDate}
            </p>
            <h2
              id="executive-presentation-title"
              className="text-base sm:text-lg font-display font-bold text-slate-900 truncate"
            >
              Apresentação Executiva para a Diretoria
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F4C5C] hover:bg-[#0B3B48] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40"
            >
              {downloaded ? (
                <>
                  <Check size={16} className="shrink-0" />
                  <span>PDF baixado</span>
                </>
              ) : (
                <>
                  <Download size={16} className="shrink-0" />
                  <span>Baixar PDF Executivo</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar prévia executiva"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Editorial Dossier Preview */}
        <div className="flex-1 overflow-y-auto bg-slate-50/70 p-4 sm:p-8">
          <article className="max-w-4xl mx-auto bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Editorial Institutional Cover Header */}
            <header className="bg-[#0F4C5C] text-white px-6 sm:px-10 py-8 sm:py-10 space-y-5">
              <div className="flex items-center gap-3.5">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt="Logotipo institucional"
                    referrerPolicy="no-referrer"
                    className="h-11 w-11 rounded-lg bg-white p-1 object-contain shrink-0"
                  />
                ) : (
                  <div className="h-10 w-10 rounded-lg bg-white text-[#0F4C5C] flex items-center justify-center font-display font-bold text-sm shrink-0">
                    IP
                  </div>
                )}
                <div>
                  <p className="text-xs font-semibold text-white">IPEM-PR</p>
                  <p className="text-xs text-white/75">Gestão Operacional, Metrológica e Regulatória</p>
                </div>
              </div>

              <div className="space-y-2.5 max-w-3xl">
                <p className="text-xs font-medium tracking-wide text-white/80">
                  Apresentação Executiva para a Diretoria
                </p>
                <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight leading-tight text-balance">
                  Lotes Ensaio: Plataforma Integrada de Gestão de Cronotacógrafos
                </h1>
                <p className="text-sm sm:text-[15px] text-white/85 leading-relaxed">
                  Controle ponta a ponta de recebimento de lotes, leitura óptica de disco e fita com câmera integrada, inteligência de desempenho de PACs e conformidade regulatória.
                </p>
              </div>
            </header>

            <div className="px-6 sm:px-10 py-8 space-y-10 divide-y divide-slate-200">
              {/* Section 01: Executive Summary + 4 Pillars */}
              <section className="space-y-5">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#0F4C5C]">01. Visão Geral</p>
                  <h3 className="text-lg sm:text-xl font-display font-bold text-slate-900">
                    Sumário Executivo e Propósito Estratégico
                  </h3>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
                  O aplicativo <strong>Lotes Ensaio</strong> centraliza toda a rotina operacional e regulatória dos ensaios de cronotacógrafos enviados pelos Postos de Atendimento Credenciados (PACs), substituindo controles manuais em planilhas dispersas por um ambiente único em nuvem com rastreabilidade integral, estação metrológica com câmera integrada e indicadores de gestão em tempo real.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  {data.pillars.map((pillar) => (
                    <div
                      key={pillar.index}
                      className="p-4 rounded-lg border border-slate-200 bg-slate-50/50 space-y-1.5"
                    >
                      <p className="text-xs font-mono font-semibold text-[#0F4C5C] tabular-nums">
                        {pillar.index}. {pillar.title}
                      </p>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {pillar.summary}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Section 02: Operational Lifecycle */}
              <section className="pt-8 space-y-5">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#0F4C5C]">02. Fluxo Ponta a Ponta</p>
                  <h3 className="text-lg sm:text-xl font-display font-bold text-slate-900">
                    Ciclo de Vida do Lote na Plataforma
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {data.lifecycleStages.map((stage, idx) => (
                    <div
                      key={stage.step}
                      className={`p-4 rounded-lg border space-y-1.5 ${
                        idx === 3
                          ? 'bg-[#ECF6F8]/70 border-[#0F4C5C]/30'
                          : 'bg-slate-50/60 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-mono font-semibold text-[#0F4C5C]">
                        <span>Etapa {stage.step}</span>
                        {idx < 3 && <ArrowRight size={13} className="hidden lg:block opacity-60" aria-hidden="true" />}
                      </div>
                      <p className="text-sm font-semibold text-slate-900">{stage.title}</p>
                      <p className="text-xs text-slate-600 leading-relaxed">{stage.detail}</p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Section 03: Core Modules */}
              <section className="pt-8 space-y-6">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#0F4C5C]">03. Arquitetura Funcional</p>
                  <h3 className="text-lg sm:text-xl font-display font-bold text-slate-900">
                    Módulos Integrados do Aplicativo
                  </h3>
                </div>

                <div className="space-y-6">
                  {data.modules.map((mod) => (
                    <div key={mod.index} className="space-y-2.5 pb-5 border-b border-slate-100 last:border-b-0 last:pb-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h4 className="text-base font-display font-bold text-slate-900">
                          <span className="font-mono text-[#0F4C5C] mr-1.5">{mod.index}.</span>
                          {mod.name}
                        </h4>
                        <span className="text-xs text-slate-500">{mod.audience}</span>
                      </div>
                      <p className="text-sm text-slate-600 leading-relaxed">{mod.summary}</p>
                      <ul className="space-y-1.5 pt-1">
                        {mod.highlights.map((item) => (
                          <li key={item} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#0F4C5C] mt-2 shrink-0" aria-hidden="true" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>

              {/* Section 04: RBAC Matrix */}
              <section className="pt-8 space-y-5">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#0F4C5C]">04. Governança e Segurança</p>
                  <h3 className="text-lg sm:text-xl font-display font-bold text-slate-900">
                    Matriz de Perfis de Acesso (RBAC)
                  </h3>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse border border-slate-200 rounded-lg overflow-hidden">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="py-2.5 px-3.5">Módulo / Recurso</th>
                        <th className="py-2.5 px-3.5">Administrador</th>
                        <th className="py-2.5 px-3.5">Operador</th>
                        <th className="py-2.5 px-3.5">Visualizador</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs sm:text-sm">
                      {data.rbacRows.map((row) => (
                        <tr key={row.area} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3.5 font-medium text-slate-900">{row.area}</td>
                          <td className="py-2.5 px-3.5 font-medium text-[#0F4C5C]">{row.admin}</td>
                          <td className="py-2.5 px-3.5 text-slate-700">{row.operator}</td>
                          <td className={`py-2.5 px-3.5 ${row.viewer === 'Bloqueado' ? 'text-slate-400' : 'text-slate-700'}`}>
                            {row.viewer}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Section 05: Before vs After */}
              <section className="pt-8 space-y-5">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#0F4C5C]">05. Impacto para a Diretoria</p>
                  <h3 className="text-lg sm:text-xl font-display font-bold text-slate-900">
                    Evolução Operacional: Antes vs. Depois
                  </h3>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse border border-slate-200 rounded-lg overflow-hidden">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="py-2.5 px-3.5 w-[24%]">Dimensão</th>
                        <th className="py-2.5 px-3.5 w-[38%]">Cenário Anterior</th>
                        <th className="py-2.5 px-3.5 w-[38%]">Com a Plataforma Lotes Ensaio</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs sm:text-sm">
                      {data.comparisonRows.map((row) => (
                        <tr key={row.dimension} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3.5 font-medium text-slate-900 align-top">{row.dimension}</td>
                          <td className="py-2.5 px-3.5 text-slate-500 align-top">{row.before}</td>
                          <td className="py-2.5 px-3.5 text-emerald-800 font-medium align-top">{row.after}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="p-4 rounded-lg bg-[#ECF6F8]/80 border border-[#0F4C5C]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <FileText size={18} className="text-[#0F4C5C] shrink-0 mt-0.5" aria-hidden="true" />
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                      O arquivo PDF inclui diagramação completa em 5 páginas A4, parâmetros ativos do sistema e síntese executiva pronta para apresentação ou envio por e-mail.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#0F4C5C] hover:bg-[#0B3B48] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download size={14} />
                    <span>Baixar PDF agora</span>
                  </button>
                </div>
              </section>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
