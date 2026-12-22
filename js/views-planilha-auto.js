/* Financeiro > Conferência > Planilha e comprovantes. */
import { esc } from './store.js';
import { confirmDialog } from './ui.js';
import { viewComprovantes } from './views-comprovantes.js';
import { sheetConfig, syncToSheet, lastSheetSync, sheetError, specialStatus } from './sheets-sync.js';
import { cachedPlans } from './especial-core.js';

const TABS = [['Comprovantes', 2110204090], ['Pessoas', 1119307079], ['Financeiro', 1075345938], ['Lojinha', 1520091282], ['Ingressos', 1766675717], ['Sócios', 1042637317], ['Viagens', 112281322], ['Parcelas', 1656535266], ['Reembolsos', 1492669050], ['Resumo', 388143496]];
const link = (href, text, cls = 'btn-secondary') => href ? `<a class="btn ${cls} btn-sm" href="${esc(href)}" target="_blank" rel="noopener">${text}</a>` : '';

export function viewPlanilhaAuto(ctx) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const config = sheetConfig(state), proofs = viewComprovantes(ctx);
  const at = new Date(lastSheetSync() || '');
  const status = !config ? 'A planilha ainda não está configurada.' : !config.on ? 'Envio automático desligado.' : sheetError() ? 'O último envio falhou: ' + sheetError() : isNaN(at) ? 'Ligado. Nada foi enviado deste aparelho ainda.' : 'Ligado. Último envio em ' + at.toLocaleString('pt-BR') + '.';
  const card = `<div class="card fin-block" id="plCard"><div class="card-header fin-flex"><div><div class="card-title">Planilha automática</div><div class="card-subtitle">${esc(status)}</div></div>
      <div class="pill-btns">${link(config?.sheetUrl, 'Abrir planilha', 'btn-primary')}${link(config?.folderUrl, 'Comprovantes no Drive')}
        ${config?.on ? '<button type="button" class="btn btn-secondary btn-sm" id="plSend">Reenviar tudo</button><button type="button" class="btn btn-ghost btn-sm" id="plOff">Desligar envio</button>' : config ? '<button type="button" class="btn btn-success btn-sm" id="plOn">Ligar envio automático</button>' : ''}</div></div>
    ${config?.sheetUrl ? `<div class="pill-btns plan-tabs">${TABS.map(([name, gid]) => link(config.sheetUrl + '#gid=' + gid, name, 'btn-ghost')).join('')}</div>` : ''}</div>`;
  return {
    html: card + proofs.html,
    bind(root) {
      proofs.bind?.(root);
      if (config && cachedPlans().length) specialStatus(config).then(result => {
        const text = { aberta: 'O parcelamento especial não está indo para a planilha: ela está aberta para qualquer pessoa com o link. No Google, mude o acesso geral para "Restrito".', antigo: 'O robô da planilha ainda não tem a aba de parcelamento.', semresposta: 'Não consegui falar com a planilha para enviar o parcelamento.' }[result];
        const card = root.querySelector('#plCard');
        if (!text || !card || card.querySelector('[data-esp-warning]')) return;
        card.insertAdjacentHTML('beforeend', `<p class="text-danger" data-esp-warning role="status">${text}</p>`);
      });
      const send = async (force) => {
        toast('Enviando para a planilha...');
        const result = await syncToSheet(state, { force }).catch(error => ({ ok: false, error: String(error.message || error) }));
        toast(result.ok ? `Planilha atualizada: ${result.linhas} linha(s).` : 'Não foi possível enviar: ' + result.error);
        rerender();
      };
      root.querySelector('#plSend')?.addEventListener('click', () => send(true));
      root.querySelector('#plOn')?.addEventListener('click', () => confirmDialog(openModal, closeModal, 'Ligar envio automático', 'Os dados do painel, com CPF e telefone, passam a ser copiados para a planilha. Antes, no Google, deixe o acesso geral da planilha como "Restrito", para que o link sozinho não abra nada.', () => {
        state.sheetSync.on = true;
        if (persist() === false) return;
        send(false);
      }, 'Já está restrita, ligar', false));
      root.querySelector('#plOff')?.addEventListener('click', () => { state.sheetSync.on = false; if (persist() === false) return; toast('Envio desligado.'); rerender(); });
    }
  };
}
