-- ============================================================
-- Journal de la généalogie : il bloquait toute écriture sur un arbre.
--
-- fn_audit_genealogy lisait `new.tree_id` / `old.tree_id`, colonne que la
-- table `trees` n'a pas. PostgreSQL vérifie toute l'expression, même la
-- branche non suivie du CASE : créer, renommer, relier ou supprimer un arbre
-- échouait avec « record "new" has no field "tree_id" » (42703), et la
-- suppression du compte de son propriétaire aussi.
--
-- On lit donc l'identifiant dans la ligne convertie en JSON. Rien d'autre ne
-- change : mêmes déclencheurs, mêmes colonnes, aucune donnée modifiée.
-- Peut être rejoué sans risque.
-- ============================================================
create or replace function public.fn_audit_genealogy()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor uuid := auth.uid();
    v_email text;
    v_before jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
    v_after jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
    v_ligne jsonb := coalesce(v_after, v_before);
    v_diff jsonb;
begin
    if v_actor is not null then
        select email into v_email from auth.users where id = v_actor;
    end if;

    if tg_op = 'UPDATE' then
        select coalesce(jsonb_object_agg(key, jsonb_build_object('old', v_before -> key, 'new', v_after -> key)), '{}'::jsonb)
        into v_diff
        from jsonb_object_keys(v_after) as key
        where (v_before -> key) is distinct from (v_after -> key);
    end if;

    insert into public.genealogy_audit_log
        (table_name, record_id, tree_id, action, actor_id, actor_email, before_data, after_data, diff)
    values
        (tg_table_name,
         (v_ligne ->> 'id')::uuid,
         (v_ligne ->> case when tg_table_name = 'trees' then 'id' else 'tree_id' end)::uuid,
         tg_op, v_actor, v_email, v_before, v_after, v_diff);

    return coalesce(new, old);
end;
$$;
