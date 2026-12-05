import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Search,
  Printer,
  FileSpreadsheet,
  Calendar,
  FileText,
  Clock,
  AlertCircle,
  History,
  Bell
} from 'lucide-react';
import { format, startOfDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { utils, writeFile } from 'xlsx';
import { NotificationRulesConfig } from '../types/notificationRules';

interface PacReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialPacId?: string | null;
  pacs: any[];
  evaluatedBatches: any[];
  generatedNotifications: any[];
  notificationRules: NotificationRulesConfig;
  logoUrl?: string;
}

function getSafeDate(value: any): Date | null {
  if (!value) return null;
  if (typeof value.toDate === 'function') {
    try {
      const d = value.toDate();
      return d instanceof Date && !isNaN(d.getTime()) ? d : null;
    } catch {
      return null;
    }
  }
  if (value instanceof Date) {
    return !isNaN(value.getTime()) ? value : null;
  }
  if (typeof value === 'object' && typeof value.seconds === 'number') {
    const d = new Date(value.seconds * 1000);
    return !isNaN(d.getTime()) ? d : null;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    return !isNaN(d.getTime()) ? d : null;
  }
  return null;
}

function formatDateShort(value: any): string {
  const d = getSafeDate(value);
  return d ? format(d, 'dd/MM/yyyy', { locale: ptBR }) : '-';
}

function formatDateTime(value: any): string {
  const d = getSafeDate(value);
  return d ? format(d, 'dd/MM/yyyy HH:mm', { locale: ptBR }) : '-';
}

