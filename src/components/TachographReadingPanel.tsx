import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Camera,
  CameraOff,
  Download,
  Check,
  AlertCircle,
  RefreshCw,
  RotateCcw,
  Loader2,
  CheckCircle2,
  XCircle,
  Gauge
} from 'lucide-react';
import {
  DisplacementMode,
  DiskDisplacementType,
  AssayStatus,
  sanitizeFiveDigitInteger,
  sanitizeDecimalInput,
  formatPtBrTwoDecimals,
  formatCaptureFilename,
  evaluateTachographReading
} from '../utils/tachographMetrology';

function StatusBadge({ status }: { status: AssayStatus }) {
  const isApproved = status === 'APROVADO';
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold tracking-wide uppercase whitespace-nowrap shrink-0 border ${
        isApproved
          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
          : 'bg-red-100 text-red-800 border-red-300'
      }`}
    >
      {isApproved ? (
        <CheckCircle2 size={14} className="shrink-0" />
      ) : (
        <XCircle size={14} className="shrink-0" />
      )}
      <span>{status}</span>
    </span>
  );
}

export default function TachographReadingPanel() {
  // === Camera State ===
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const savedTimerRef = useRef<number | null>(null);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  // === Metrology Input State ===
  const [micrometerRaw, setMicrometerRaw] = useState('');
  const [frequencyRaw, setFrequencyRaw] = useState('');
  const [displacementMode, setDisplacementMode] = useState<DisplacementMode>('none');
  const [diskDisplacementType, setDiskDisplacementType] = useState<DiskDisplacementType>('base');
  const [baseRaw, setBaseRaw] = useState('');
  const [pulsosRefRaw, setPulsosRefRaw] = useState('');
  const [ampInicialRaw, setAmpInicialRaw] = useState('');
  const [ampFinalRaw, setAmpFinalRaw] = useState('');

  // Stop all active media tracks cleanly
  const stopCameraTracks = useCallback(() => {
    requestSeqRef.current += 1;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore track stop error
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (mountedRef.current) {
      setIsCameraActive(false);
      setIsCameraStarting(false);
    }
  }, []);

  // Enumerate connected video input devices (USB cameras / microscopes)
  const refreshVideoDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return;
    }
    try {
      const allDevices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = allDevices.filter((d) => d.kind === 'videoinput');
      if (!mountedRef.current) return;
      setDevices(videoInputs);
      setSelectedDeviceId((prev) => {
        if (prev && videoInputs.some((d) => d.deviceId === prev)) {
          return prev;
        }
        return videoInputs[0]?.deviceId || '';
      });
    } catch {
      // ignore enumeration errors prior to permission
    }
  }, []);

  // Listen to USB device connect/disconnect and clean up on unmount
  useEffect(() => {
    mountedRef.current = true;
    refreshVideoDevices();

    const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    const handleDeviceChange = () => {
      refreshVideoDevices();
    };

    if (mediaDevices?.addEventListener) {
      mediaDevices.addEventListener('devicechange', handleDeviceChange);
    }

    return () => {
      mountedRef.current = false;
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
      if (mediaDevices?.removeEventListener) {
        mediaDevices.removeEventListener('devicechange', handleDeviceChange);
      }
      stopCameraTracks();
    };
  }, [refreshVideoDevices, stopCameraTracks]);

  const mapCameraErrorToPortuguese = (err: unknown): string => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return 'Seu navegador não suporta acesso à câmera ou a página não está em ambiente seguro (HTTPS).';
    }
    const name = err instanceof Error ? err.name : '';
    switch (name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return 'Permissão da câmera negada. Autorize o acesso à câmera nas configurações do navegador e tente novamente.';
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return 'Nenhuma câmera ou microscópio USB foi encontrado. Conecte o dispositivo e tente novamente.';
      case 'NotReadableError':
      case 'TrackStartError':
        return 'A câmera selecionada está ocupada por outro aplicativo ou não pôde ser iniciada.';
      case 'OverconstrainedError':
      case 'ConstraintNotSatisfiedError':
        return 'O dispositivo selecionado não suporta a configuração solicitada. Selecione outra câmera ou tente novamente.';
      case 'SecurityError':
        return 'Acesso à câmera bloqueado por política de segurança do navegador.';
      default:
        return 'Não foi possível ativar a câmera de leitura. Verifique a conexão do dispositivo e tente novamente.';
    }
  };

  const startCamera = useCallback(
    async (deviceIdOverride?: string) => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError(mapCameraErrorToPortuguese(null));
        return;
      }

      // Stop any existing stream first and bump request sequence
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // ignore
          }
        });
        streamRef.current = null;
      }

      const seq = ++requestSeqRef.current;
      setCameraError(null);
      setIsCameraStarting(true);

      const targetDeviceId = deviceIdOverride !== undefined ? deviceIdOverride : selectedDeviceId;

      const requestStream = async (useExactDevice: boolean): Promise<MediaStream> => {
        const videoConstraints: MediaTrackConstraints | boolean =
          useExactDevice && targetDeviceId
            ? {
                deviceId: { exact: targetDeviceId },
                width: { ideal: 1920 },
                height: { ideal: 1080 }
              }
            : {
                width: { ideal: 1920 },
                height: { ideal: 1080 }
              };

        return navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false
        });
      };

      try {
        let stream: MediaStream;
        try {
          stream = await requestStream(Boolean(targetDeviceId));
        } catch (err: any) {
          // If the previously selected device was unplugged or overconstrained, retry with default camera
          if (
            targetDeviceId &&
            (err?.name === 'OverconstrainedError' || err?.name === 'NotFoundError')
          ) {
            stream = await requestStream(false);
          } else {
            throw err;
          }
        }

        // If unmounted or superseded by another start/stop request, immediately close tracks
        if (!mountedRef.current || requestSeqRef.current !== seq) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;

        const activeTrackDeviceId = stream.getVideoTracks()[0]?.getSettings?.().deviceId;
        if (activeTrackDeviceId) {
          setSelectedDeviceId(activeTrackDeviceId);
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try {
            await videoRef.current.play();
          } catch {
            // autoplay policy handled by muted + playsInline
          }
        }

        setIsCameraActive(true);
        setIsCameraStarting(false);

        // Re-enumerate now that permission is granted so full USB device labels appear
        await refreshVideoDevices();
      } catch (err) {
        if (!mountedRef.current || requestSeqRef.current !== seq) return;
        setIsCameraActive(false);
        setIsCameraStarting(false);
        setCameraError(mapCameraErrorToPortuguese(err));
      }
    },
    [selectedDeviceId, refreshVideoDevices]
  );

  const handleDeviceSelectChange = (nextDeviceId: string) => {
    setSelectedDeviceId(nextDeviceId);
    if (isCameraActive || isCameraStarting) {
      startCamera(nextDeviceId);
    }
  };

  const handleSaveJpg = () => {
    const video = videoRef.current;
    if (!isCameraActive || !video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const filename = formatCaptureFilename(new Date());

    const triggerDownload = (url: string, revokeAfter: boolean) => {
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (revokeAfter) {
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      }

      setJustSaved(true);
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
      savedTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) setJustSaved(false);
      }, 2000);
    };

    if (canvas.toBlob) {
      canvas.toBlob(
        (blob) => {
          if (!blob) return;
          const blobUrl = URL.createObjectURL(blob);
          triggerDownload(blobUrl, true);
        },
        'image/jpeg',
        0.92
      );
    } else {
      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      triggerDownload(dataUrl, false);
    }
  };

  // === Displacement Mutual Exclusivity ===
  const handleToggleDisplacement = (target: 'disco' | 'fita') => {
    setDisplacementMode((prev) => (prev === target ? 'none' : target));
  };

  const handleClearFields = () => {
    setMicrometerRaw('');
    setFrequencyRaw('');
    setDisplacementMode('none');
    setDiskDisplacementType('base');
    setBaseRaw('');
    setPulsosRefRaw('');
    setAmpInicialRaw('');
    setAmpFinalRaw('');
  };

  // === Real-Time Metrological Calculation ===
  const evaluation = useMemo(
    () =>
      evaluateTachographReading({
        micrometerRaw,
        frequencyRaw,
        displacementMode,
        diskDisplacementType,
        baseRaw,
        pulsosRefRaw,
        ampInicialRaw,
        ampFinalRaw
      }),
    [
      micrometerRaw,
      frequencyRaw,
      displacementMode,
      diskDisplacementType,
      baseRaw,
      pulsosRefRaw,
      ampInicialRaw,
      ampFinalRaw
    ]
  );

  const isDiskDisplacementRejected =
    displacementMode === 'disco' && Boolean(evaluation.diskDisplacement?.isRejected);

  const isDiskDisplacementWithinLimit =
    displacementMode === 'disco' &&
    Boolean(evaluation.diskDisplacement) &&
    !evaluation.diskDisplacement?.isRejected;

  const modeLabel =
    evaluation.mode === 'DISCO'
      ? 'Modo Disco'
      : evaluation.mode === 'FITA'
      ? 'Modo Fita'
      : 'Aguardando leitura';

  const disk125 = evaluation.diskResults?.find((item) => item.id === '125') || null;
  const disk140 = evaluation.diskResults?.find((item) => item.id === '140') || null;
  const disk180 = evaluation.diskResults?.find((item) => item.id === '180') || null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 xl:gap-6 items-start">
      {/* ================================================================= */}
      {/* ESQUERDA (50%): FRAME DA CÂMERA DE LEITURA (STICKY EM DESKTOP)    */}
      {/* ================================================================= */}
      <section className="lg:col-span-6 lg:sticky lg:top-20 bg-white rounded-xl border border-slate-200 overflow-hidden">
        {/* Barra superior da câmera */}
        <div className="p-3.5 sm:p-4 border-b border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Camera size={17} className="text-[#0F4C5C] shrink-0" />
              <h3 className="text-sm font-display font-bold tracking-tight text-slate-900 truncate">
                Câmera de Leitura
              </h3>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isCameraActive && (
                <button
                  type="button"
                  onClick={handleSaveJpg}
                  className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    justSaved
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {justSaved ? <Check size={14} className="text-emerald-600" /> : <Download size={14} />}
                  <span>{justSaved ? 'Salvo' : 'Salvar JPG'}</span>
                </button>
              )}

              <button
                type="button"
                disabled={isCameraStarting}
                onClick={() => (isCameraActive ? stopCameraTracks() : startCamera())}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                  isCameraActive
                    ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                    : 'bg-[#0F4C5C] text-white hover:bg-[#0b3b47]'
                }`}
              >
                {isCameraStarting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Conectando...</span>
                  </>
                ) : isCameraActive ? (
                  <>
                    <CameraOff size={14} />
                    <span>Desligar</span>
                  </>
                ) : (
                  <>
                    <Camera size={14} />
                    <span>Ligar</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Seletor de dispositivo USB / Microscópio */}
          <div>
            <label htmlFor="tachograph-camera-device" className="sr-only">
              Dispositivo de câmera
            </label>
            <select
              id="tachograph-camera-device"
              value={selectedDeviceId}
              onChange={(e) => handleDeviceSelectChange(e.target.value)}
              className="w-full h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/25 focus:border-[#0F4C5C] truncate cursor-pointer"
            >
              {devices.length === 0 ? (
                <option value="">Câmera padrão do sistema</option>
              ) : (
                devices.map((device, index) => (
                  <option key={device.deviceId || `cam-${index}`} value={device.deviceId}>
                    {device.label || `Câmera / Microscópio ${index + 1}`}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        {/* Visor escuro com object-contain e altura ampliada */}
        <div className="relative bg-slate-950 w-full aspect-[4/3] min-h-[300px] sm:min-h-[380px] lg:min-h-[480px] xl:min-h-[540px] 2xl:min-h-[600px] max-h-[calc(100vh-12rem)] flex items-center justify-center overflow-hidden">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={isCameraActive ? 'w-full h-full object-contain' : 'hidden'}
          />

          {!isCameraActive && (
            <div className="p-6 text-center max-w-sm space-y-4">
              {cameraError ? (
                <>
                  <div className="w-12 h-12 rounded-xl bg-red-500/15 border border-red-400/30 text-red-300 flex items-center justify-center mx-auto">
                    <AlertCircle size={24} />
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed">{cameraError}</p>
                  <button
                    type="button"
                    onClick={() => startCamera()}
                    disabled={isCameraStarting}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white text-slate-900 hover:bg-slate-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw size={14} className={isCameraStarting ? 'animate-spin' : ''} />
                    <span>Tentar novamente</span>
                  </button>
                </>
              ) : (
                <>
                  <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center mx-auto">
                    <Camera size={24} />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-white">Câmera desligada</p>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Ative para visualizar o disco diagrama ou fita em tempo real sem corte nas bordas.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => startCamera()}
                    disabled={isCameraStarting}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F4C5C] hover:bg-[#136074] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {isCameraStarting ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Ativando...</span>
                      </>
                    ) : (
                      <>
                        <Camera size={16} />
                        <span>Ativar Câmera</span>
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ================================================================= */}
      {/* DIREITA (50%): EMPILHADO EM NOTEBOOKS / 2 COLUNAS EM TELAS LARGAS */}
      {/* ================================================================= */}
      <div className="lg:col-span-6 grid grid-cols-1 2xl:grid-cols-12 gap-5 items-start">
        {/* COLUNA ESQUERDA DA ÁREA DE DADOS: PARÂMETROS E DESLOCAMENTOS */}
        <section className="2xl:col-span-6 bg-white rounded-xl border border-slate-200 flex flex-col">
          {/* A) Parâmetros do Equipamento */}
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h3 className="text-sm font-display font-bold tracking-tight text-slate-900">
                Parâmetros do Equipamento
              </h3>
              <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
                {modeLabel}
              </span>
            </div>

            <div className="space-y-4">
              {/* Valor encontrado no micrômetro */}
              <div className="space-y-1.5">
                <label
                  htmlFor="tachograph-micrometer"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Valor encontrado no micrômetro
                </label>
                <input
                  id="tachograph-micrometer"
                  type="text"
                  inputMode="numeric"
                  maxLength={5}
                  autoComplete="off"
                  value={micrometerRaw}
                  onChange={(e) => setMicrometerRaw(sanitizeFiveDigitInteger(e.target.value))}
                  className="w-full h-12 px-3.5 bg-white border border-slate-300 rounded-lg text-2xl font-mono font-bold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/25 focus:border-[#0F4C5C] transition-colors"
                />
              </div>

              {/* Frequência / Pulsos de Teste Fita — somente no modo FITA (> 6.000) */}
              {evaluation.mode === 'FITA' && (
                <div className="space-y-1.5 pt-1">
                  <label
                    htmlFor="tachograph-frequency"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Frequência / Pulsos de Teste Fita
                  </label>
                  <input
                    id="tachograph-frequency"
                    type="text"
                    inputMode="numeric"
                    maxLength={5}
                    autoComplete="off"
                    value={frequencyRaw}
                    onChange={(e) => setFrequencyRaw(sanitizeFiveDigitInteger(e.target.value))}
                    className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-lg text-lg font-mono font-bold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/25 focus:border-[#0F4C5C] transition-colors"
                  />
                </div>
              )}
            </div>
          </div>

          {/* B) Deslocamentos — sempre visível abaixo de Parâmetros do Equipamento */}
          <div className="px-5 py-4 border-t border-slate-200 space-y-4">
            <h3 className="text-sm font-display font-bold tracking-tight text-slate-900">
              Deslocamentos
            </h3>

            {/* Duas opções lado a lado mutuamente exclusivas */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                role="checkbox"
                aria-checked={displacementMode === 'disco'}
                onClick={() => handleToggleDisplacement('disco')}
                className={`min-h-[42px] px-3 py-2 rounded-lg border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  displacementMode === 'disco'
                    ? 'bg-[#0F4C5C] text-white border-[#0F4C5C]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                    displacementMode === 'disco'
                      ? 'bg-white border-white text-[#0F4C5C]'
                      : 'bg-white border-slate-300'
                  }`}
                >
                  {displacementMode === 'disco' && <Check size={12} strokeWidth={3} />}
                </span>
                <span>Des. Disco</span>
              </button>

              <button
                type="button"
                role="checkbox"
                aria-checked={displacementMode === 'fita'}
                onClick={() => handleToggleDisplacement('fita')}
                className={`min-h-[42px] px-3 py-2 rounded-lg border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  displacementMode === 'fita'
                    ? 'bg-[#0F4C5C] text-white border-[#0F4C5C]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                    displacementMode === 'fita'
                      ? 'bg-white border-white text-[#0F4C5C]'
                      : 'bg-white border-slate-300'
                  }`}
                >
                  {displacementMode === 'fita' && <Check size={12} strokeWidth={3} />}
                </span>
                <span>Des. Fita</span>
              </button>
            </div>

            {/* Campos para Des. Disco */}
            {displacementMode === 'disco' && (
              <div className="space-y-3.5 pt-1">
                {/* Seletor segmentado: Deslocamento de base / Deslocamento de topo */}
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setDiskDisplacementType('base')}
                    className={`min-h-[36px] px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      diskDisplacementType === 'base'
                        ? 'bg-white text-[#0F4C5C] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Deslocamento de base
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiskDisplacementType('topo')}
                    className={`min-h-[36px] px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      diskDisplacementType === 'topo'
                        ? 'bg-white text-[#0F4C5C] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Deslocamento de topo
                  </button>
                </div>

                {diskDisplacementType === 'base' ? (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label htmlFor="disp-base-start" className="block text-xs font-medium text-slate-700">
                        Base até início de ensaio
                      </label>
                      <input
                        id="disp-base-start"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={baseRaw}
                        onChange={(e) => setBaseRaw(sanitizeDecimalInput(e.target.value))}
                        className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg font-mono text-base font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/25 focus:border-[#0F4C5C]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="disp-base-ref" className="block text-xs font-medium text-slate-700">
                        Até a linha de 20 km
                      </label>
                      <input
                        id="disp-base-ref"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={pulsosRefRaw}
                        onChange={(e) => setPulsosRefRaw(sanitizeDecimalInput(e.target.value))}
                        className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg font-mono text-base font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/25 focus:border-[#0F4C5C]"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label htmlFor="disp-topo-base" className="block text-xs font-medium text-slate-700">
                        Base até o topo do ensaio
                      </label>
                      <input
                        id="disp-topo-base"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={baseRaw}
                        onChange={(e) => setBaseRaw(sanitizeDecimalInput(e.target.value))}
                        className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg font-mono text-base font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/25 focus:border-[#0F4C5C]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="disp-topo-ref" className="block text-xs font-medium text-slate-700">
                        Linha 40 km até a linha de 60 km
                      </label>
                      <input
                        id="disp-topo-ref"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={pulsosRefRaw}
                        onChange={(e) => setPulsosRefRaw(sanitizeDecimalInput(e.target.value))}
                        className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg font-mono text-base font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/25 focus:border-[#0F4C5C]"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label htmlFor="disp-amp-initial" className="block text-xs font-medium text-slate-700">
                          Base da amplitude no gráfico
                        </label>
                        <input
                          id="disp-amp-initial"
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={ampInicialRaw}
                          onChange={(e) => setAmpInicialRaw(sanitizeDecimalInput(e.target.value))}
                          className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg font-mono text-base font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/25 focus:border-[#0F4C5C]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="disp-amp-final" className="block text-xs font-medium text-slate-700">
                          Topo da amplitude no gráfico
                        </label>
                        <input
                          id="disp-amp-final"
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={ampFinalRaw}
                          onChange={(e) => setAmpFinalRaw(sanitizeDecimalInput(e.target.value))}
                          className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg font-mono text-base font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/25 focus:border-[#0F4C5C]"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Campo único para Des. Fita */}
            {displacementMode === 'fita' && (
              <div className="space-y-1 pt-1">
                <label htmlFor="disp-fita-base" className="block text-xs font-medium text-slate-700">
                  Base
                </label>
                <input
                  id="disp-fita-base"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={baseRaw}
                  onChange={(e) => setBaseRaw(sanitizeDecimalInput(e.target.value))}
                  className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg font-mono text-base font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/25 focus:border-[#0F4C5C]"
                />
              </div>
            )}
          </div>

          {/* C) Rodapé do Painel de Entrada: Botão de largura total Limpar Campos */}
          <div className="p-4 border-t border-slate-200 bg-slate-50/60 rounded-b-xl">
            <button
              type="button"
              onClick={handleClearFields}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-sm font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw size={15} />
              <span>Limpar Campos</span>
            </button>
          </div>
        </section>

        {/* COLUNA DIREITA DA ÁREA DE DADOS: SITUAÇÃO (RESULTADO DO ENSAIO) */}
        <section className="2xl:col-span-6 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-display font-bold tracking-tight text-slate-900">
              Situação (Resultado do Ensaio)
            </h3>
          </div>

          {/* PRIORIDADE 1: Des. Disco marcado e Erro > 4,00 km */}
          {isDiskDisplacementRejected && evaluation.diskDisplacement ? (
            <div className="rounded-xl bg-red-50/90 border border-red-300 p-5 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h4 className="text-base font-display font-bold tracking-tight text-red-950">
                    {evaluation.diskDisplacement.type === 'base'
                      ? 'Deslocamento de Base'
                      : 'Deslocamento de Topo'}
                  </h4>
                  <p className="text-xs text-red-800">Valor encontrado fora do limite metrológico</p>
                </div>
                <StatusBadge status="REPROVADO" />
              </div>

              <div className="pt-1 pb-2 border-b border-red-200">
                <p className="text-xs font-medium text-red-800 mb-1">Valor Encontrado</p>
                <p className="text-3xl sm:text-4xl font-mono font-bold tabular-nums text-red-950 tracking-tight">
                  {formatPtBrTwoDecimals(evaluation.diskDisplacement.errorKm)}{' '}
                  <span className="text-lg font-semibold text-red-800">km</span>
                </p>
              </div>

              <div className="space-y-2.5 text-sm text-red-950">
                <p className="text-xs font-bold uppercase tracking-wider text-red-900">
                  Orientação para lançamento no portal:
                </p>
                <ol className="list-decimal pl-5 space-y-1.5 text-xs sm:text-sm leading-relaxed">
                  <li>
                    Lançar no portal a Vel. lida:{' '}
                    <strong className="font-mono font-bold tabular-nums">00,00</strong>
                  </li>
                  <li>
                    Em Não Conformidades, assinalar o campo{' '}
                    <strong>Registro Irregular</strong>
                  </li>
                  <li>
                    Informar o valor encontrado:{' '}
                    <strong className="font-mono font-bold tabular-nums">
                      {formatPtBrTwoDecimals(evaluation.diskDisplacement.errorKm)} km
                    </strong>
                  </li>
                </ol>
              </div>
            </div>
          ) : (
            /* PRIORIDADE 2: Erro <= 4,00 km ou Des. Disco desmarcado */
            <div className="space-y-4">
              {/* Aviso verde discreto quando Des. Disco está marcado e dentro do limite */}
              {isDiskDisplacementWithinLimit && (
                <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium flex items-start gap-2">
                  <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    Deslocamento dentro do limite (≤ 4,00 km) — prossiga com a leitura no micrômetro
                  </span>
                </div>
              )}

              {/* Micrômetro vazio */}
              {evaluation.mode === 'AGUARDANDO' && (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-2.5">
                  <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
                    <Gauge size={20} />
                  </div>
                  <p className="text-sm font-semibold text-slate-700">
                    Aguardando Valor encontrado no micrômetro
                  </p>
                </div>
              )}

              {/* Modo DISCO (1 a 6.000): 125 km/h destaque azul no topo + 140 e 180 lado a lado */}
              {evaluation.mode === 'DISCO' && disk125 && disk140 && disk180 && (
                <div className="space-y-3.5">
                  {/* Cartão 125 km/h — largura total, destaque permanente em azul suave e borda azul */}
                  <div className="rounded-xl bg-blue-50/80 border border-blue-300 p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-display font-bold tracking-tight text-slate-900">
                        {disk125.label}
                      </h4>
                      <StatusBadge status={disk125.status} />
                    </div>
                    <p className="text-3xl sm:text-4xl font-mono font-bold tabular-nums text-slate-950 tracking-tight">
                      {formatPtBrTwoDecimals(disk125.calculatedSpeed)}{' '}
                      <span className="text-base font-semibold text-slate-600">km/h</span>
                    </p>
                  </div>

                  {/* Cartões 140 km/h e 180 km/h lado a lado */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {[disk140, disk180].map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl bg-white border border-slate-200 p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-display font-bold tracking-tight text-slate-900">
                            {item.label}
                          </h4>
                          <StatusBadge status={item.status} />
                        </div>
                        <p className="text-2xl sm:text-3xl font-mono font-bold tabular-nums text-slate-950 tracking-tight">
                          {formatPtBrTwoDecimals(item.calculatedSpeed)}{' '}
                          <span className="text-sm font-semibold text-slate-500">km/h</span>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Modo FITA (> 6.000): exibe apenas o cartão FITA */}
              {evaluation.mode === 'FITA' && (
                evaluation.tapeResult ? (
                  <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-display font-bold tracking-tight text-slate-900">
                        Fita
                      </h4>
                      <StatusBadge status={evaluation.tapeResult.status} />
                    </div>
                    <p className="text-3xl sm:text-4xl font-mono font-bold tabular-nums text-slate-950 tracking-tight">
                      {formatPtBrTwoDecimals(evaluation.tapeResult.calculatedSpeed)}{' '}
                      <span className="text-base font-semibold text-slate-600">km/h</span>
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-2.5">
                    <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
                      <Gauge size={20} />
                    </div>
                    <p className="text-sm font-semibold text-slate-700">
                      Aguardando Frequência / Pulsos de Teste Fita
                    </p>
                  </div>
                )
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
