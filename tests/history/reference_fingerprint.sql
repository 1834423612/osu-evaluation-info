set search_path to pg_catalog,waho_history_v2;
select 'source',count(*),encode(sha256(convert_to(string_agg(to_jsonb(s)::text,E'\n' order by doc),'UTF8')),'hex') from source s
union all select 'section',count(*),encode(sha256(convert_to(string_agg(to_jsonb(s)::text,E'\n' order by strm,class_number),'UTF8')),'hex') from section s
union all select 'enrollment',count(*),encode(sha256(convert_to(string_agg(to_jsonb(s)::text,E'\n' order by campus,subject,catalog,strm),'UTF8')),'hex') from enrollment s
order by 1;
select to_regnamespace('osu_catalog') is null as no_catalog, to_regnamespace('osu_eval') is null as no_eval;
