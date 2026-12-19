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
