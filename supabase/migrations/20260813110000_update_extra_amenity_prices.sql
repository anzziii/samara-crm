update public.amenities
set charge_amount = case name
  when 'Kitchen' then 1000
  when 'Campfire' then 800
  when 'BBQ' then 500
  else charge_amount
end
where name in ('Kitchen', 'Campfire', 'BBQ')
  and is_extra_charge = true;
