# Metralha — roteiro de homologação e entrega técnica

## Estado do protótipo
Aplicação estática, ES modules, build Node.js sem empacotador. Vercel serve a loja em `/` e a diretoria em `/admin`. A navegação administrativa usa rotas hash. A fonte é `js/`, CSS e HTML da raiz; `public/` é gerado por `node build.cjs`. Não editar o build gerado.

Modo demonstração: dados fictícios, estado JSON local e opção de sincronização existente com Supabase. Os controles de interface e o log local não são fronteiras de segurança. Não inserir dados pessoais ou cobranças reais enquanto as etapas abaixo não forem homologadas.

## Fases 18–20
- `#/gerencia/indicadores`: comparação mensal, série de seis meses, posição atual, CSV e impressão. Valores de pedidos aprovados por data de criação, pagamentos de viagens por data registrada e lançamentos do extrato são critérios separados; não somar.
- `#/gerencia/alertas`: regras calculadas no navegador, filtros, origem e criação confirmada de tarefa em Agenda. Deduplicação por regra + evento/viagem enquanto a tarefa estiver aberta. Após conclusão, uma pendência ainda ativa pode gerar outra tarefa deliberadamente. Sem envio de mensagens ou execução em background.
- `#/gerencia/revisao`: verificações indicativas de IDs, vínculos, QR, datas e prazos. São alertas de revisão, não validação completa nem reparo. A Central é liberada por cargo (Presidência, Vice-presidência e Tesouraria inicialmente); os módulos de origem mantêm seus próprios filtros.
- `node management.test.mjs`: testes sem serviços externos, com amostra fictícia, cálculos, datas, transferência interna, permissões simuladas, alertas, tarefas e renderização das três telas.
- `node build.cjs`: valida sintaxe e existência de imports locais, copia os arquivos públicos.

## Antes de produção
1. Ambiente: separar desenvolvimento, homologação e produção; configurar projeto, domínios, secrets somente no servidor, backups e recuperação. Desativar login demonstrativo e remover seeds fictícias da produção.
2. Supabase: mapear o JSON existente para entidades e migrações versionadas, com índices, restrições de unicidade e integridade referencial. Definir identidade e vínculo de usuário/cargo no servidor. RLS por organização e recurso, sem confiança em role ou identificadores enviados pelo cliente. Revisar políticas em cada tabela, funções, Storage e exposição pública. Testar acesso negativo entre diretoria, sócio, comprador e portaria.
3. PagBank: implementar inicialmente em sandbox; validar regras atuais na documentação oficial. Backend cria cobranças usando referência interna única, autentica e valida eventos conforme o protocolo oficial, trata idempotência/reprocessamento, reconcilia estados e valores e controla estornos. Nunca confirmar pagamento apenas pelo retorno da interface ou comprovante. Não duplicar receita de pedidos e extrato.
4. Documentos, fotos, identidade e comprovantes: Storage privado com autorização e links temporários, validação de tipo e tamanho no servidor; definir prazo de retenção, descarte e demandas de titulares. Não publicar dumps de dados.
5. Concorrência: transações no banco para estoque, lotes e capacidade, assentos, check-in único, transferência de ingresso e baixa financeira. Tratar falhas e retries sem efeitos duplicados.
6. Auditoria: eventos de servidor imutáveis, vínculo com identidade, origem e correlação; alertas de erro sem dados pessoais. Automações recorrentes precisam scheduler e fila no backend, deduplicação, política de retries, registro de execução e autorização de envio.
7. QA end-to-end em sandbox: compra Pix/cartão e estorno; retirada parcial; ingresso, transferência e QR repetido; associação e validade; viagem e assento; permissões; mídia e rascunho; falha de rede e reabertura; atualização concorrente; backup e restauração. Testar celulares reais Android/iOS e desktop, teclado, leitor de tela e carga.
8. Deploy: previews em homologação, aprovação do responsável, migrações e backup prévios, teste de fumaça pós-deploy, rollback documentado. Só depois liberar produção e pagamentos.

A entrega é funcional para demonstração, não certifica segurança, conformidade legal, processamento financeiro ou disponibilidade.

