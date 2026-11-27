import ThemeToggle from './ThemeToggle';
import React, { useEffect, useRef, useState } from 'react';
import { Scissors, SignOut } from '@phosphor-icons/react';
import { friendlyError, supabase } from '../lib/supabase';
import { createBusinessWithDefaults, slugify } from '../lib/cloud';
import { BusinessConfig } from '../types';
import { LegalLinks } from './LegalPages';
import TurnstileWidget, { TurnstileHandle } from './TurnstileWidget';
import { TURNSTILE_SITE_KEY } from '../config/turnstile';
import { formatPhoneBR, isValidPhoneBR } from '../utils/validators';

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
  const [barbers, setBarbers] = useState('1');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [verifyEmail, setVerifyEmail] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [captcha, setCaptcha] = useState<string | null>(null);
  const captchaRef = useRef<TurnstileHandle>(null);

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
    setMode(initialMode);
    setError('');
    setInfo('');
  }, [initialMode]);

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
      await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}${window.location.pathname}`,
        captchaToken,
      });
      captchaRef.current?.reset();
      setBusy(false);
      // mesma resposta exista ou não a conta: não revela quem é cliente
      setInfo('Se esse e-mail tiver uma conta, enviaremos um link para criar uma nova senha. Confira também o spam.');
      return;
    }
    if (password.length < 8) return setError('A senha precisa ter pelo menos 8 caracteres.');
    if (mode === 'signup') {
      if (fullName.trim().split(/\s+/).filter(Boolean).length < 2) return setError('Digite seu nome completo (nome e sobrenome).');
      if (shopName.trim().length < 2) return setError('Digite o nome da barbearia.');
      if (!isValidPhoneBR(phone)) return setError('Digite um WhatsApp válido, com DDD.');
      if (city.trim().length < 2) return setError('Digite a cidade da barbearia.');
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
          {busy ? 'Aguarde…' : mode === 'login' ? 'Entrar' : mode === 'signup' ? 'Criar conta e receber código' : 'Enviar link'}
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
  onRefresh: () => void;
  onSignOut: () => void;
}> = ({ email, suspended, onRefresh, onSignOut }) => (
  <Shell
    title={suspended ? 'Acesso suspenso' : 'Aguardando liberação'}
    subtitle={email}
  >
    <p className="text-sm text-stone-300">
      {suspended
        ? 'O acesso desta conta está suspenso. Fale com o administrador para reativar.'
        : 'Sua conta foi criada. Assim que o administrador liberar o acesso, você poderá usar o sistema. Isso costuma acontecer depois da confirmação do pagamento.'}
    </p>
    <div className="mt-5 flex gap-2">
      {!suspended && (
        <button
          type="button"
          onClick={onRefresh}
          className="flex-1 rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-stone-950 cursor-pointer"
        >
          Já fui liberado, verificar
        </button>
      )}
      <button
        type="button"
        onClick={onSignOut}
        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-800 px-4 py-2.5 text-sm font-semibold text-stone-300 cursor-pointer"
      >
        <SignOut className="h-4 w-4" /> Sair
      </button>
    </div>
  </Shell>
);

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

export const ResetPasswordScreen: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw1.length < 8) return setError('A senha precisa ter pelo menos 8 caracteres.');
    if (pw1 !== pw2) return setError('As duas senhas não são iguais.');
    setBusy(true);
    setError('');
    const { error: err } = await supabase.auth.updateUser({ password: pw1 });
    setBusy(false);
    if (err) return setError(friendlyError(err.message));
    onDone();
  };

  return (
    <Shell title="Nova senha" subtitle="Escolha uma senha nova para a sua conta">
      <form onSubmit={submit} className="space-y-3.5" noValidate>
        <input className={field} type="password" autoComplete="new-password" placeholder="Nova senha (mínimo 8 caracteres)" value={pw1} onChange={(e) => setPw1(e.target.value)} />
        <input className={field} type="password" autoComplete="new-password" placeholder="Repita a nova senha" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        {error && (
          <p role="alert" className="text-xs font-medium text-rose-700">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="w-full rounded-xl bg-amber-500 py-3 text-sm font-bold text-stone-950 disabled:opacity-50 cursor-pointer">
          {busy ? 'Salvando…' : 'Salvar nova senha'}
        </button>
      </form>
    </Shell>
  );
};
