import { useEffect, useState } from 'react';
import {
  Layers,
  Mail,
  Lock,
  AlertCircle,
  ArrowRight,
  Fingerprint,
  Loader2,
} from 'lucide-react';
import { startAuthentication } from '@simplewebauthn/browser';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';

const OAUTH_ERROR_MESSAGES = {
  google_not_configured:
    'Login com Google não está configurado neste servidor. Defina GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no arquivo .env.',
  google_invalid_state: 'Sessão de autenticação Google inválida ou expirada.',
  google_token_error: 'Não foi possível validar o token retornado pelo Google.',
  google_profile_error: 'Não foi possível obter os dados da sua conta Google.',
  google_user_not_found:
    'Nenhum usuário cadastrado corresponde a este e-mail Google. Solicite ao administrador.',
  google_already_linked: 'Esta conta Google já está vinculada a outro usuário.',
  google_failed: 'Falha ao autenticar com o Google. Tente novamente.',
  invalid_link_token: 'Sessão expirada ao tentar vincular conta Google.',
};

function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.25 0-6.01-2.2-7-5.15H.99v3.14C3.05 21.3 7.24 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5 14.02c-.25-.74-.39-1.53-.39-2.34 0-.81.14-1.6.39-2.34V6.2H.99A11.97 11.97 0 0 0 0 11.68c0 1.94.46 3.77 1.29 5.4l3.71-3.06Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.24 0 3.05 2.7.99 6.84l4.01 3.14c.99-2.95 3.75-5.23 7-5.23Z"
      />
    </svg>
  );
}

export default function AuthPage() {
  const { login, setSession } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [infoNotice, setInfoNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [providers, setProviders] = useState({ googleEnabled: false, passkeysEnabled: true });

  const passkeySupported =
    typeof window !== 'undefined' && typeof window.PublicKeyCredential !== 'undefined';

  useEffect(() => {
    api
      .getAuthProviders()
      .then((res) => {
        if (res) setProviders(res);
      })
      .catch(() => {});

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const errCode = params.get('auth_error');
      if (errCode) {
        setError(OAUTH_ERROR_MESSAGES[errCode] || 'Erro ao autenticar.');
        try {
          params.delete('auth_error');
          const nextSearch = params.toString();
          window.history.replaceState(
            null,
            '',
            window.location.pathname + (nextSearch ? `?${nextSearch}` : '')
          );
        } catch {
          // ignore
        }
      }
    }
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfoNotice('');

    if (!email.trim()) {
      setError('Informe seu e-mail.');
      return;
    }
    if (!password) {
      setError('Informe sua senha.');
      return;
    }

    try {
      setSubmitting(true);
      await login(email.trim(), password);
    } catch (err) {
      setError(err.message || 'E-mail ou senha inválidos.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePasskeyLogin() {
    setError('');
    setInfoNotice('');
    if (!passkeySupported) {
      setError('Passkeys não são suportadas neste navegador/dispositivo.');
      return;
    }

    try {
      setPasskeyLoading(true);
      const { options, challengeId } = await api.getPasskeyLoginOptions(email.trim());
      const assertion = await startAuthentication({ optionsJSON: options });
      const res = await api.verifyPasskeyLogin({ challengeId, response: assertion });
      if (res?.token && res?.user) {
        setSession(res.token, res.user);
      }
    } catch (err) {
      if (err?.name === 'NotAllowedError') {
        setInfoNotice('Autenticação com Passkey cancelada.');
      } else {
        setError(err?.message || 'Não foi possível entrar com Passkey.');
      }
    } finally {
      setPasskeyLoading(false);
    }
  }

  function handleGoogleLogin() {
    setError('');
    setInfoNotice('');
    if (!providers.googleEnabled) {
      setInfoNotice(
        'Login com Google ainda não configurado neste servidor. Defina GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no .env.'
      );
      return;
    }
    window.location.href = '/api/auth/google';
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10 text-slate-100">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-500/30">
            <Layers className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight">Rotina</h1>
          <p className="mt-1 text-sm text-slate-400">
            Chamados, rotina diária, calendário e financeiro em um só lugar.
          </p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
          <div className="border-b border-slate-800 px-6 py-4">
            <h2 className="text-base font-semibold text-slate-100">Entrar</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Informe suas credenciais para acessar o painel.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 p-6">
            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-800/70 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {infoNotice && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-700/50 bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{infoNotice}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-400"
              >
                E-mail
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@rotina.local"
                  autoComplete="email"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3.5 text-sm text-slate-100 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-400"
              >
                Senha
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3.5 text-sm text-slate-100 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/30 transition hover:bg-indigo-500 disabled:opacity-60"
            >
              <span>{submitting ? 'Entrando...' : 'Entrar'}</span>
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>

            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-800" />
              </div>
              <div className="relative flex justify-center text-[11px] uppercase tracking-wide">
                <span className="bg-slate-900 px-2 text-slate-500">ou continue com</span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={handlePasskeyLogin}
                disabled={passkeyLoading}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-indigo-500/60 hover:bg-slate-800 disabled:opacity-60"
              >
                {passkeyLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Fingerprint className="h-4 w-4 text-indigo-400" />
                )}
                Passkey
              </button>

              <button
                type="button"
                onClick={handleGoogleLogin}
                className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  providers.googleEnabled
                    ? 'border-slate-700 bg-slate-950/70 text-slate-200 hover:border-indigo-500/60 hover:bg-slate-800'
                    : 'border-slate-800 bg-slate-950/40 text-slate-400 hover:border-slate-700'
                }`}
                title={
                  providers.googleEnabled
                    ? 'Entrar com Google'
                    : 'Google OAuth não configurado no .env'
                }
              >
                <GoogleIcon />
                Google
              </button>
            </div>
          </form>
        </div>

        <p className="text-center text-xs text-slate-500">
          100% offline, local e isolado por usuário.
        </p>
      </div>
    </div>
  );
}