## Fase 21 — homologação integrada do protótipo
- `node integration.test.mjs`: dez cenários isolados (cópia temporária, sem chamadas ao Supabase): estoque e retirada parcial, lotes/combos e QR transferido, transferência e deduplicação financeira, comprovante sem baixa automática, PDV e fechamento, vagas e assentos de viagem, validade de plano, fórmulas/CSV, datas e restauração editorial.
- `node management.test.mjs` e `node build.cjs`: regressão de gestão e build. Os testes não substituem homologação de interface, concorrência real, autenticação ou autorização de servidor.
- Reserva de ingresso idempotente; validação de lote e combo antes da baixa; estorno de ingresso utilizado bloqueado. Pedidos antigos aprovados mantém a presunção de estoque anteriormente baixado.
- Comprovante anexado ao pedido não equivale a pagamento aprovado: a diretoria confere e confirma; links de parcela são demonstrativos. Registro presencial de pagamento informado pelo operador continua simulado.
- Transferência entre contas inválidas é rejeitada antes de alterar saldo. Plano de validade fixa expirado não aceita novas adesões; lista de espera não consome assentos; datas inválidas não sofrem normalização silenciosa.

## Fases 22–25 — operação da Tesouraria
- Visão geral: agenda de vencidos e próximos 7/30 dias; parcelas, links e compromissos manuais, sem incluir vendas avulsas pendentes ou reembolsos na agenda. Atalhos filtram as filas. Não representa previsão garantida.
- Conciliação: candidatos por referência ou conta/tipo/valor e janela de três dias; vínculo explícito não altera saldo. Novo lançamento exige justificativa quando existe candidato; movimentos ignorados preservam motivo e histórico. Fila de novas vendas baseada em créditos efetivamente lançados, não no preço bruto. Não consulta banco nem calcula taxas fictícias automaticamente.
- Fechamento: versão mensal inclui lançamentos individuais e transferências separadas; detecta inclusão, remoção e alteração mesmo com total igual. Exporta CSV da versão registrada (se não houver, do mês atual). Fechamento anterior ao novo formato deve ser atualizado; versões anteriores conservam metadados e assinatura. Não trava o mês.
- Reembolso: aprovação sem documento requer justificativa; cancelamento preserva histórico; baixa explícita, comprovante da baixa separado da nota de compra e deduplicação por origem. Nenhum envio de dinheiro.
- `node integration.test.mjs`: 15 cenários, incluindo vinculação, duplicação, divergência, alteração pós-fechamento, reembolso e crédito líquido de venda; regressões e build continuam em `node management.test.mjs` e `node build.cjs`.

## Fases 26–28 — controle por diretoria, prestação e parcerias
- Diretorias: orçamento mensal por centro; receitas e despesas realizadas sem transferências; compromissos manuais pendentes no mês, inclusive em aprovação, separados de receitas a receber. Disponibilidade orçamentária = limite menos despesas realizadas e compromissos em aberto; não equivale a saldo bancário. Sem orçamento, exibe “Não definido”. Filtro, extrato por centro e CSV.
- Prestação de contas: relatório interno por categoria e centro, atual ou versão mais recente do fechamento mensal; CSV e impressão/PDF. A permissão de transparência libera somente agregados na interface financeira (não extrato individual, comprovantes ou contas); não é autorização de servidor. Não publica relatório na loja pública.
- Parcerias: usa contratos e patrocinadores institucionais e pedidos de compra existentes; vínculo com compromisso manual novo ou existente, sem alterar saldo de caixa. Controla limite de referência quando conhecido, duplicidade, vencimento e parcelas vinculadas; pedidos de compra somente como despesa. O cancelamento da origem não cancela automaticamente o compromisso; revisar vínculos. Nenhuma integração de pagamento.
- 18 cenários em `integration.test.mjs`, incluindo os três novos módulos; regressão de gestão e build.

## Fases 29–31 — base consolidada e experiência móvel
- Referência recuperada do deploy Vercel Go6Dhz1Ex (produção após a fase 28), com ajustes incorporados nos próprios arquivos. O build oficial permanece `node build.cjs` e não clona main nem aplica patches a cada publicação. A branch referencia-vercel-fase28 registra o script de referência.
- Mantidos menus inferiores, indicadores de conexão, atalhos e gestos, prévia Open Graph, estilos de impressão, filtros e refinamento da loja. Cabeçalhos HTTP preservados conforme a configuração da publicação anterior. Não equivalem a autenticação de servidor.
- Menu inferior administrativo com ícones do projeto, acesso condicionado aos módulos permitidos e indicação da seleção; oculto enquanto a entrada de demonstração/modal está aberta. Loja sincroniza o contador da sacola com a atualização existente, sem polling contínuo. Falhas de sessão e sacola informadas.
- Financeiro: seletor de área no celular com todos os destinos existentes; desktop mantém as abas. Orçamento em cartões em tela estreita. Ajustes de formulários, menus, diálogos, margens, textos e botões de navegação. As regras de orçamento/agrupamento e projeção financeira ainda serão tratadas nas fases 32–34.
- Testes de regressão: 20 cenários integrados, gestão e build. Validar dispositivos e leitores de tela reais na homologação final.
- Recuperação: usar a publicação Vercel Go6Dhz1Ex como referência de rollback e manter commits da branch principal. Não restaurar dados ou alterar Supabase no rollback de código.

