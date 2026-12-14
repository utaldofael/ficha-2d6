-- Migration: add_delete_user_account_data_rpc
-- Cria a funcao transacional e idempotente para remover dados de public.sheets e public.profiles
-- associados exclusivamente ao p_user_id informado.
-- Permissao de execucao restrita exclusivamente a role service_role (usada pela Edge Function delete-account).

create or replace function public.delete_user_account_data(p_user_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_sheets_deleted integer := 0;
  v_profiles_deleted integer := 0;
begin
  if p_user_id is null then
    raise exception 'p_user_id cannot be null';
  end if;

  delete from public.sheets where user_id = p_user_id;
  get diagnostics v_sheets_deleted = row_count;

  delete from public.profiles where id = p_user_id;
  get diagnostics v_profiles_deleted = row_count;

  return jsonb_build_object(
    'sheets_deleted', v_sheets_deleted,
    'profiles_deleted', v_profiles_deleted
  );
end;
$$;

revoke all on function public.delete_user_account_data(uuid) from public, anon, authenticated;
grant execute on function public.delete_user_account_data(uuid) to service_role;
