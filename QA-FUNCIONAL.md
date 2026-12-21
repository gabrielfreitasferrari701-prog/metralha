# Auditoria funcional — Metralha · 19/12/2026
Escopo: protótipo com dados fictícios, sem operações financeiras reais, sem migração de banco.
## Evidência da rodada
- Browser de produção: 16 módulos principais e 73 abas distintas com navegação validada (inclui 19 áreas financeiras); nenhuma exceção registrada durante a abertura. Não inclui todas as abas internas do editor de site e Institucional, nem estados condicionais.
- 38 controles de exportação acionados (37 diretos, um modal). Um erro confirmado no CSV consolidado; alguns retornos eram repetidos e não foi possível capturar o arquivo final de cada download. Testes locais verificam a estrutura dos arquivos, não todos os conteúdos em Excel/visualizador.
- 43 testes integrados de lógica local, suíte de gestão e validação dos 66 arquivos.
## Correções
- CSV consolidado: seções de diferentes tamanhos agora são exportadas com esquema retangular, preservando cabeçalhos de cada seção.
- Mensagem de sucesso não aparece após falha conhecida de exportação; sincronização manual de comprovantes distingue erro de conexão de ausência de novidades.
- Menu lateral recolhido no celular não participa da interação por teclado; erros assíncronos no painel retornam mensagem.
- Recebimento manual (Pix/pedido/parcelas/link): confronto entre titular e pagador, conta/data/referência, seleção de crédito existente ou lançamento confirmado; duplicidade de referência, comprovante e valor/conta/data detectada; vinculação não altera o caixa novamente. Detalhes no extrato. Não há OCR ou autenticação bancária.
- Links de parcelas da loja apontam para rota específica; envio e hidratação local previstos pelo mesmo mecanismo dos links (integração efetiva Supabase requer teste de ida/volta no ambiente de homologação).
## Próxima etapa de aceitação, ação por ação
| Módulo | Validar fluxo completo e casos de erro |
|---|---|
| Início e Central de gestão | Atalhos, pendências, filtros, responsável, prazo, histórico, metas, votação e retorno à origem |
| Agenda | Criar/editar/excluir, recorrência e ICS |
| Lojinha | Produto/variante, carrinho, estoque, compras, pedidos, exportação por fornecedor, retirada parcial, pós-venda, cupom |
| Eventos | Criar evento/lotes, alteração, pedido, parcelas, QR, check-in/reversão, estorno, venda externa, promoter, relatório |
| Maquininha | Simulação Pix/cartão/dinheiro, cancelamento, turno, divergência, importação CSV PagBank com repetição |
| Viagens | Inscrição, documento, ônibus/assento, embarque, lista, aviso, tarefa, cancelamento e financeiro |
| Membros | Cadastro, associação, plano, carteirinha, acesso, importação e comunicação |
| Financeiro | Extrato, vínculos, tarifas, importação/conciliação, obrigações, reembolso, rateio, projeções, fechamento e relatórios |
| Esportes | Time, atleta, treino, chamada, solicitações e empréstimo de material |
| Formulários | Criação, resposta pública, anexo, edição, seleção e relatório |
| Institucional | Patrimônio, patrocinador/contrato, documentos, transição e comunicados |
| Meu Site | Rascunho, publicação, restauração, galeria, mídia, conteúdo, botões e páginas públicas |
| Histórico, Turmas e Perfil | Auditoria, filtros, exportação, documentos, preferências e permissões |
| Site público | Navegação, cadastro, carrinho, checkout fictício, consultas, links, comprovantes e formulários |
Cada ação precisa de evidência de: abertura, validação, cancelamento, salvamento e recarregamento, estado vazio, erro de rede/armazenamento e versão mobile. Não considerar botão aprovado só porque renderiza ou exibe sucesso. Testes que escrevem devem ocorrer em ambiente isolado.

