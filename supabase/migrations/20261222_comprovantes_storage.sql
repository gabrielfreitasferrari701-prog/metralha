-- Bucket privado dos comprovantes (5 MB; JPEG, PNG, WEBP ou PDF). Pode rodar mais de uma vez.
-- Só membros autenticados da organização enviam e leem. Não há alteração nem exclusão pelo navegador.
-- O bucket antigo `receipts` não é alterado: continua servindo a função `comprovantes`.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovantes', 'comprovantes', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists comprovantes_membros_ler on storage.objects;
create policy comprovantes_membros_ler on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and metralha_private.is_member());

drop policy if exists comprovantes_membros_enviar on storage.objects;
create policy comprovantes_membros_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'comprovantes' and metralha_private.is_member() and (storage.foldername(name))[1] = 'org-metralha');
