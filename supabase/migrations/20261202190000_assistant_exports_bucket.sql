-- Arquivos gerados pelo Copiloto do Painel (relatórios .xlsx/.pdf): bucket PRIVADO, cada pessoa só vê a própria pasta
-- (primeiro nível do caminho = id do usuário). Idempotente. Aplicar ANTES de publicar o código; sem ele a ferramenta
-- de exportação avisa que não conseguiu guardar o arquivo e o restante do Copiloto segue normal.
insert into storage.buckets (id, name, public, file_size_limit)
values ('assistant-exports', 'assistant-exports', false, 20 * 1024 * 1024)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'assistant-exports owner insert') then
    create policy "assistant-exports owner insert" on storage.objects for insert to authenticated
      with check (bucket_id = 'assistant-exports' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'assistant-exports owner select') then
    create policy "assistant-exports owner select" on storage.objects for select to authenticated
      using (bucket_id = 'assistant-exports' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
end $$;
