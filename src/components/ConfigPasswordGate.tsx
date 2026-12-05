import React, { useState } from 'react';
import { Lock, Eye, EyeOff, AlertCircle } from 'lucide-react';

interface ConfigPasswordGateProps {
  correctPassword: string;
  onUnlock: () => void;
  onCancel: () => void;
}

export function ConfigPasswordGate({ correctPassword, onUnlock, onCancel }: ConfigPasswordGateProps) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Por favor, insira a senha de acesso.');
      return;
    }

    if (password === correctPassword) {
      setError(null);
      onUnlock();
    } else {
      setError('Senha incorreta. Por favor, tente novamente.');
    }
  };

  return (
    <div className="max-w-md mx-auto my-12" id="password-gate-container">
      <div className="bg-white rounded-xl p-8 border border-slate-200 shadow-sm flex flex-col items-center text-center" id="password-gate-card">
        <div className="w-12 h-12 bg-[#ECF6F8] border border-[#0F4C5C]/20 rounded-xl flex items-center justify-center text-[#0F4C5C] mb-5" id="lock-icon-wrapper">
          <Lock size={22} />
        </div>

        <h3 className="font-display font-bold text-xl text-slate-900 tracking-tight mb-2" id="gate-title">
          Área Restrita
        </h3>
        <p className="text-sm text-slate-600 leading-relaxed mb-6" id="gate-description">
          A aba de <strong className="text-slate-900">Configurações do Sistema</strong> requer senha de acesso para gerenciar cadastros, prazos e dados estruturais.
        </p>

        <form onSubmit={handleSubmit} className="w-full space-y-4" id="gate-form">
          <div className="space-y-1.5 text-left" id="password-field-wrapper">
            <label className="text-xs font-semibold text-slate-600" htmlFor="gate-password-input">
              Senha de Acesso
            </label>
            <div className="relative">
              <input
                id="gate-password-input"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Digite a senha..."
                className="w-full bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-colors pr-11"
                autoFocus
              />
              <button
                type="button"
                id="toggle-gate-password"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                title={showPassword ? "Ocultar senha" : "Mostrar senha"}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg p-3" id="gate-error-banner">
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex gap-2.5 pt-2" id="gate-actions">
            <button
              type="button"
              id="gate-cancel-btn"
              onClick={onCancel}
              className="flex-1 px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium text-sm rounded-lg transition-colors cursor-pointer"
            >
              Voltar
            </button>
            <button
              type="submit"
              id="gate-submit-btn"
              className="flex-1 px-4 py-2.5 bg-[#0F4C5C] hover:bg-[#0B3B48] text-white font-medium text-sm rounded-lg transition-colors cursor-pointer"
            >
              Acessar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
