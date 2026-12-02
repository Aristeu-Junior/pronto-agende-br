import ThemeToggle from './ThemeToggle';
import React, { useEffect, useRef, useState } from 'react';
import { Scissors, SignOut } from '@phosphor-icons/react';
import { friendlyError, supabase } from '../lib/supabase';
import { recoveryGuard } from '../lib/recoveryGuard';
import { createBusinessWithDefaults, slugify } from '../lib/cloud';
import { BusinessConfig } from '../types';
import { LegalLinks } from './LegalPages';
import TurnstileWidget, { TurnstileHandle } from './TurnstileWidget';
import { TURNSTILE_SITE_KEY } from '../config/turnstile';
import { formatPhoneBR, isValidPhoneBR } from '../utils/validators';
import { buildSalesWhatsAppUrl } from '../config/landing';

/** Aceita "@nome", "nome" ou o link do perfil; devolve só o usuário, minúsculo. */
const cleanInstagram = (v: string) =>
  v
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//, '')
    .replace(/[/?].*$/, '')
    .replace(/^@/, '');

const field =
  'w-full rounded-xl border border-stone-800 bg-stone-950 px-3.5 py-3 text-sm text-stone-100 focus:border-amber-500 focus:outline-none';

const Shell: React.FC<{
  title: string;
  subtitle?: string;
  showBackToSite?: boolean;
  children: React.ReactNode;
}> = ({ title, subtitle, showBackToSite = false, children }) => (
  <main className="flex min-h-[100dvh] items-center justify-center bg-stone-950 px-4 pb-10 pt-20 sm:py-10">
    <ThemeToggle floating />
    <div className="w-full max-w-md rounded-3xl border border-stone-800 bg-stone-900 p-7 shadow-xl">
      {showBackToSite && (
        <div className="mb-3">
          <a
            href="#/"
            className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800"
          >
            ← Voltar ao site
          </a>
        </div>
      )}
      <div className="mb-5 flex items-center gap-3 border-b border-stone-800 pb-5">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500 text-stone-950">
          <Scissors className="h-5 w-5" weight="bold" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-stone-100">{title}</h1>
          {subtitle && <p className="text-xs text-stone-400">{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  </main>
);

export const AuthScreen: React.FC<{ initialMode?: 'login' | 'signup' }> = ({
  initialMode = 'login',
}) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shopName, setShopName] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [instagram, setInstagram] = useState('');
  const [barbers, setBarbers] = useState('1');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [verifyEmail, setVerifyEmail] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState(() => {
    try {
      if (sessionStorage.getItem('pa-pw-changed')) {
        sessionStorage.removeItem('pa-pw-changed');
        return 'Senha alterada. Entre com a nova senha.';
      }
    } catch {
      /* ignora */
    }
    return '';
  });
  const [resetEmail, setResetEmail] = useState<string | null>(null);
  const [resetCode, setResetCode] = useState('');
  const [captcha, setCaptcha] = useState<string | null>(null);
  const captchaRef = useRef<TurnstileHandle>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const confirmCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyEmail) return;
    setError('');
    setBusy(true);
    const { error: err } = await supabase.auth.verifyOtp({ email: verifyEmail, token: otp.trim(), type: 'signup' });
    setBusy(false);
    if (err) return setError('Código incorreto ou expirado. Confira o e-mail ou peça um novo código.');
    // sessão criada: o App troca de tela sozinho
  };

  const resendCode = async () => {
    if (!verifyEmail || cooldown > 0) return;
    if (TURNSTILE_SITE_KEY && !captcha) return setError('Aguarde a verificação de segurança terminar e tente de novo.');
    setError('');
    setInfo('');
    setBusy(true);
    const { error: err } = await supabase.auth.resend({
      type: 'signup',
      email: verifyEmail,
      options: { captchaToken: captcha ?? undefined },
    });
    captchaRef.current?.reset();
    setBusy(false);
    if (err) return setError(friendlyError(err.message));
    setCooldown(60);
    setInfo('Enviamos um novo código. Confira também o spam.');
  };

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setMode(initialMode);
    setError('');
    setInfo('');
  }, [initialMode]);

  /** Passo 2 da recuperação: confere o código do e-mail. A sessão criada abre só a tela "Nova senha". */
  const confirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail) return;
    setError('');
    setInfo('');
    setBusy(true);
    recoveryGuard.begin();
    const { error: err } = await supabase.auth.verifyOtp({ email: resetEmail, token: resetCode.trim(), type: 'recovery' });
    if (err) {
      recoveryGuard.end();
      setBusy(false);
      return setError('Código incorreto ou expirado. Confira o e-mail ou peça um novo código.');
    }
    // sessão de recuperação criada: o app troca para a tela "Nova senha" sozinho
    setBusy(false);
  };

  const resendReset = async () => {
    if (!resetEmail || cooldown > 0) return;
    if (TURNSTILE_SITE_KEY && !captcha) return setError('Aguarde a verificação de segurança terminar e tente de novo.');
    setError('');
    setInfo('');
    setBusy(true);
    const { error: err } = await supabase.auth.resetPasswordForEmail(resetEmail, {
      redirectTo: `${window.location.origin}${window.location.pathname}`,
      captchaToken: captcha ?? undefined,
    });
    captchaRef.current?.reset();
    setBusy(false);
    if (err && /rate|captcha/i.test(err.message)) return setError(friendlyError(err.message));
    setCooldown(60);
    setInfo('Se esse e-mail tiver uma conta, enviamos um novo código. Confira também o spam.');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return setError('Digite um e-mail válido.');
    if (TURNSTILE_SITE_KEY && !captcha) return setError('Aguarde a verificação de segurança terminar e tente de novo.');
    const captchaToken = captcha ?? undefined;
    if (mode === 'forgot') {
      setBusy(true);
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}${window.location.pathname}`,
        captchaToken,
      });
      captchaRef.current?.reset();
      setBusy(false);
      // só erros de limite/captcha aparecem; o resto responde igual exista ou não a conta (não revela quem é cliente)
      if (resetErr && /rate|captcha/i.test(resetErr.message)) return setError(friendlyError(resetErr.message));
      setResetCode('');
      setCooldown(60);
      setResetEmail(cleanEmail);
      return;
    }
    if (password.length < 8) return setError('A senha precisa ter pelo menos 8 caracteres.');
    if (mode === 'signup') {
      if (fullName.trim().split(/\s+/).filter(Boolean).length < 2) return setError('Digite seu nome completo (nome e sobrenome).');
      if (shopName.trim().length < 2) return setError('Digite o nome da barbearia.');
      if (!isValidPhoneBR(phone)) return setError('Digite um WhatsApp válido, com DDD.');
      if (city.trim().length < 2) return setError('Digite a cidade da barbearia.');
      if (neighborhood.trim().length < 2) return setError('Digite o bairro da barbearia.');
      if (cleanInstagram(instagram) && !/^[a-z0-9._]{2,30}$/.test(cleanInstagram(instagram)))
        return setError('O @ do Instagram só pode ter letras, números, ponto e sublinhado. Se a barbearia não tem Instagram, deixe em branco.');
      if (!acceptTerms) return setError('Aceite os Termos de Uso e a Política de Privacidade para continuar.');
    }
    setBusy(true);
    try {
      if (mode === 'login') {
        const { error: err } = await supabase.auth.signInWithPassword({ email: cleanEmail, password, options: { captchaToken } });
        if (err) throw err;
      } else {
        const { data, error: err } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              display_name: shopName.trim().slice(0, 80),
              full_name: fullName.trim().slice(0, 100),
              phone: phone.replace(/\D/g, '').slice(0, 11),
              city: city.trim().slice(0, 80),
              neighborhood: neighborhood.trim().slice(0, 80),
              instagram: cleanInstagram(instagram),
              barbers,
              terms_accepted_at: new Date().toISOString(),
            },
            captchaToken,
          },
        });
        if (err) throw err;
        if (!data.session) {
          setOtp('');
          setCooldown(60);
          setVerifyEmail(cleanEmail);
        }
      }
    } catch (err) {
      setError(friendlyError((err as Error)?.message));
    } finally {
      captchaRef.current?.reset();
      setBusy(false);
    }
  };

  if (verifyEmail) {
    return (
      <Shell title="Confirme seu e-mail" subtitle={verifyEmail}>
        <form onSubmit={confirmCode} className="space-y-3.5">
          <p className="text-sm text-stone-300">
            Enviamos um código de 6 dígitos para o seu e-mail. Digite abaixo para ativar sua conta e começar o teste
            grátis.
          </p>
          <input
            className={`${field} text-center font-mono text-lg tracking-widest`}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            autoFocus
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
            placeholder="000000"
          />
          <TurnstileWidget
            key="verify"
            ref={captchaRef}
            onToken={setCaptcha}
            onUnavailable={() => setError('Não foi possível carregar a verificação de segurança. Recarregue a página.')}
          />
          {error && (
            <p role="alert" className="text-xs font-medium text-rose-700">
              {error}
            </p>
          )}
          {info && <p className="text-xs font-medium text-emerald-700">{info}</p>}
          <button
            type="submit"
            disabled={otp.length !== 6 || busy}
            className="w-full rounded-xl bg-amber-500 py-3 text-sm font-bold text-stone-950 hover:bg-amber-600 disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Verificando…' : 'Confirmar e entrar'}
          </button>
          <button
            type="button"
            onClick={resendCode}
            disabled={busy || cooldown > 0}
            className="w-full text-center text-xs font-semibold text-amber-700 hover:text-amber-800 disabled:text-stone-400 cursor-pointer"
          >
            {cooldown > 0 ? `Reenviar código em ${cooldown}s` : 'Reenviar código'}
          </button>
          <button
            type="button"
            onClick={() => {
              setVerifyEmail(null);
              setMode('login');
              setError('');
              setInfo('');
            }}
            className="w-full text-center text-xs font-semibold text-stone-400 cursor-pointer"
          >
            Errei o e-mail ou já tenho conta
          </button>
        </form>
      </Shell>
    );
  }

  if (resetEmail) {
    return (
      <Shell title="Recuperar senha" subtitle={resetEmail}>
        <form onSubmit={confirmReset} className="space-y-3.5">
          <p className="text-sm text-stone-300">
            Se esse e-mail tiver uma conta, enviamos um código de 6 dígitos. Digite abaixo para criar uma nova senha.
          </p>
          <input
            className={`${field} text-center font-mono text-lg tracking-widest`}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            autoFocus
            value={resetCode}
            onChange={(e) => setResetCode(e.target.value.replace(/\D/g, ''))}
            placeholder="000000"
          />
          <TurnstileWidget
            key="reset"
            ref={captchaRef}
            onToken={setCaptcha}
            onUnavailable={() => setError('Não foi possível carregar a verificação de segurança. Recarregue a página.')}
          />
          {error && (
            <p role="alert" className="text-xs font-medium text-rose-700">
              {error}
            </p>
          )}
          {info && <p className="text-xs font-medium text-emerald-700">{info}</p>}
          <button
            type="submit"
            disabled={resetCode.length !== 6 || busy}
            className="w-full rounded-xl bg-amber-500 py-3 text-sm font-bold text-stone-950 hover:bg-amber-600 disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Verificando…' : 'Continuar'}
          </button>
          <button
            type="button"
            onClick={resendReset}
            disabled={busy || cooldown > 0}
            className="w-full text-center text-xs font-semibold text-amber-700 hover:text-amber-800 disabled:text-stone-400 cursor-pointer"
          >
            {cooldown > 0 ? `Reenviar código em ${cooldown}s` : 'Reenviar código'}
          </button>
          <button
            type="button"
            onClick={() => {
              setResetEmail(null);
              setResetCode('');
              setMode('login');
              setError('');
              setInfo('');
            }}
            className="w-full text-center text-xs font-semibold text-stone-400 cursor-pointer"
          >
            Errei o e-mail ou voltar ao login
          </button>
        </form>
      </Shell>
    );
  }

  return (
    <Shell
      title="ProntoAgende"
      showBackToSite
      subtitle={
        mode === 'login' ? 'Entre na sua barbearia' : mode === 'signup' ? 'Crie a conta da sua barbearia' : 'Recuperar senha'
      }
    >
      <form onSubmit={submit} className="space-y-3.5" noValidate>
        {mode === 'signup' && (
          <>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-stone-300">Nome completo</span>
              <input
                className={field}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
                placeholder="Seu nome e sobrenome"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-stone-300">Nome da barbearia</span>
              <input
                className={field}
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                autoComplete="organization"
                placeholder="Ex.: Barbearia Dom Pedro"
              />
            </label>
          </>
        )}
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-stone-300">E-mail</span>
          <input
            className={field}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            placeholder="voce@email.com"
          />
        </label>
        {mode === 'signup' && (
          <>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-stone-300">WhatsApp (com DDD)</span>
              <input
                className={field}
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(formatPhoneBR(e.target.value))}
                autoComplete="tel-national"
                placeholder="(11) 99999-9999"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-stone-300">Bairro</span>
                <input
                  className={field}
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  autoComplete="address-level3"
                  placeholder="Bairro da barbearia"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-stone-300">Instagram (opcional)</span>
                <input
                  className={field}
                  value={instagram}
                  onChange={(e) => setInstagram(e.target.value)}
                  autoCapitalize="none"
                  autoCorrect="off"
                  placeholder="@suabarbearia"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-stone-300">Cidade</span>
                <input
                  className={field}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  autoComplete="address-level2"
                  placeholder="Sua cidade"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-stone-300">Barbeiros</span>
                <select className={field} value={barbers} onChange={(e) => setBarbers(e.target.value)}>
                  <option value="1">Só eu</option>
                  <option value="2-4">2 a 4</option>
                  <option value="5+">5 ou mais</option>
                </select>
              </label>
            </div>
          </>
        )}
        {mode !== 'forgot' && (
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-stone-300">Senha</span>
          <input
            className={field}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            placeholder="Mínimo 8 caracteres"
          />
        </label>
        )}
        {mode === 'signup' && (
          <label className="flex items-start gap-2 text-[11px] text-stone-300">
            <input
              type="checkbox"
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500"
            />
            <span>
              Li e aceito os{' '}
              <a href="#/termos" target="_blank" rel="noopener noreferrer" className="font-semibold text-amber-700 underline">
                Termos de Uso
              </a>{' '}
              e a{' '}
              <a href="#/privacidade" target="_blank" rel="noopener noreferrer" className="font-semibold text-amber-700 underline">
                Política de Privacidade
              </a>
              .
            </span>
          </label>
        )}
        <TurnstileWidget
          key={mode}
          ref={captchaRef}
          onToken={setCaptcha}
          onUnavailable={() => setError('Não foi possível carregar a verificação de segurança. Recarregue a página.')}
        />
        {error && (
          <p role="alert" className="text-xs font-medium text-rose-700">
            {error}
          </p>
        )}
        {info && <p className="text-xs font-medium text-emerald-700">{info}</p>}
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-xl bg-amber-500 py-3 text-sm font-bold text-stone-950 hover:bg-amber-600 disabled:opacity-50 cursor-pointer"
        >
          {busy ? 'Aguarde…' : mode === 'login' ? 'Entrar' : mode === 'signup' ? 'Criar conta e receber código' : 'Enviar código'}
        </button>
      </form>
      <button
        type="button"
        onClick={() => {
          setMode(mode === 'login' ? 'signup' : 'login');
          setError('');
          setInfo('');
        }}
        className="mt-4 w-full text-center text-xs font-semibold text-amber-700 hover:text-amber-800 cursor-pointer"
      >
        {mode === 'login' ? 'Ainda não tenho conta' : 'Já tenho conta. Entrar'}
      </button>
      {mode === 'login' && (
        <button
          type="button"
          onClick={() => {
            setMode('forgot');
            setError('');
            setInfo('');
          }}
          className="mt-2 w-full text-center text-xs font-semibold text-stone-400 hover:text-amber-800 cursor-pointer"
        >
          Esqueci minha senha
        </button>
      )}
      {mode === 'signup' && (
        <p className="mt-3 text-center text-[11px] text-stone-400">
          Vamos enviar um código de 6 dígitos para o seu e-mail para confirmar a conta.
        </p>
      )}
      <LegalLinks className="mt-4" />
    </Shell>
  );
};

export const WaitingScreen: React.FC<{
  email: string;
  suspended: boolean;
  expired?: boolean;
  trialRequested?: boolean;
  trialUsed?: boolean;
  onRefresh: () => void;
  onSignOut: () => void;
}> = ({ email, suspended, expired = false, trialRequested = false, trialUsed = false, onRefresh, onSignOut }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canRequest = !suspended && !expired && !trialRequested && !trialUsed;

  const requestTrial = async () => {
    setBusy(true);
    setError('');
    const { error: err } = await supabase.rpc('request_trial');
    if (err) setError(friendlyError(err.message));
    else onRefresh();
    setBusy(false);
  };

  const title = suspended
    ? 'Acesso suspenso'
    : expired
      ? 'Seu teste terminou'
      : trialRequested
        ? 'Teste solicitado'
        : 'Aguardando liberação';
  const text = suspended
    ? 'O acesso desta conta está suspenso. Fale com o administrador para reativar.'
    : expired
      ? 'Os 7 dias de teste acabaram e seus dados continuam guardados. Para continuar usando, assine um plano pelo WhatsApp.'
      : trialRequested
        ? 'Recebemos o seu pedido de teste grátis de 7 dias. Vamos analisar e liberar em breve. Você pode falar com a gente no WhatsApp para agilizar.'
        : trialUsed
          ? 'O teste grátis desta conta já foi usado. Para voltar a usar, assine um plano pelo WhatsApp.'
          : 'Sua conta foi criada. Peça o teste grátis de 7 dias e nós liberamos o acesso depois de uma conferência rápida.';

  return (
    <Shell title={title} subtitle={email}>
      <p className="text-sm text-stone-300">{text}</p>
      {error && (
        <p role="alert" className="mt-3 text-xs font-medium text-rose-700">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-col gap-2">
        {canRequest && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void requestTrial()}
            className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-stone-950 disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Enviando…' : 'Solicitar teste grátis de 7 dias'}
          </button>
        )}
        {!suspended && (
          <a
            href={buildSalesWhatsAppUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full rounded-xl border border-stone-800 py-2.5 text-center text-sm font-semibold text-stone-300 hover:border-amber-500"
          >
            {expired || trialUsed ? 'Assinar pelo WhatsApp' : 'Falar no WhatsApp'}
          </a>
        )}
        <div className="flex gap-2">
          {!suspended && !expired && (
            <button
              type="button"
              onClick={onRefresh}
              className="flex-1 rounded-xl border border-stone-800 py-2.5 text-sm font-semibold text-stone-300 cursor-pointer"
            >
              Já fui liberado, verificar
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-stone-800 px-4 py-2.5 text-sm font-semibold text-stone-300 cursor-pointer"
          >
            <SignOut className="h-4 w-4" /> Sair
          </button>
        </div>
      </div>
    </Shell>
  );
};

export const OnboardingScreen: React.FC<{
  defaultName: string;
  onCreated: (b: BusinessConfig) => void;
  onSignOut: () => void;
}> = ({ defaultName, onCreated, onSignOut }) => {
  const [name, setName] = useState(defaultName);
  const [slug, setSlug] = useState(slugify(defaultName));
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Digite o nome da barbearia.');
    if (!/^[a-z0-9-]{3,40}$/.test(slug)) return setError('O endereço deve ter de 3 a 40 letras minúsculas, números ou hífen.');
    setBusy(true);
    setError('');
    try {
      onCreated(await createBusinessWithDefaults(name.trim(), slug));
    } catch (err) {
      setError(friendlyError((err as Error)?.message));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell title="Vamos configurar" subtitle="Dados básicos da sua barbearia">
      <form onSubmit={submit} className="space-y-3.5" noValidate>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-stone-300">Nome da barbearia</span>
          <input
            className={field}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!touched) setSlug(slugify(e.target.value));
            }}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-stone-300">Endereço do seu link</span>
          <input
            className={`${field} font-mono`}
            value={slug}
            onChange={(e) => {
              setTouched(true);
              setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
            }}
          />
          <span className="mt-1 block text-[11px] text-stone-400">
            Seus clientes vão agendar em …/#/reserva/<strong>{slug || 'seu-nome'}</strong>
          </span>
        </label>
        {error && (
          <p role="alert" className="text-xs font-medium text-rose-700">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-xl bg-amber-500 py-3 text-sm font-bold text-stone-950 hover:bg-amber-600 disabled:opacity-50 cursor-pointer"
        >
          {busy ? 'Criando…' : 'Criar minha barbearia'}
        </button>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full text-center text-xs font-semibold text-stone-400 cursor-pointer"
        >
          Sair
        </button>
      </form>
    </Shell>
  );
};

export const MfaChallengeScreen: React.FC<{ onDone: () => void; onSignOut: () => void }> = ({ onDone, onSignOut }) => {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { data: factors, error: listErr } = await supabase.auth.mfa.listFactors();
    const factor = factors?.totp?.[0];
    if (listErr || !factor) {
      setBusy(false);
      return setError('Não foi possível carregar a verificação. Tente de novo.');
    }
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() });
    setBusy(false);
    if (err) return setError('Código incorreto ou expirado. Confira o aplicativo e tente de novo.');
    onDone();
  };

  return (
    <Shell title="Verificação em duas etapas" subtitle="Digite o código do seu aplicativo autenticador">
      <form onSubmit={submit} className="space-y-3.5">
        <input
          className={`${field} text-center font-mono text-lg tracking-widest`}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          placeholder="000000"
        />
        {error && (
          <p role="alert" className="text-xs font-medium text-rose-700">
            {error}
          </p>
        )}
        <button type="submit" disabled={code.length !== 6 || busy} className="w-full rounded-xl bg-amber-500 py-3 text-sm font-bold text-stone-950 disabled:opacity-50 cursor-pointer">
          {busy ? 'Verificando…' : 'Confirmar'}
        </button>
        <button type="button" onClick={onSignOut} className="w-full text-center text-xs font-semibold text-stone-400 cursor-pointer">
          Sair
        </button>
      </form>
    </Shell>
  );
};

/**
 * Tela "Nova senha" da recuperação. Enquanto ela estiver aberta, a sessão de recuperação não abre o painel.
 * Contas com verificação em duas etapas precisam também do código do aplicativo autenticador.
 * Ao salvar, todas as sessões da conta são encerradas e a pessoa entra de novo com a senha nova.
 */
export const ResetPasswordScreen: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [totp, setTotp] = useState('');
  const [needsMfa, setNeedsMfa] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    void supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => {
      if (alive && data && data.nextLevel === 'aal2' && data.currentLevel !== 'aal2') setNeedsMfa(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  const finish = async (message: string) => {
    recoveryGuard.end();
    try {
      sessionStorage.setItem('pa-pw-changed', message);
    } catch {
      /* ignora */
    }
    await supabase.auth.signOut(); // encerra todas as sessões da conta (escopo global)
    window.location.hash = '#/entrar';
    onDone();
  };

  const cancel = async () => {
    recoveryGuard.end();
    await supabase.auth.signOut();
    window.location.hash = '#/entrar';
    onDone();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw1.length < 8) return setError('A senha precisa ter pelo menos 8 caracteres.');
    if (pw1 !== pw2) return setError('As duas senhas não são iguais.');
    if (needsMfa && totp.trim().length !== 6) return setError('Digite o código de 6 dígitos do aplicativo autenticador.');
    setBusy(true);
    setError('');
    if (needsMfa) {
      const { data: factors, error: listErr } = await supabase.auth.mfa.listFactors();
      const factor = factors?.totp?.[0];
      if (listErr || !factor) {
        setBusy(false);
        return setError('Não foi possível carregar a verificação em duas etapas. Tente de novo.');
      }
      const { error: mfaErr } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp.trim() });
      if (mfaErr) {
        setBusy(false);
        return setError('Código do aplicativo incorreto ou expirado. Confira e tente de novo.');
      }
    }
    const { error: err } = await supabase.auth.updateUser({ password: pw1 });
    if (err) {
      setBusy(false);
      if (/aal2/i.test(err.message)) {
        setNeedsMfa(true);
        return setError('Esta conta tem verificação em duas etapas. Digite também o código do aplicativo autenticador.');
      }
      return setError(friendlyError(err.message));
    }
    await finish('1');
    setBusy(false);
  };

  return (
    <Shell title="Nova senha" subtitle="Escolha uma senha nova para a sua conta">
      <form onSubmit={submit} className="space-y-3.5" noValidate>
        <input className={field} type="password" autoComplete="new-password" placeholder="Nova senha (mínimo 8 caracteres)" value={pw1} onChange={(e) => setPw1(e.target.value)} />
        <input className={field} type="password" autoComplete="new-password" placeholder="Repita a nova senha" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        {needsMfa && (
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-stone-300">Código do aplicativo autenticador</span>
            <input
              className={`${field} text-center font-mono text-lg tracking-widest`}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={totp}
              onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
              placeholder="000000"
            />
          </label>
        )}
        {error && (
          <p role="alert" className="text-xs font-medium text-rose-700">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="w-full rounded-xl bg-amber-500 py-3 text-sm font-bold text-stone-950 hover:bg-amber-600 disabled:opacity-50 cursor-pointer">
          {busy ? 'Salvando…' : 'Salvar nova senha'}
        </button>
        <button type="button" onClick={() => void cancel()} disabled={busy} className="w-full text-center text-xs font-semibold text-stone-400 cursor-pointer">
          Cancelar
        </button>
      </form>
    </Shell>
  );
};