## Rodada de 20/12/2026 — confiabilidade de ações
- Bancada local isolada: `node qa-local.cjs`, abrir `http://127.0.0.1:8766/qa.html`, clicar em Executar. A bancada usa armazenamento do endereço local, Supabase simulado e bloqueio de rede externa; não executa pagamentos reais. Login/logout e integrações reais devem ser testados separadamente.
- 97 rotas/abas percorridas, 1.977 botões visíveis contabilizados na janela testada, 13 desabilitados, 426 ações representativas clicadas, 147 formulários abertos. Nenhuma exceção de ação ou rota; detectado botão demonstrativo de aparência sem ação (transformado em amostra visual). Os números variam com o tamanho da tela e os estados da fixture.
- 51 arquivos capturados (sem salvar no aparelho): verificação de estrutura básica de CSV, PDF e calendário, zero falhas. A suíte de integração também testa PDF/paginação/xref, cabeçalhos CSV e caracteres especiais. Não equivale a conferência manual de cada linha do relatório.
- Cinco fluxos completos aprovados: lançamento/cancelamento/validação/persistência; falha de armazenamento e reversão do saldo; transferência válida e inválida; recorrência da agenda; falha de gravação da agenda. Mais 43 testes integrados, suíte de gestão e build de 66 arquivos passaram.
- Corrigido falso sucesso quando a gravação falha em lançamento, edição, exclusão, classificação em lote, transferência, importação de extrato, criação/edição/exclusão de link Pix, recusa de comprovante, revisão e resolução de conciliação e compromissos repetidos ou avulsos. O formulário de edição permanece aberto em caso de falha.
- Limitações: varredura de um representante por assinatura de botão, não cada combinação de permissões, registro, filtros, modal interno ou dispositivo. Ações sem alteração visível incluem filtros já ativos, buscas vazias, controles do carrinho vazio e clipboard assíncrono. Ainda pendem ensaios de submissão dos demais formulários, ações aninhadas, área pública, integrações e verificação cruzada desktop/mobile. Nenhuma funcionalidade nova deve entrar antes da aprovação dos fluxos existentes.

## Segunda rodada de 20/12/2026 — controles, persistência e site público
Foram corrigidos 17 módulos: salvamento global com restauração do último estado confirmado quando o armazenamento falha; interrupção das ações que antes continuavam exibindo sucesso; estorno de evento atômico (não cancela parcialmente pedidos com ingresso utilizado); validação de cupom e plano; cópia de links sem confirmação falsa; tratamento de envio de comprovante com cache local indisponível.

| Evidência | PC (1366 px) | Celular (390 px) |
|---|---:|---:|
| Telas administrativas | 97 | 97 |
| Controles de botão visíveis | 2.237 | 2.038 |
| Ações principais clicadas | 1.942 | 1.743 |
| Ações aninhadas acionadas | 511 | 511 |
| Formulários distintos inventariados | 141 | 141 |
| Cenários completos aprovados | 36/36 | 36/36 |
| Arquivos verificados estruturalmente | 51/51 | 51/51 |
| Telas públicas | 8 | 8 |
| Botões públicos acionados | 288 | 280 |
| Ações internas públicas | 229 | 245 |
| Cenários públicos aprovados | 3/3 | 3/3 |

Nenhuma exceção de rota, ação, controle sem vínculo ou arquivo inválido foi detectada nessas execuções administrativas; nenhum erro capturado na varredura pública. Testes completos incluem gravação e rollback de cadastros, financeiro, evento, viagem, agenda e checkout simulado. Ações sem efeito visível ainda foram registradas (188 PC / 150 mobile), incluindo filtros já selecionados e decrementos de carrinho vazio. As 55 alterações de estado sem gravação incluem principalmente navegação e normalização de telas. Esses indicadores não equivalem a uma prova de aprovação funcional individual de todos os controles.

Reprodução: `node qa-local.cjs`, abrir `http://127.0.0.1:8766/qa.html` e `http://127.0.0.1:8766/qa-public.html`, escolher cada largura e executar sequencialmente. Os JSON de resultados são locais e não entram no deploy. A fixture bloqueia rede externa, usa Supabase simulado, não grava dados em produção e não faz pagamentos.

**Ainda não é certificação de 100%:** nem todos os 141 formulários tiveram todas as combinações de submissão verificadas; ações dependentes de terceiros, arquivos variados, diferentes perfis, navegadores, conta/logout e integrações reais precisam de testes específicos. Arquivos PDF/CSV foram validados estruturalmente, não conferidos linha a linha com todos os filtros possíveis.

## PDV e maquininha — fluxo de cobrança demonstrativo
- Removida a aba de configuração técnica (token, webhook, chave e ambiente PagBank) do painel da maquininha. Produtos do caixa podem ser cadastrados, editados e pausados dentro do PDV. Dados de terminais e taxas existentes foram preservados.
- Central persistente de cobranças, com busca, status, valor, operador e venda vinculada. QR de demonstração não pagável. Aprovação, recusa e cancelamento locais; expiração computada após 20 minutos. A confirmação revalida disponibilidade e preço, registra o pagamento, movimenta estoque e gera uma única venda. Não há reserva antes de aprovação; cobranças abertas não compõem o caixa fechado. Dinheiro é processado diretamente; Pix parcelado confirma a primeira parcela.
- Módulo simulado, não comunica uma cobrança à PagBank nem declara confirmação bancária real. O responsável técnico deverá integrar API, webhook autenticado, terminais, conciliação, idempotência no servidor e reserva/expiração de estoque.
- 46 cenários integrados e suíte de gestão aprovados; seis cenários novos de interface aprovados em PC e mobile, incluindo QR recuperado após navegação, aprovação única, recusa, cancelamento, falha na criação e aprovação, cartão e edição de produto. Verificação visual do modal e recuperação após recarregar no navegador local.