## Fases 32–34 — planejamento financeiro e metas
- Navegação financeira em cinco grupos no desktop e seletor com 15 destinos no celular (sem Planilha). Planejamento e Diretorias usam a mesma definição de disponibilidade, com orçamento zero distinto de ausência de orçamento. Despesas sem orçamento são apresentadas separadamente.
- Projeção: 30/60/90/180 dias, saldo inicial das contas ativas, compromissos, links e parcelas do painel de rotina. Base 100%; prudente 70% dos recebimentos previstos, excluindo vencidos e em análise; estresse 50% dos previstos e 110% das saídas; vencidos considerados no dia inicial quando aplicáveis. Reembolsos aprovados sem data reservados no início. Valores sem vencimento e viagens sem data não entram automaticamente. Risco pelo saldo ao fim do dia (não intradiário). Simulação, não saldo realizado; exposição restrita pela permissão existente.
- Metas mensais de receita, teto de despesa e resultado; zero é válido e campo vazio remove a meta. Margem de caixa por operação baseada em categoria/origem, não lucratividade contábil ou custo de estoque; itens sem classificação ficam explícitos.
- 23 cenários integrados, incluindo orçamento, projeção e metas; nenhum teste movimenta dados da nuvem.

## Fases 35–37 — gestão assistida
- Alertas: novos, lidos, adiados até o dia seguinte e reabertos; estado por conta/cargo demonstrativo. Mudança na contagem, prioridade ou prazo reabre alerta. Um grupo substituído por outros registros com a mesma contagem e prazo pode exigir reabertura manual.
- Aprovações: filas agregadas por módulo e escopo, com acesso à origem. Não aprova nada nem baixa valores nesta central. Grupos podem se sobrepor.
- Automação: prévia por prioridade, confirmação, revalidação das ocorrências, criação de tarefas sem duplicidade aberta e histórico limitado a 100 execuções. Não opera em background nem envia comunicação. Ao concluir tarefa, alerta ainda ativo pode gerar nova tarefa. Os controles são demonstrativos; no servidor, substituir por autorização real e processamento transacional.
- Testes de gestão verificam cinco telas, triagem, escopo, confirmação e idempotência da execução, além da ausência de alterações no extrato e nas contas.

## Fases 38–40 — custos, viabilidade e relatório consolidado
- Custos por operação: rateio de entradas/saídas já lançadas no extrato, por evento, produto ou viagem. Origens integradas reconhecidas quando identificáveis; pedido de múltiplos produtos requer rateio manual. Atribuição parcial e múltiplos destinos em centavos, sem ultrapassar o lançamento. Estornos são saídas; transferências excluídas. Alteração de valor, tipo ou data ou remoção de destino deixa o rateio manual em revisão. Sem alteração de saldo, estoque ou pagamento.
- Viabilidade: cenário independente com preço médio líquido, custo variável unitário, custo fixo e quantidade. Contribuição = preço − custo variável. Ponto de equilíbrio = teto(custo fixo/contribuição) quando contribuição positiva. Resultado previsto = receita − custos totais. Modelo de premissas constantes, não rentabilidade contábil.
- Consolidado: extrato mensal atual, categorias, orçamento e compromissos, operações rateadas e metas. Seções não somáveis. CSV e impressão/PDF. Controle demonstrativo mantém acesso de transparência limitado ao relatório agregado anterior.
- 26 cenários integrados, testes de gestão e build aprovados. Sem serviços bancários ou dados reais nos testes.

