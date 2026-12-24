create or replace function public.next_entity_sid(in_type_name text, in_tid public.tenant.tid%TYPE = public.current_tenant_id())
	returns bigint
	language plpgsql
	volatile
as
$$
declare
	out_next public.entity_schema.sequence%TYPE;
begin
	if in_type_name is null then
		raise exception 'Empty sequence'
			using hint = 'check your table definition';
	end if;

	-- Use the locked row's current counter on conflict, even across transactions.
	insert into public.entity_schema as existing (tid, type_name, display_name, sequence)
	values (in_tid, in_type_name, in_type_name, 1)
	on conflict (tid, type_name) do update
	set sequence = existing.sequence + 1,
	    updated_at = excluded.updated_at
	returning existing.sequence into out_next;

	return out_next;
end;
$$;