function parseInputDate(yyyyMmDd: string): Date | null {
  if (!yyyyMmDd) return null;
  const parts = yyyyMmDd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function escapeHtml(text: any): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getStatusLabel(status?: string): string {
  if (status === 'DEFESA_RECEBIDA') return 'Defesa Recebida';
  if (status === 'RETIFICADA') return 'Retificada';
  return 'Aguardando Defesa';
}

export default function PacReportModal({
  isOpen,
  onClose,
  initialPacId = null,
  pacs,
  evaluatedBatches,
  generatedNotifications,
  notificationRules,
  logoUrl = ''
}: PacReportModalProps) {
  const sortedPacs = useMemo(() => {
    return [...(pacs || [])].sort((a, b) =>
      (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' })
    );
  }, [pacs]);

  const [pacSearch, setPacSearch] = useState('');
  const [selectedPacId, setSelectedPacId] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    setPacSearch('');
    if (initialPacId && sortedPacs.some(p => p.id === initialPacId)) {
      setSelectedPacId(initialPacId);
    } else if (sortedPacs.length > 0) {
      setSelectedPacId(prev => (prev && sortedPacs.some(p => p.id === prev) ? prev : sortedPacs[0].id));
    }
  }, [isOpen, initialPacId, sortedPacs]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const filteredPacs = useMemo(() => {
    const q = pacSearch.trim().toLowerCase();
    if (!q) return sortedPacs;
    return sortedPacs.filter(p =>
      (p.name || '').toLowerCase().includes(q) ||
      (p.razaoSocial || '').toLowerCase().includes(q) ||
      (p.cnpj || '').toLowerCase().includes(q)
    );
  }, [sortedPacs, pacSearch]);

  useEffect(() => {
    if (!isOpen) return;
    if (filteredPacs.length > 0 && !filteredPacs.some(p => p.id === selectedPacId)) {
      setSelectedPacId(filteredPacs[0].id);
    }
  }, [filteredPacs, selectedPacId, isOpen]);

  const selectedPac = useMemo(() => {
    return sortedPacs.find(p => p.id === selectedPacId) || null;
  }, [sortedPacs, selectedPacId]);

  const reportData = useMemo(() => {
    if (!selectedPac) {
      return {
        allBatches: [],
        activePending: [],
        forgivenOccurrences: [],
        forgivenDelaysCount: 0,
        forgivenNcsCount: 0,
        notifications: []
      };
    }

    const startObj = parseInputDate(startDate);
    const endObj = parseInputDate(endDate);
    const startMs = startObj ? startOfDay(startObj).getTime() : null;
    const endMs = endObj ? startOfDay(endObj).getTime() : null;

    const matchesDateFilter = (dateValue: any): boolean => {
      if (startMs === null && endMs === null) return true;
      const d = getSafeDate(dateValue);
      if (!d) return false;
      const ms = startOfDay(d).getTime();
      if (startMs !== null && ms < startMs) return false;
      if (endMs !== null && ms > endMs) return false;
      return true;
    };

    const pacBatches = evaluatedBatches
      .filter(b => b.pac === selectedPac.name || b.pac === selectedPac.id)
      .filter(b => matchesDateFilter(b.recebidoEm || b.periodoFinal))
      .sort((a, b) => {
        const da = getSafeDate(a.recebidoEm || a.periodoFinal)?.getTime() || 0;
        const db = getSafeDate(b.recebidoEm || b.periodoFinal)?.getTime() || 0;
        return db - da;
      });

    const activePending = pacBatches.filter(b => b.hasActiveHighNC || b.hasActiveDelay);
    const forgivenOccurrences = pacBatches.filter(b => b.isDelayForgiven || b.isNcForgiven);
    const forgivenDelaysCount = pacBatches.filter(b => b.isDelayForgiven).length;
    const forgivenNcsCount = pacBatches.filter(b => b.isNcForgiven).length;

    const pacNotifs = (generatedNotifications || [])
      .filter(n => n.pac_id === selectedPac.id || n.pac_name === selectedPac.name)
      .filter(n => matchesDateFilter(n.createdAt))
      .sort((a, b) => {
        const da = getSafeDate(a.createdAt)?.getTime() || 0;
        const db = getSafeDate(b.createdAt)?.getTime() || 0;
        return db - da;
      });

    return {
      allBatches: pacBatches,
      activePending,
      forgivenOccurrences,
      forgivenDelaysCount,
      forgivenNcsCount,
      notifications: pacNotifs
    };
  }, [selectedPac, evaluatedBatches, generatedNotifications, startDate, endDate]);

  if (!isOpen) return null;

  const baseTotalDays = notificationRules.prazoBaseDias + notificationRules.toleranciaCorreiosDias;
  const activeRulesSummary =
    `Prazo: ${notificationRules.prazoBaseDias}d + ${notificationRules.toleranciaCorreiosDias}d Correios (${baseTotalDays}d) · ` +
    `NC > ${notificationRules.ncPercentualMinimo}% · ` +
    `Atrasos ≥ ${notificationRules.atrasoMinimoLotes} entrega(s) · ` +
    `Perdão Atraso: ${notificationRules.perdaoAtrasoAtivo ? `${notificationRules.perdaoAtrasoDias}d` : 'Desativado'} · ` +
    `Perdão NC: ${notificationRules.perdaoNcAtivo ? `${notificationRules.perdaoNcDias}d` : 'Desativado'}`;

  const periodLabel =
    startDate || endDate
      ? `${startDate ? formatDateShort(parseInputDate(startDate)) : 'Início'} até ${endDate ? formatDateShort(parseInputDate(endDate)) : 'Atual'}`
      : 'Todo o histórico registrado';

  const getBatchPlatesSummary = (batch: any): string => {
    const ncs = batch.nonConformities || [];
    if (ncs.length === 0) return '-';
    return ncs
      .map((nc: any) => {
        const plates = (nc.placas || []).map((p: string) => p.trim().toUpperCase()).filter(Boolean);
        return plates.length > 0
          ? `${nc.nao_conformidade_name || 'Outro'} (${plates.join(', ')})`
          : `${nc.nao_conformidade_name || 'Outro'}`;
      })
      .join('; ');
  };

  const handleExportExcel = () => {
    if (!selectedPac) return;

    const wb = utils.book_new();
    const generatedAt = format(new Date(), 'dd/MM/yyyy HH:mm', { locale: ptBR });

    // Sheet 1: Resumo
    const resumoRows = [
      { Campo: 'PAC', Valor: selectedPac.name || '-' },
      { Campo: 'Razão Social', Valor: selectedPac.razaoSocial || selectedPac.name || '-' },
      { Campo: 'CNPJ', Valor: selectedPac.cnpj || 'Não informado' },
      { Campo: 'Data de Emissão do Relatório', Valor: generatedAt },
      { Campo: 'Período Consultado', Valor: periodLabel },
      { Campo: 'Regras Vigentes', Valor: activeRulesSummary },
      { Campo: 'Total de Lotes no Período', Valor: reportData.allBatches.length },
      { Campo: 'Pendências Ativas', Valor: reportData.activePending.length },
      { Campo: 'Atrasos Perdoados por Prazo', Valor: reportData.forgivenDelaysCount },
      { Campo: 'NCs Perdoadas por Prazo', Valor: reportData.forgivenNcsCount },
      { Campo: 'Notificações Emitidas', Valor: reportData.notifications.length }
    ];
    const wsResumo = utils.json_to_sheet(resumoRows);
    wsResumo['!cols'] = [{ wch: 30 }, { wch: 70 }];
    utils.book_append_sheet(wb, wsResumo, 'Resumo');

    // Sheet 2: Pendências Ativas
    const activeRows =
      reportData.activePending.length > 0
        ? reportData.activePending.map(b => {
            const motivos: string[] = [];
            if (b.hasActiveHighNC) motivos.push(`NC ${b.ncPercentage.toFixed(2)}% (> ${notificationRules.ncPercentualMinimo}%)`);
            if (b.hasActiveDelay) {
              const lim = b.pacDeliveryInfo?.effectiveMaxDays ?? baseTotalDays;
              motivos.push(`Atraso (${b.pacDeliveryInfo?.elapsedDays ?? '-'}d > ${lim}d)`);
            }
            return {
              'Período Inicial': formatDateShort(b.periodoInicial),
              'Período Final': formatDateShort(b.periodoFinal),
              'Recebido Em': formatDateShort(b.recebidoEm),
              'Dias desde Recebimento': b.daysSinceReceipt ?? '-',
              'Nº Ensaios': b.numEnsaios || 0,
              'Placas NC': b.totalNCs || 0,
              '% NC': `${b.ncPercentage.toFixed(2)}%`,
              'Prazo Envio (dias)': b.pacDeliveryInfo?.elapsedDays ?? '-',
              'Motivo Ativo': motivos.join(' + '),
              'Detalhamento NCs': getBatchPlatesSummary(b)
            };
          })
        : [{ Informação: 'Nenhuma pendência ativa no período selecionado.' }];
    const wsActive = utils.json_to_sheet(activeRows);
    wsActive['!cols'] = [
      { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 22 }, { wch: 12 },
      { wch: 12 }, { wch: 10 }, { wch: 18 }, { wch: 34 }, { wch: 48 }
    ];
    utils.book_append_sheet(wb, wsActive, 'Pendencias Ativas');

    // Sheet 3: Ocorrências Perdoadas
    const forgivenRows =
      reportData.forgivenOccurrences.length > 0
        ? reportData.forgivenOccurrences.map(b => {
            const tipos: string[] = [];
            const regras: string[] = [];
            if (b.isDelayForgiven) {
              const lim = b.pacDeliveryInfo?.effectiveMaxDays ?? baseTotalDays;
              tipos.push(`Atraso na entrega (${b.pacDeliveryInfo?.elapsedDays ?? '-'}d > ${lim}d)`);
              regras.push(`Perdão de atraso > ${notificationRules.perdaoAtrasoDias}d`);
            }
            if (b.isNcForgiven) {
              tipos.push(`Não-conformidade ${b.ncPercentage.toFixed(2)}% (${b.totalNCs}/${b.numEnsaios || 0})`);
              regras.push(`Perdão de NC > ${notificationRules.perdaoNcDias}d`);
            }
            return {
              'Período Inicial': formatDateShort(b.periodoInicial),
              'Período Final': formatDateShort(b.periodoFinal),
              'Recebido Em': formatDateShort(b.recebidoEm),
              'Dias desde Recebimento': b.daysSinceReceipt ?? '-',
              'Ocorrência Perdoada': tipos.join(' + '),
              'Regra de Perdão Aplicada': regras.join(' | '),
              'Nº Ensaios': b.numEnsaios || 0,
              'Detalhamento NCs': getBatchPlatesSummary(b)
            };
          })
        : [{ Informação: 'Nenhuma ocorrência perdoada por prazo no período selecionado.' }];
    const wsForgiven = utils.json_to_sheet(forgivenRows);
    wsForgiven['!cols'] = [
      { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 22 },
      { wch: 38 }, { wch: 30 }, { wch: 12 }, { wch: 48 }
    ];
    utils.book_append_sheet(wb, wsForgiven, 'Ocorrencias Perdoadas');

    // Sheet 4: Notificações Emitidas
    const notifRows =
      reportData.notifications.length > 0
        ? reportData.notifications.map(n => ({
            'Emitida Em': formatDateTime(n.createdAt),
            'Tipo de Notificação': n.notification_type_name || '-',
            'Situação': getStatusLabel(n.status),
            'Lotes Inclusos': n.batches?.length || 0,
            'Total de Ensaios': n.batches?.reduce((acc: number, b: any) => acc + (b.numEnsaios || 0), 0) || 0,
            'Observações': n.notes || '-',
            'Defesa Apresentada': n.defenseText || '-'
          }))
        : [{ Informação: 'Nenhuma notificação emitida no período selecionado.' }];
    const wsNotifs = utils.json_to_sheet(notifRows);
    wsNotifs['!cols'] = [
      { wch: 18 }, { wch: 28 }, { wch: 20 }, { wch: 14 },
      { wch: 16 }, { wch: 38 }, { wch: 44 }
    ];
    utils.book_append_sheet(wb, wsNotifs, 'Notificacoes Emitidas');

    const safePacName = (selectedPac.name || 'PAC')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 40);
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    writeFile(wb, `Relatorio_PAC_${safePacName}_${todayStr}.xlsx`);
  };

  const handlePrintPdf = () => {
    if (!selectedPac) return;

    const generatedAt = format(new Date(), 'dd/MM/yyyy HH:mm', { locale: ptBR });

    const activeRowsHtml =
      reportData.activePending.length > 0
        ? reportData.activePending
            .map(b => {
              const lim = b.pacDeliveryInfo?.effectiveMaxDays ?? baseTotalDays;
              const motivos: string[] = [];
              if (b.hasActiveHighNC) motivos.push(`NC ${b.ncPercentage.toFixed(2)}% (${b.totalNCs}/${b.numEnsaios || 0})`);
              if (b.hasActiveDelay) motivos.push(`Atraso (${b.pacDeliveryInfo?.elapsedDays ?? '-'}d > ${lim}d)`);
              return `
                <tr>
                  <td>${escapeHtml(formatDateShort(b.periodoInicial))} a ${escapeHtml(formatDateShort(b.periodoFinal))}</td>
                  <td class="mono">${escapeHtml(formatDateShort(b.recebidoEm))}</td>
                  <td class="mono right">${escapeHtml(b.daysSinceReceipt ?? '-')}d</td>
                  <td>${escapeHtml(motivos.join(' + '))}</td>
                  <td>${escapeHtml(getBatchPlatesSummary(b))}</td>
                </tr>
              `;
            })
            .join('')
        : `<tr><td colspan="5" class="empty">Nenhuma pendência ativa encontrada para o período selecionado.</td></tr>`;

    const forgivenRowsHtml =
      reportData.forgivenOccurrences.length > 0
        ? reportData.forgivenOccurrences
            .map(b => {
              const lim = b.pacDeliveryInfo?.effectiveMaxDays ?? baseTotalDays;
              const tipos: string[] = [];
              const regras: string[] = [];
              if (b.isDelayForgiven) {
                tipos.push(`Atraso (${b.pacDeliveryInfo?.elapsedDays ?? '-'}d > ${lim}d)`);
                regras.push(`Atraso > ${notificationRules.perdaoAtrasoDias}d`);
              }
              if (b.isNcForgiven) {
                tipos.push(`NC ${b.ncPercentage.toFixed(2)}% (${b.totalNCs}/${b.numEnsaios || 0})`);
                regras.push(`NC > ${notificationRules.perdaoNcDias}d`);
              }
              return `
                <tr>
                  <td>${escapeHtml(formatDateShort(b.periodoInicial))} a ${escapeHtml(formatDateShort(b.periodoFinal))}</td>
                  <td class="mono">${escapeHtml(formatDateShort(b.recebidoEm))}</td>
                  <td class="mono right">${escapeHtml(b.daysSinceReceipt ?? '-')}d</td>
                  <td>${escapeHtml(tipos.join(' + '))}</td>
                  <td>${escapeHtml(regras.join(' · '))}</td>
                  <td>${escapeHtml(getBatchPlatesSummary(b))}</td>
                </tr>
              `;
            })
            .join('')
        : `<tr><td colspan="6" class="empty">Nenhuma ocorrência perdoada por prazo no período selecionado.</td></tr>`;

    const notifRowsHtml =
      reportData.notifications.length > 0
        ? reportData.notifications
            .map(n => {
              const ensaios = n.batches?.reduce((acc: number, b: any) => acc + (b.numEnsaios || 0), 0) || 0;
              return `
                <tr>
                  <td class="mono">${escapeHtml(formatDateTime(n.createdAt))}</td>
                  <td><strong>${escapeHtml(n.notification_type_name || '-')}</strong></td>
                  <td>${escapeHtml(getStatusLabel(n.status))}</td>
                  <td class="mono right">${escapeHtml(n.batches?.length || 0)} lote(s) / ${escapeHtml(ensaios)} ens.</td>
                  <td>${escapeHtml(n.defenseText ? `Defesa: ${n.defenseText}` : (n.notes || '-'))}</td>
                </tr>
              `;
            })
            .join('')
        : `<tr><td colspan="5" class="empty">Nenhuma notificação emitida para este PAC no período selecionado.</td></tr>`;

    const html = `
      <!DOCTYPE html>
      <html lang="pt-BR">
        <head>
          <meta charset="UTF-8" />
          <title>Relatório do PAC - ${escapeHtml(selectedPac.name)}</title>
          <style>
            @page { size: A4 portrait; margin: 1.5cm 1.4cm; }
            * { box-sizing: border-box; }
            body {
              font-family: Arial, Helvetica, sans-serif;
              color: #0f172a;
              margin: 0;
              padding: 0;
              font-size: 11px;
              line-height: 1.45;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .header {
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
              border-bottom: 2px solid #0F4C5C;
              padding-bottom: 12px;
              margin-bottom: 14px;
            }
            .brand { display: flex; align-items: center; gap: 10px; }
            .brand img { max-height: 44px; width: auto; object-fit: contain; }
            .brand-fallback { font-weight: 800; font-size: 16px; color: #0F4C5C; border: 2px solid #0F4C5C; padding: 4px 8px; border-radius: 6px; }
            .title-block { text-align: right; }
            .title-block h1 { margin: 0; font-size: 15px; color: #0F4C5C; }
            .title-block p { margin: 2px 0 0; font-size: 10px; color: #475569; }
            .meta-box {
              background: #f8fafc;
              border: 1px solid #e2e8f0;
              border-radius: 6px;
              padding: 10px 12px;
              margin-bottom: 14px;
            }
            .meta-grid { display: flex; flex-wrap: wrap; gap: 16px; margin-bottom: 6px; }
            .meta-item strong { color: #0f172a; }
            .rules-line { font-size: 10px; color: #475569; border-top: 1px solid #e2e8f0; padding-top: 6px; margin-top: 6px; }
            .kpi-grid {
              display: table;
              width: 100%;
              table-layout: fixed;
              border-collapse: collapse;
              margin-bottom: 16px;
            }
            .kpi-cell {
              display: table-cell;
              border: 1px solid #cbd5e1;
              padding: 8px 10px;
              background: #ffffff;
            }
            .kpi-label { font-size: 9px; color: #475569; text-transform: uppercase; font-weight: 700; display: block; }
            .kpi-val { font-size: 16px; font-weight: 800; color: #0f172a; font-family: monospace; }
            h2 {
              font-size: 12px;
              color: #0F4C5C;
              margin: 16px 0 6px;
              padding-bottom: 4px;
              border-bottom: 1px solid #cbd5e1;
            }
            table { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 10px; }
            th {
              background: #f1f5f9;
              color: #334155;
              text-align: left;
              padding: 6px 8px;
              border: 1px solid #cbd5e1;
              font-weight: 700;
            }
            td {
              padding: 6px 8px;
              border: 1px solid #e2e8f0;
              vertical-align: top;
              word-break: break-word;
            }
            tr { page-break-inside: avoid; break-inside: avoid; }
            .mono { font-family: monospace; white-space: nowrap; }
            .right { text-align: right; }
            .empty { text-align: center; color: #64748b; font-style: italic; padding: 12px; }
            .footer {
              margin-top: 20px;
              padding-top: 8px;
              border-top: 1px solid #cbd5e1;
              font-size: 9px;
              color: #64748b;
              display: flex;
              justify-content: space-between;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="brand">
              ${logoUrl ? `<img src="${logoUrl}" alt="Logo" />` : `<span class="brand-fallback">IPEM-PR</span>`}
              <div style="font-size: 10px; color: #475569;">
                <strong>Sistema de Controle de Lotes</strong><br/>
                Relatório de Histórico e Ocorrências do PAC
              </div>
            </div>
            <div class="title-block">
              <h1>${escapeHtml(selectedPac.name)}</h1>
              <p>Emitido em ${escapeHtml(generatedAt)}</p>
              <p>Período: ${escapeHtml(periodLabel)}</p>
            </div>
          </div>

          <div class="meta-box">
            <div class="meta-grid">
              <div class="meta-item"><strong>Razão Social:</strong> ${escapeHtml(selectedPac.razaoSocial || selectedPac.name)}</div>
              <div class="meta-item"><strong>CNPJ:</strong> ${escapeHtml(selectedPac.cnpj || 'Não informado')}</div>
            </div>
            <div class="rules-line"><strong>Regras vigentes na emissão:</strong> ${escapeHtml(activeRulesSummary)}</div>
          </div>

          <div class="kpi-grid">
            <div class="kpi-cell"><span class="kpi-label">Lotes no Período</span><span class="kpi-val">${reportData.allBatches.length}</span></div>
            <div class="kpi-cell"><span class="kpi-label">Pendências Ativas</span><span class="kpi-val">${reportData.activePending.length}</span></div>
            <div class="kpi-cell"><span class="kpi-label">Atrasos Perdoados</span><span class="kpi-val">${reportData.forgivenDelaysCount}</span></div>
            <div class="kpi-cell"><span class="kpi-label">NCs Perdoadas</span><span class="kpi-val">${reportData.forgivenNcsCount}</span></div>
            <div class="kpi-cell"><span class="kpi-label">Notificações</span><span class="kpi-val">${reportData.notifications.length}</span></div>
          </div>

          <h2>1. Pendências Ativas (${reportData.activePending.length})</h2>
          <table>
            <thead>
              <tr>
                <th>Período do Lote</th>
                <th>Recebido Em</th>
                <th class="right">Idade</th>
                <th>Motivo Ativo</th>
                <th>Detalhamento de NCs</th>
              </tr>
            </thead>
            <tbody>${activeRowsHtml}</tbody>
          </table>

          <h2>2. Histórico de Ocorrências Perdoadas por Prazo (${reportData.forgivenOccurrences.length})</h2>
          <table>
            <thead>
              <tr>
                <th>Período do Lote</th>
                <th>Recebido Em</th>
                <th class="right">Dias Decorridos</th>
                <th>Ocorrência Perdoada</th>
                <th>Regra Aplicada</th>
                <th>Detalhamento de NCs</th>
              </tr>
            </thead>
            <tbody>${forgivenRowsHtml}</tbody>
          </table>

          <h2>3. Notificações Emitidas e Defesas (${reportData.notifications.length})</h2>
          <table>
            <thead>
              <tr>
                <th>Emitida Em</th>
                <th>Tipo</th>
                <th>Situação</th>
                <th class="right">Abrangência</th>
                <th>Observações / Defesa</th>
              </tr>
            </thead>
            <tbody>${notifRowsHtml}</tbody>
          </table>

          <div class="footer">
            <span>IPEM-PR · Relatório de Acompanhamento de PAC</span>
            <span>Gerado eletronicamente em ${escapeHtml(generatedAt)}</span>
          </div>
        </body>
      </html>
    `;

    // Use a clean hidden iframe for printing/PDF so it never relies on window.open or triggers popup blockers
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const docRef = iframe.contentWindow?.document;
    if (!docRef) {
      document.body.removeChild(iframe);
      return;
    }

    docRef.open();
    docRef.write(html);
    docRef.close();

    const triggerPrint = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) {
            iframe.parentNode.removeChild(iframe);
          }
        }, 1500);
      }
    };

    setTimeout(triggerPrint, 300);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="Relatório Completo do PAC"
    >
      <div className="bg-white w-full max-w-5xl max-h-[92dvh] flex flex-col rounded-xl border border-slate-200 shadow-2xl overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#ECF6F8] text-[#0F4C5C] flex items-center justify-center shrink-0">
              <FileText size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-base sm:text-lg text-slate-900 truncate">
                Histórico &amp; Relatório Completo do PAC
              </h3>
              <p className="text-xs text-slate-500 truncate">
                Consulte pendências ativas, ocorrências perdoadas por prazo e notificações emitidas de qualquer PAC.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label="Fechar relatório"
          >
            <X size={18} />
          </button>
        </div>

        {/* Filter & PAC Selector Strip */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-end shrink-0">
          <div className="md:col-span-3 space-y-1">
            <label htmlFor="pac-report-search" className="block text-xs font-medium text-slate-600">
              Filtrar PAC
            </label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                id="pac-report-search"
                type="text"
                placeholder="Buscar nome ou CNPJ..."
                value={pacSearch}
                onChange={(e) => setPacSearch(e.target.value)}
                className="w-full min-h-[40px] pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20"
              />
            </div>
          </div>

          <div className="md:col-span-4 space-y-1">
            <label htmlFor="pac-report-select" className="block text-xs font-medium text-slate-600">
              PAC Selecionado ({filteredPacs.length})
            </label>
            <select
              id="pac-report-select"
              value={selectedPacId}
              onChange={(e) => setSelectedPacId(e.target.value)}
              className="w-full min-h-[40px] px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20 cursor-pointer"
            >
              {filteredPacs.length === 0 ? (
                <option value="">Nenhum PAC encontrado</option>
              ) : (
                filteredPacs.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="md:col-span-2 space-y-1">
            <label htmlFor="pac-report-start" className="block text-xs font-medium text-slate-600">
              Data Inicial
            </label>
            <input
              id="pac-report-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full min-h-[40px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20"
            />
          </div>

          <div className="md:col-span-2 space-y-1">
            <label htmlFor="pac-report-end" className="block text-xs font-medium text-slate-600">
              Data Final
            </label>
            <input
              id="pac-report-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full min-h-[40px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20"
            />
          </div>

          <div className="md:col-span-1 flex justify-end">
            {(startDate || endDate) && (
              <button
                type="button"
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                title="Limpar filtro de datas"
              >
                Limpar
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Report Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 bg-white">
          {!selectedPac ? (
            <div className="py-16 text-center text-slate-500 text-sm">
              Selecione um PAC acima para visualizar o histórico e gerar o relatório.
            </div>
          ) : (
            <>
              {/* Institutional Summary Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200">
                <div className="flex items-start gap-3.5">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt="Logotipo institucional"
                      referrerPolicy="no-referrer"
                      className="h-11 w-auto object-contain shrink-0"
                    />
                  ) : (
                    <div className="px-2.5 py-1.5 rounded-lg border-2 border-[#0F4C5C] text-[#0F4C5C] font-display font-bold text-sm shrink-0">
                      IPEM-PR
                    </div>
                  )}
                  <div className="space-y-1">
                    <h4 className="font-display font-bold text-lg text-slate-900 leading-tight">
                      {selectedPac.name}
                    </h4>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                      <span>{selectedPac.razaoSocial || selectedPac.name}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        CNPJ: {selectedPac.cnpj || 'Não informado'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="text-left sm:text-right text-xs text-slate-500 space-y-0.5 shrink-0">
                  <div className="flex sm:justify-end items-center gap-1.5 text-slate-700 font-medium">
                    <Calendar size={13} className="text-[#0F4C5C]" />
                    <span>Período: {periodLabel}</span>
                  </div>
                  <p className="font-mono tabular-nums text-[11px]">
                    Emitido em {format(new Date(), 'dd/MM/yyyy HH:mm', { locale: ptBR })}
                  </p>
                </div>
              </div>

              {/* Active Rules Reference Line */}
              <p className="text-xs text-slate-600 leading-relaxed">
                <strong className="text-slate-800">Regras vigentes:</strong> {activeRulesSummary}
              </p>

              {/* 5-Column Tabular KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-slate-50/50">
                <div className="p-3.5">
                  <span className="block text-xs text-slate-500">Lotes no Período</span>
                  <span className="block text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {reportData.allBatches.length}
                  </span>
                </div>
                <div className="p-3.5">
                  <span className="block text-xs text-slate-500">Pendências Ativas</span>
                  <span className="block text-xl font-bold font-mono tabular-nums text-red-700 mt-1">
                    {reportData.activePending.length}
                  </span>
                </div>
                <div className="p-3.5">
                  <span className="block text-xs text-slate-500">Atrasos Perdoados</span>
                  <span className="block text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">
                    {reportData.forgivenDelaysCount}
                  </span>
                </div>
                <div className="p-3.5">
                  <span className="block text-xs text-slate-500">NCs Perdoadas</span>
                  <span className="block text-xl font-bold font-mono tabular-nums text-slate-800 mt-1">
                    {reportData.forgivenNcsCount}
                  </span>
                </div>
                <div className="p-3.5 col-span-2 sm:col-span-1">
                  <span className="block text-xs text-slate-500">Notificações Emitidas</span>
                  <span className="block text-xl font-bold font-mono tabular-nums text-[#0F4C5C] mt-1">
                    {reportData.notifications.length}
                  </span>
                </div>
              </div>

              {/* Section 1: Pendências Ativas */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h5 className="font-display font-semibold text-sm text-slate-900 flex items-center gap-2">
                    <AlertCircle size={15} className="text-red-600" />
                    1. Pendências Ativas ({reportData.activePending.length})
                  </h5>
                </div>

                {reportData.activePending.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 border-y border-slate-200 text-center">
                    Nenhuma pendência ativa dentro da janela configurada neste período.
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Período do Lote</th>
                          <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Recebido Em</th>
                          <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Dias</th>
                          <th className="py-2.5 px-3 font-semibold">Ocorrência Ativa</th>
                          <th className="py-2.5 px-3 font-semibold">Detalhamento</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {reportData.activePending.map((b: any) => {
                          const lim = b.pacDeliveryInfo?.effectiveMaxDays ?? baseTotalDays;
                          const motivos: string[] = [];
                          if (b.hasActiveHighNC) motivos.push(`NC ${b.ncPercentage.toFixed(2)}% (${b.totalNCs}/${b.numEnsaios || 0})`);
                          if (b.hasActiveDelay) motivos.push(`Atraso (${b.pacDeliveryInfo?.elapsedDays ?? '-'}d > ${lim}d)`);
                          return (
                            <tr key={b.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-slate-800">
                                {formatDateShort(b.periodoInicial)} – {formatDateShort(b.periodoFinal)}
                              </td>
                              <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-slate-700">
                                {formatDateShort(b.recebidoEm)}
                              </td>
                              <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap text-slate-600">
                                {b.daysSinceReceipt !== null ? `${b.daysSinceReceipt}d` : '-'}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-red-700">
                                {motivos.join(' · ')}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 max-w-xs">
                                {getBatchPlatesSummary(b)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Section 2: Histórico de Ocorrências Perdoadas por Prazo */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h5 className="font-display font-semibold text-sm text-slate-900 flex items-center gap-2">
                    <Clock size={15} className="text-amber-600" />
                    2. Histórico de Ocorrências Perdoadas por Prazo ({reportData.forgivenOccurrences.length})
                  </h5>
                </div>

                {reportData.forgivenOccurrences.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 border-y border-slate-200 text-center">
                    Nenhuma ocorrência perdoada por decurso de prazo neste período.
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Período do Lote</th>
                          <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Recebido Em</th>
                          <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Decorridos</th>
                          <th className="py-2.5 px-3 font-semibold">Ocorrência Perdoada</th>
                          <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Regra Aplicada</th>
                          <th className="py-2.5 px-3 font-semibold">Detalhamento</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {reportData.forgivenOccurrences.map((b: any) => {
                          const lim = b.pacDeliveryInfo?.effectiveMaxDays ?? baseTotalDays;
                          const tipos: string[] = [];
                          const regras: string[] = [];
                          if (b.isDelayForgiven) {
                            tipos.push(`Atraso (${b.pacDeliveryInfo?.elapsedDays ?? '-'}d > ${lim}d)`);
                            regras.push(`Atraso > ${notificationRules.perdaoAtrasoDias}d`);
                          }
                          if (b.isNcForgiven) {
                            tipos.push(`NC ${b.ncPercentage.toFixed(2)}% (${b.totalNCs}/${b.numEnsaios || 0})`);
                            regras.push(`NC > ${notificationRules.perdaoNcDias}d`);
                          }
                          return (
                            <tr key={b.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-slate-800">
                                {formatDateShort(b.periodoInicial)} – {formatDateShort(b.periodoFinal)}
                              </td>
                              <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-slate-700">
                                {formatDateShort(b.recebidoEm)}
                              </td>
                              <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap text-amber-800 font-medium">
                                {b.daysSinceReceipt !== null ? `${b.daysSinceReceipt}d` : '-'}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-slate-800">
                                {tipos.join(' · ')}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                                {regras.join(' / ')}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 max-w-xs">
                                {getBatchPlatesSummary(b)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Section 3: Notificações Emitidas & Defesas */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h5 className="font-display font-semibold text-sm text-slate-900 flex items-center gap-2">
                    <Bell size={15} className="text-[#0F4C5C]" />
                    3. Notificações Emitidas &amp; Defesas ({reportData.notifications.length})
                  </h5>
                </div>

                {reportData.notifications.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 border-y border-slate-200 text-center">
                    Nenhuma notificação emitida para este PAC no período selecionado.
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Emitida Em</th>
                          <th className="py-2.5 px-3 font-semibold">Tipo</th>
                          <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Situação</th>
                          <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Abrangência</th>
                          <th className="py-2.5 px-3 font-semibold">Observações / Defesa</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {reportData.notifications.map((n: any) => {
                          const ensaios = n.batches?.reduce((acc: number, b: any) => acc + (b.numEnsaios || 0), 0) || 0;
                          return (
                            <tr key={n.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-slate-700">
                                {formatDateTime(n.createdAt)}
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-slate-900">
                                {n.notification_type_name || '-'}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">
                                {getStatusLabel(n.status)}
                              </td>
                              <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap text-slate-600">
                                {n.batches?.length || 0} lote(s) · {ensaios} ens.
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 max-w-sm">
                                {n.defenseText ? (
                                  <span>
                                    <strong className="text-emerald-700">Defesa:</strong> {n.defenseText}
                                  </span>
                                ) : (
                                  n.notes || '-'
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <History size={14} className="text-slate-400 shrink-0" />
            <span>Ocorrências perdoadas nunca são excluídas do banco de dados.</span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Fechar
            </button>
            <button
              type="button"
              disabled={!selectedPac}
              onClick={handleExportExcel}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-emerald-700/30 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet size={15} />
              Exportar Excel (.xlsx)
            </button>
            <button
              type="button"
              disabled={!selectedPac}
              onClick={handlePrintPdf}
              className="min-h-[40px] px-5 py-2 rounded-lg bg-[#0F4C5C] hover:bg-[#0B3B48] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Printer size={15} />
              Imprimir / Salvar PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
