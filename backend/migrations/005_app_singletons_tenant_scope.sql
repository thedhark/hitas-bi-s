alter table app_singletons add column if not exists tenant_id text;

create temp table app_singletons_scoped as
with tenant_singleton_keys(key_name) as (
  values
    ('subscription'),
    ('hospitalConfig'),
    ('globalPermissions'),
    ('staffDocuments'),
    ('patientDocuments'),
    ('salaryStructures'),
    ('surgeryTemplateMeta'),
    ('labTemplateMeta')
),
normalized as (
  select
    case
      when legacy.key = tenant_singleton_keys.key_name then 'TNT-DEFAULT'
      when position(':' in legacy.key) > 0
        and split_part(legacy.key, ':', 2) = tenant_singleton_keys.key_name
      then coalesce(nullif(split_part(legacy.key, ':', 1), ''), 'TNT-DEFAULT')
      else 'GLOBAL'
    end as tenant_id,
    case
      when position(':' in legacy.key) > 0
        and split_part(legacy.key, ':', 2) = tenant_singleton_keys.key_name
      then tenant_singleton_keys.key_name
      else legacy.key
    end as key,
    legacy.payload,
    legacy.updated_at,
    row_number() over (
      partition by
        case
          when legacy.key = tenant_singleton_keys.key_name then 'TNT-DEFAULT'
          when position(':' in legacy.key) > 0
            and split_part(legacy.key, ':', 2) = tenant_singleton_keys.key_name
          then coalesce(nullif(split_part(legacy.key, ':', 1), ''), 'TNT-DEFAULT')
          else 'GLOBAL'
        end,
        case
          when position(':' in legacy.key) > 0
            and split_part(legacy.key, ':', 2) = tenant_singleton_keys.key_name
          then tenant_singleton_keys.key_name
          else legacy.key
        end
      order by legacy.updated_at desc
    ) as row_num
  from app_singletons legacy
  left join tenant_singleton_keys
    on legacy.key = tenant_singleton_keys.key_name
    or (
      position(':' in legacy.key) > 0
      and split_part(legacy.key, ':', 2) = tenant_singleton_keys.key_name
    )
)
select tenant_id, key, payload, updated_at
from normalized
where row_num = 1;

delete from app_singletons;
alter table app_singletons drop constraint if exists app_singletons_pkey;

insert into app_singletons (tenant_id, key, payload, updated_at)
select tenant_id, key, payload, updated_at
from app_singletons_scoped;

drop table app_singletons_scoped;

alter table app_singletons alter column tenant_id set default 'GLOBAL';
alter table app_singletons alter column tenant_id set not null;
alter table app_singletons add constraint app_singletons_pkey primary key (tenant_id, key);
create index if not exists idx_app_singletons_tenant_key on app_singletons (tenant_id, key);
