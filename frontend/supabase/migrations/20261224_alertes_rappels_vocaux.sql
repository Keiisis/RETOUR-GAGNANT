-- ════════════════════════════════════════════════════════════════════════════
--  Alertes précises, rappels automatiques, messages vocaux (24/12/2026)
--
--  1. Chaque alerte porte sa cible (`data`) : l'app ouvre le bon dossier, la
--     bonne facture, le bon message.
--  2. Rappels : rendez-vous la veille et une heure avant, facture à régler.
--     Lancés par la base toutes les 10 minutes (pg_cron), app fermée comprise.
--  3. Messages vocaux : colonnes de `chat_messages` + espace de fichiers PRIVÉ.
--  4. `create_client_notification` et `resolve_client_user_id` étaient appelables
--     par n'importe qui avec la clé publique (créer une alerte chez un client,
--     savoir si une adresse a un compte) : réservées au serveur.
--
--  À coller AVANT la publication du site. Rejouable sans risque.
--  Prérequis : 20260703, 20260704, 20260926. SQL Editor Supabase.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Cible et unicité des alertes ─────────────────────────────────────────
alter table public.notifications add column if not exists data jsonb;
alter table public.notifications add column if not exists cle  text;
-- Un rappel donné ne part qu'une fois par personne (cle nulle : aucune limite).
create unique index if not exists notifications_rappel_unique on public.notifications (user_id, cle);

drop function if exists public.create_client_notification(uuid, text, text, text);
create or replace function public.create_client_notification(
    p_user_id uuid, p_title text, p_body text, p_type text,
    p_data jsonb default null, p_cle text default null
) returns void language plpgsql security definer set search_path = public as $$
begin
    if p_user_id is null then return; end if;
    insert into public.notifications (user_id, title, body, type, is_read, created_at, data, cle)
    values (p_user_id, p_title, p_body, coalesce(p_type, 'general'), false, now(), p_data, p_cle)
    on conflict (user_id, cle) do nothing;
end; $$;

