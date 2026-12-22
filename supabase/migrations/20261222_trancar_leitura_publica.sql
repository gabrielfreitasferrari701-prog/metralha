-- Aplicar somente depois de publicar o site que usa as funções loja_*.
drop policy if exists "Public read access to metralha workspace" on public.metralha_workspaces;
create policy workspace_leitura_equipe on public.metralha_workspaces for select to authenticated using (metralha_private.is_member());
drop policy if exists "Public can submit payment proofs" on public.payment_proofs;
revoke all on public.metralha_workspaces, public.payment_proofs, public.pagbank_events from anon;
drop function if exists public.comprovantes_do_link(text);
create function public.comprovantes_do_link(p_key text) returns table(id uuid, status text, created_at timestamptz, reviewed_at timestamptz)
language sql stable security definer set search_path='' as
$$ select p.id, p.status, p.created_at, p.reviewed_at from public.payment_proofs p where p.target_key = p_key order by p.created_at desc limit 5 $$;
revoke execute on function public.comprovantes_do_link(text) from public;
grant execute on function public.comprovantes_do_link(text) to anon, authenticated;