## Fases 41–43 — compras, estoque e fornecedores
- Reposição por variante: demanda sem reserva + mínimo − disponível − pedidos solicitados/parciais − rascunhos ainda não atendidos. Estimativa separa custos desconhecidos; encomendas exigem conferir produção já recebida e ainda não distribuída. Filtros e CSV.
- Fornecedores: andamento de pedidos e entregas atrasadas; percentual no prazo somente para pedidos com conclusão e vencimento conhecidos. Rascunhos permitem registrar custo por linha (em branco = desconhecido); após solicitação, custo fica congelado para histórico.
- Recebimento parcial/total exige pedido solicitado, valida variantes, quantidades e tipo de estoque, aplica mudanças numa cópia e salva em conjunto. Identificador de recebimento evita repetição na mesma operação. Encomendas não geram estoque nem liberam retiradas. Histórico de aquisição por lote recebido, sem modificar custo unitário cadastrado. Não é cálculo de CMV ou avaliação contábil.
- Cancelamento somente antes de recebimento e sem compromisso financeiro ativo/pago. Tesouraria pode abrir Parcerias e vincular compromisso existente ou novo; o recebimento nunca cria pagamento. Baixa explícita de compromisso de compra de produto único pode ser atribuída no rateio por origem; compras múltiplas exigem rateio manual.
- 29 cenários integrados, gestão e build aprovados.

## Fases 44–46 — fluxo operacional da lojinha
- Encomendas aprovadas: quantidade produzida, separada, retirada e prazo interno por item; busca, filtros por etapa e prazo, exportação detalhada da seleção.
- Produção e conferência são independentes. Produzida ≥ separada ≥ retirada. Pagamento continua sendo requisito para retirada; compras de fornecedores não liberam encomendas automaticamente. Registros anteriores de quantidade pronta são preservados como produzidos e separados.
- Indicadores de gargalos em unidades: faltam produzir, separar, quitação, retirada; prazos atrasados, próximos (até sete dias) e não informados. Reposição desconta unidades já produzidas e não entregues para itens sob encomenda.
- O prazo é interno de produção/separação, não promessa de entrega. Data de referência: América/Cuiabá. Dados e histórico em modo demonstração; não é integração com pagamentos nem controle transacional de backend.

## Revisão consolidada pós-fase 46 (47–52 e 55–56, entregas parciais)
- Identificação demonstrativa de Gabriel: Diretoria / Tesouraria, sem modificar permissões reais.
- Transações locais com restauração de referências nos fluxos revisados de eventos, viagens, associação, esportes e aprovação/estorno da lojinha. Não abrangem todos os formulários antigos; persistência e concorrência definitivas continuam pendentes.
- Conciliação por atualização explícita da fila; reembolsos solicitados separados de aprovados. Rateio com lista de pendências inicial, resumo expansível e paginação de 15 lançamentos.
- KPIs móveis mais compactos, filtros deslizáveis e ações maiores. Rotina rápida da Tesouraria no início.
- Verificações adicionais de custo, fornecedor, origens duplicadas, reembolso sem vínculo e conta ausente.
- Desempenho comercial por mês e compradores, valores aprovados por pedido, rateio de desconto proporcional em centavos, custos históricos quando disponíveis. Não representa caixa realizado nem margem líquida.
- Ainda não concluídos: trocas/devoluções após retirada, ampliação de inventário, eventos e PDV, logística e associados, editor público, testes de carga/acessibilidade e auditoria final. O plano 47–75 permanece aberto para esses trabalhos.

## Segunda revisão consolidada — interface e ações
- Viagens / Inscrições: tabela com colunas dimensionadas para a largura disponível e cartões responsivos com os mesmos dados, seleção e acesso por botão ao inscrito. O filtro inicial exclui canceladas e passa a indicar “Ativas”. Tabelas legadas de viagens recebem largura e espaçamento.
- Pós-venda: atendimentos de troca, devolução ou defeito vinculados a unidades já retiradas, com histórico e controle de quantidade. Reintegração de item fisicamente recebido e vendável é explícita; não altera o valor do pedido, caixa, parcelas ou efetua troca/estorno financeiro. Próxima etapa: vincular troca e reembolso com o fluxo financeiro definitivo.
- Contagem física por produto: captura todas as variantes, inclui reservas e bloqueia divergências abaixo das reservas ou estado modificado. Registra movimentação auditável, inclusive contagem sem diferença.
- Vencimentos por idade: parcelas, links e compromissos da rotina, atrasos por faixa, filtros e CSV; não inclui vendas avulsas ou reembolsos. Portaria: seleção explícita quando há homônimos ou múltiplos ingressos, baixa direta apenas por código único, gravação e reversão protegidas. Fechamento PDV exige justificativa de divergência.
- Exportações compartilhadas: CSV em UTF-8 com BOM, ponto e vírgula, decimal brasileiro para números, CRLF, escaping e controle de colunas. PDF direto, paginado e textual com cabeçalhos repetidos, orientação adequada para tabelas, QR vetorial do gerador interno; tabelas muito largas tornam-se registros rotulados. Não reproduz imagens externas ou decoração HTML integral; conteúdo fora de WinAnsi é simplificado. Mensagens de falha e correção de cópia falsa. Não equivale a homologação de todo botão ou de todos os arquivos reais em navegadores/dispositivos.
- 40 cenários integrados, regressão de gestão e build. Testes sem pagamentos nem serviços externos.

