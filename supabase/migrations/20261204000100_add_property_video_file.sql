alter table public.empreendimentos
  add column video_file_path text,
  add constraint empreendimentos_video_file_path_check
    check (
      video_file_path is null
      or (
        char_length(video_file_path) between 40 and 512
        and video_file_path ~ (
          '^'
          || id::text
          || '/videos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]mp4$'
        )
      )
    );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'empreendimento-videos',
  'empreendimento-videos',
  false,
  52428800,
  array['video/mp4']
);

create policy "Published development videos can be signed"
  on storage.objects for select to anon, authenticated
  using (
    bucket_id = 'empreendimento-videos'
    and (
      (select public.can_manage_catalog())
      or exists (
        select 1
        from public.empreendimentos e
        where e.video_file_path = storage.objects.name
          and e.status = 'publicado'
      )
    )
  );

create policy "Catalog managers upload development videos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'empreendimento-videos'
    and (select public.can_manage_catalog())
    and split_part(name, '/', 1) ~
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and exists (
      select 1
      from public.empreendimentos e
      where e.id = split_part(name, '/', 1)::uuid
    )
  );

create policy "Catalog managers update development videos"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'empreendimento-videos'
    and (select public.can_manage_catalog())
  )
  with check (
    bucket_id = 'empreendimento-videos'
    and (select public.can_manage_catalog())
  );

create policy "Catalog managers delete development videos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'empreendimento-videos'
    and (select public.can_manage_catalog())
  );
