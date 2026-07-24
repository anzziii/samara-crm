-- Keep the most frequently sold 2BHK inventory first everywhere the shared
-- unit sort order is used (calendar, availability check and booking forms).
update public.units
set sort_order = case code
  when '2BH-1' then 1
  when '2BH-2' then 2
  when '1BH-1' then 3
  when '1BH-2' then 4
  when '1BH-3' then 5
  else sort_order
end
where code in ('2BH-1', '2BH-2', '1BH-1', '1BH-2', '1BH-3');