revoke all on function public.create_client_notification(uuid, text, text, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.resolve_client_user_id(uuid, text) from public, anon, authenticated;
grant execute on function public.create_client_notification(uuid, text, text, text, jsonb, text) to service_role;
grant execute on function public.resolve_client_user_id(uuid, text) to service_role;

create or replace function public.tf_notify_dossier_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_label text;
begin
    if NEW.statut is distinct from OLD.statut then
        v_label := case NEW.statut
            when 'reception' then 'Reçu'
            when 'verifie' then 'Vérifié'
            when 'traitement' then 'En traitement'
            when 'en_cours' then 'En cours'
            when 'validation' then 'En validation'
            when 'termine' then 'Terminé'
            when 'annule' then 'Annulé'
            else NEW.statut
        end;
        perform public.create_client_notification(
            public.resolve_client_user_id(NEW.client_id, NEW.client_email),
            'Mise à jour de votre dossier',
            'Votre dossier est maintenant : ' || v_label || '.',
            'dossier',
            jsonb_build_object('dossier_id', NEW.id)
        );
    end if;
    return NEW;
end; $$;

-- Le texte du message est dans l'alerte : le client peut répondre sans ouvrir l'app.
create or replace function public.tf_notify_agent_reply()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_client_id uuid; v_email text; v_texte text;
begin
    if NEW.role = 'agent' and NEW.conversation_id is not null then
        select client_id, email into v_client_id, v_email
        from public.messages where id = NEW.conversation_id;
        v_texte := btrim(regexp_replace(coalesce(NEW.content, ''), '\s+', ' ', 'g'));
        if char_length(v_texte) > 180 then v_texte := rtrim(left(v_texte, 179)) || '…'; end if;
        perform public.create_client_notification(
            public.resolve_client_user_id(v_client_id, v_email),
            'Message de l’équipe RGB',
            coalesce(nullif(v_texte, ''), 'Vous avez reçu une réponse à votre message.'),
            'message',
            jsonb_build_object('conversation_id', NEW.conversation_id, 'message_id', NEW.id)
        );
    end if;
    return NEW;
end; $$;

-- « 10 h 30 », « 9 h »
create or replace function public.rgb_heure_fr(h time)
returns text language sql immutable set search_path = public as $$
    select extract(hour from h)::int || ' h' ||
           case when extract(minute from h) > 0 then ' ' || lpad(extract(minute from h)::int::text, 2, '0') else '' end
$$;

create or replace function public.tf_notify_rdv_confirmed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if NEW.statut is distinct from OLD.statut and NEW.statut in ('confirme', 'confirmed') then
        perform public.create_client_notification(
            public.resolve_client_user_id(NEW.client_id, NEW.client_email),
            'Rendez-vous confirmé',
            case when NEW.date is null then 'Votre rendez-vous est confirmé par notre équipe.'
                 else 'Le ' || to_char(NEW.date::date, 'DD/MM/YYYY')
                      || coalesce(' à ' || public.rgb_heure_fr(NEW.heure::time) || ', heure du Bénin', '') || '.' end,
            'appointment',
            jsonb_build_object('rdv_id', NEW.id)
        );
    end if;
    return NEW;
end; $$;

create or replace function public.tf_dispatch_push()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare v_secret text;
begin
    begin
        select value into v_secret from public.app_secrets where key = 'push_secret';
        if v_secret is null or v_secret = '' or NEW.user_id is null then
            return NEW; -- secret absent, ou alerte de l'équipe (sans destinataire) : pas d'envoi
        end if;
        perform net.http_post(
            url := 'https://www.retourgagnantbenin.bj/api/notifications/push',
            headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
            body := jsonb_build_object('user_id', NEW.user_id, 'title', NEW.title, 'body', NEW.body,
                                       'type', NEW.type, 'id', NEW.id, 'data', NEW.data)
        );
    exception when others then
        null; -- pg_net absent ou erreur : l'alerte reste visible dans l'app
    end;
    return NEW;
end; $$;

-- Un téléphone, un compte : l’alerte contient le texte du message. Quand un autre
-- client se connecte sur le même téléphone, le compte précédent n’y reçoit plus rien.
create or replace function public.tf_jeton_un_seul_compte()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if NEW.push_token is not null then
        update public.client_profiles set push_token = null where push_token = NEW.push_token and id <> NEW.id;
    end if;
    return NEW;
end; $$;
drop trigger if exists trg_jeton_un_seul_compte on public.client_profiles;
create trigger trg_jeton_un_seul_compte after insert or update of push_token on public.client_profiles
    for each row execute function public.tf_jeton_un_seul_compte();

-- ── 2. Rappels automatiques ─────────────────────────────────────────────────
create or replace function public.rgb_envoyer_rappels(p_maintenant timestamptz default now())
returns void language plpgsql security definer set search_path = public as $$
declare
    v_local timestamp := p_maintenant at time zone 'Africa/Porto-Novo';
    v_jour  date := v_local::date;
    r record;
    v_mode text;
    v_quand text;
begin
    -- Rendez-vous confirmés : la veille (entre 24 h et 20 h avant), puis dans la dernière heure.
    for r in
        select d.id, d.motif, d.type, d.date::date as jour, d.heure::time as heure,
               d.date::date + d.heure::time as debut,
               public.resolve_client_user_id(d.client_id, d.client_email) as uid
        from public.rdv_requests d
        where d.statut in ('confirme', 'confirmed') and d.heure is not null
          and d.date::date between v_jour and v_jour + 1
    loop
        v_mode := case r.type when 'visio' then ', en visio' when 'telephone' then ', par téléphone'
                              when 'presentiel' then ', à l’agence' else '' end;
        if r.jour = v_jour + 1 and v_local >= r.debut - interval '24 hours' and v_local < r.debut - interval '20 hours'
           -- Confirmé il y a moins de 3 h : le client vient de recevoir la date.
           and not exists (select 1 from public.notifications n
                           where n.user_id = r.uid and n.title = 'Rendez-vous confirmé'
                             and n.data ->> 'rdv_id' = r.id::text and n.created_at > p_maintenant - interval '3 hours') then
            v_quand := 'veille';
        elsif v_local >= r.debut - interval '60 minutes' and v_local < r.debut - interval '10 minutes' then
            v_quand := 'heure';
        else
            continue;
        end if;
        -- La clé porte la date et l'heure : un rendez-vous déplacé est rappelé à nouveau.
        perform public.create_client_notification(
            r.uid,
            case v_quand when 'veille' then 'Rendez-vous demain à ' else 'Rendez-vous aujourd’hui à ' end || public.rgb_heure_fr(r.heure),
            coalesce(nullif(btrim(r.motif), ''), 'Rendez-vous avec l’équipe RGB') || v_mode || '. Heure du Bénin.',
            'appointment',
            jsonb_build_object('rdv_id', r.id),
            'rdv:' || r.id || ':' || to_char(r.debut, 'YYYYMMDDHH24MI') || ':' || v_quand
        );
    end loop;

    -- Factures : 3 jours avant l'échéance, le jour même, 7 jours après. Jamais la nuit.
    if v_local::time < time '09:00' or v_local::time >= time '19:00' then return; end if;
    for r in
        select f.id, f.numero, f.due_date::date as echeance,
               coalesce(f.due_date::date, f.created_at::date) as base,
               public.resolve_client_user_id(null, f.client_email) as uid
        from public.documents_financiers f
        left join lateral (
            select coalesce(sum(p.montant), 0) as verse, count(*) as nb
            from public.paiements_manuels p where p.document_id = f.id
        ) p on true
        where f.type = 'facture' and f.status in ('envoye', 'accepte', 'en_retard') and f.total > 0
          and coalesce(f.due_date::date, f.created_at::date) between v_jour - 14 and v_jour + 3
          -- Versements enregistrés en FCFA. Parité fixe pour l'euro ; autre devise : silence dès le premier versement.
          and case upper(coalesce(f.currency, 'XOF'))
                  when 'XOF' then f.total > p.verse
                  when 'EUR' then f.total * 655.957 - p.verse >= 1
                  else p.nb = 0 end
    loop
        v_quand := case
            when r.echeance is not null and r.echeance - v_jour between 1 and 3 then 'avant'
            when r.echeance = v_jour then 'jour'
            when v_jour - r.base between 7 and 14 then 'apres'
        end;
        continue when v_quand is null;
        perform public.create_client_notification(
            r.uid,
            case v_quand when 'jour' then 'Facture à régler aujourd’hui' else 'Facture à régler' end,
            'La facture ' || r.numero || case v_quand
                when 'avant' then ' est à régler avant le ' || to_char(r.echeance, 'DD/MM/YYYY') || '.'
                when 'jour' then ' arrive à échéance aujourd’hui.'
                else ' est en attente de règlement.' end,
            'facture',
            jsonb_build_object('document_id', r.id),
            'facture:' || r.id || ':' || to_char(r.base, 'YYYYMMDD') || ':' || v_quand
        );
    end loop;
end; $$;
revoke all on function public.rgb_envoyer_rappels(timestamptz) from public, anon, authenticated;

-- ── 3. Messages vocaux ──────────────────────────────────────────────────────
-- `content` reste rempli (« Message vocal (0:12) ») : lisible partout.
alter table public.chat_messages add column if not exists audio_path     text;
alter table public.chat_messages add column if not exists audio_duree_ms integer;
alter table public.chat_messages add column if not exists audio_onde     smallint[];

alter table public.chat_messages drop constraint if exists chat_messages_audio_valide;
alter table public.chat_messages add constraint chat_messages_audio_valide check (
    audio_path is null or (
        -- Le fichier est rangé dans la conversation du message, jamais ailleurs.
        audio_path ~ ('^' || conversation_id::text || '/[A-Za-z0-9_-]{1,80}\.(m4a|webm|ogg)$')
        and coalesce(audio_duree_ms, 0) between 1 and 600000
        and coalesce(array_length(audio_onde, 1), 0) <= 64
    )
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('messages-vocaux', 'messages-vocaux', false, 6291456,
        array['audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/webm', 'audio/ogg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
                               allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "vocaux_client_lecture" on storage.objects;
drop policy if exists "vocaux_client_depot"   on storage.objects;
drop policy if exists "vocaux_equipe_lecture" on storage.objects;
drop policy if exists "vocaux_equipe_depot"   on storage.objects;

-- Rangement : <conversation>/<fichier>. Le client : ses conversations seulement.
create policy "vocaux_client_lecture" on storage.objects for select to authenticated
    using (bucket_id = 'messages-vocaux' and (storage.foldername(name))[1] in (
        select m.id::text from public.messages m
        where m.client_id = auth.uid() or lower(m.email) = public.rgb_email_session()));
create policy "vocaux_client_depot" on storage.objects for insert to authenticated
    with check (bucket_id = 'messages-vocaux' and (storage.foldername(name))[1] in (
        select m.id::text from public.messages m
        where m.client_id = auth.uid() or lower(m.email) = public.rgb_email_session()));
create policy "vocaux_equipe_lecture" on storage.objects for select to authenticated
    using (bucket_id = 'messages-vocaux' and public.rgb_est_equipe());
create policy "vocaux_equipe_depot" on storage.objects for insert to authenticated
    with check (bucket_id = 'messages-vocaux' and public.rgb_est_equipe());

-- ── 4. Programmation : toutes les 10 minutes ────────────────────────────────
create extension if not exists pg_cron;
select cron.schedule('rgb-rappels', '*/10 * * * *', 'select public.rgb_envoyer_rappels()');
select cron.schedule('rgb-rappels-journal', '17 3 * * *',
    'delete from cron.job_run_details where end_time < now() - interval ''7 days''');

-- ── Contrôle : les cinq lignes doivent afficher « true » ────────────────────
select 'cible des alertes' as controle,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'notifications' and column_name = 'data') as ok
union all select 'rappels programmés', exists (select 1 from cron.job where jobname = 'rgb-rappels' and active)
union all select 'colonnes des vocaux',
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'chat_messages' and column_name = 'audio_path')
union all select 'fichiers vocaux privés', exists (select 1 from storage.buckets where id = 'messages-vocaux' and not public)
union all select 'alertes fermées au public',
       not has_function_privilege('anon', 'public.create_client_notification(uuid, text, text, text, jsonb, text)', 'execute');
