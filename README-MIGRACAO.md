# Migração da planilha da Tesouraria 2026

Precisa de Node 20 ou mais novo. Baixe a planilha como `.xlsx` (Arquivo → Fazer download).

**A planilha, os comprovantes, o backup e os relatórios têm dados pessoais: nunca coloque no Git.** A pasta `migracao-saida/` já está ignorada.

## 1. Prévia (não grava nada)

```bash
node scripts/import_tesouraria_2026.mjs planilha.xlsx --dry-run
```

Para comparar com o que já está no banco, antes rode `export SUPABASE_SERVICE_ROLE_KEY=...` (chave em Supabase → Project Settings → API). Não salve essa chave em arquivo.

## 2. Gravar (só depois de conferir a prévia)

Feche o painel em todos os aparelhos.

```bash
node scripts/import_tesouraria_2026.mjs planilha.xlsx --apply
```

- `--saldo-conta`: saldo real da conta hoje. Sem ele a conta fica em R$ 0,00, marcada como pendente.
- `--manter-lote Promocional`: mantém só essa inscrição quando a mesma pessoa aparece em dois lotes. Sem ele entram as duas, marcadas.

O script salva o backup antes, só acrescenta (nada é apagado) e pode rodar de novo sem duplicar.

## 3. Comprovantes

```bash
node scripts/upload_comprovantes.mjs pasta-dos-comprovantes --dry-run
```

```bash
node scripts/upload_comprovantes.mjs pasta-dos-comprovantes --apply
```

Casa pelo nome do arquivo escrito na planilha, ou por data e valor no nome (`2026-05-10 223,00.jpg`). O resultado fica em `migracao-saida/relatorio-comprovantes.csv`.
