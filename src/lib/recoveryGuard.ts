/**
 * Trava da recuperação de senha.
 *
 * Quando alguém confirma o código (ou abre o link) de "Esqueci minha senha", o Supabase cria uma
 * sessão na hora. Enquanto a senha nova não for salva, essa sessão NÃO pode abrir o painel.
 * A trava garante duas coisas:
 *  1) durante a recuperação, o app só mostra a tela "Nova senha";
 *  2) se a aba for fechada no meio, a sessão sobrando é encerrada na próxima visita.
 */
const KEY = 'pa-recovery-pending';

let active = false;

export const recoveryGuard = {
  /** Há uma recuperação em andamento nesta aba. */
  isActive(): boolean {
    return active;
  },
  begin(): void {
    active = true;
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* sem armazenamento: segue só em memória */
    }
  },
  end(): void {
    active = false;
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignora */
    }
  },
  /** Sobrou de uma visita anterior (aba fechada antes de salvar a senha nova). */
  isStale(): boolean {
    if (active) return false;
    try {
      return localStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  },
};
