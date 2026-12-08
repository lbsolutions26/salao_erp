-- Logo do salão. Vazio mantém a letra inicial. A imagem já chega reduzida pelo navegador.

alter table public.businesses add column if not exists logo text not null default '';

notify pgrst, 'reload schema';