## QA funcional — rodada de 19/12/2026
Consultar `QA-FUNCIONAL.md` para escopo, evidências, correções e checklist de aceitação. Testes de integração: 43 cenários; não equivalem a testar todos os botões ponta a ponta.

## PDV fases 04–06 — cobradores, central de cobranças e banco simulado
- Cobradores (`#/maquininha/cobradores`, `js/pdv-reports.js`): comparação entre cobradores e painel individual com total cobrado (cobranças + vendas diretas em dinheiro), recebido líquido, aprovadas, pendentes, recusadas, canceladas, expiradas, valores por Pix/débito/crédito/dinheiro, taxas, estornos, turnos, pontos de venda, valores não conciliados, diferenças de fechamento e histórico. Filtros por evento, período (dia em America/Cuiabá), cobrador e ponto. PDF e CSV com filtros, totais, data e identificação da Metralha.
- Central de cobranças (`#/maquininha/cobrancas`, `js/views-pdv-central.js`): indicadores de cobrado, aprovado, recebido e pendente; expiradas, divergências e não conciliado. Busca por referência, cliente, pagador, cobrador ou transação bancária; filtros por situação, cobrador, forma, evento, ponto e período, salvos no aparelho. Divergências e abertas primeiro, paginação de 50, atualização a cada 15 s sem interromper digitação. Detalhe com tentativas, vínculos para a venda, o pedido (evento ou lojinha) e o lançamento no extrato. Aviso fixo de cobranças aguardando em todo o painel.
- Banco simulado (`#/maquininha/banco`, `js/bank-sim.js`): fonte independente `state.bankFeed` com identificador único, referência, pagador, data/hora, bruto, taxa, líquido, conta, modalidade e situação. Cenários: correto, terceiro, valor inferior/superior, após expirar, outra conta, taxa divergente, duplicado, sem cobrança e estorno. O processamento só aprova a cobrança quando referência, valor, conta e prazo conferem; terceiro e taxa diferente aprovam com sinalização; demais ficam retidos sem crédito. Aprovação sem retorno do banco exige motivo e fica como "Sem recebimento bancário". Estorno bancário é vinculado à transação original e sinalizado quando o sistema não registrou o estorno (o módulo de estornos é a fase 08). Conciliação pelo retorno usa referência, líquido e conta do banco.
- Testes: 55 cenários em `integration.test.mjs` (4 novos), `management.test.mjs`, `node build.cjs` e varredura `qa-local.cjs` em 1366 e 390 px com 2 cenários de interface novos. Dados demonstrativos; sem movimentação bancária real.


## Caixa e maquininha enxuto e teste Pix real (21/12)
- Três abas: Vender, Turno e Conferência (endereços antigos `cobradores`, `banco` e `vendas` caem em Conferência).
- Venda no caixa: só produtos, carrinho e Pix, débito, crédito ou dinheiro. Vendedor, WhatsApp, desconto, Pix parcelado, crédito parcelado, venda externa e comprovante na criação continuam só nos PDVs de Eventos e Lojinha.
- Pix: QR Code e copia e cola no padrão do Banco Central. A chave de teste fica só no aparelho (`localStorage` `metralha_pix_teste_v1`), fora do estado sincronizado e do código. Confirmar o Pix exige comprovante (`requireProof`), salvo em `charge.proof` e na venda.
- Cartão: "Aprovado na maquininha", "Recusado" ou "Cancelar". Banco simulado e conciliação PagBank por CSV saíram da tela (os módulos continuam no código e nos testes).
- Testes: 56 cenários integrados, 47 cenários de navegador em 1366 e 390 px, varredura completa sem erros.
