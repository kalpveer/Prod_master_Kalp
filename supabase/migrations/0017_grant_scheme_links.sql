-- Point grant catalog rows at current official pages. Safe to run more than once.

update public.grant_schemes
set href = 'https://nidhi-prayas.org/', updated_at = now()
where id = 'prayas';

update public.grant_schemes
set href = 'https://www.birac.nic.in/', updated_at = now()
where id = 'big';

update public.grant_schemes
set href = 'https://www.ssipgujarat.in/', updated_at = now()
where id = 'ssip';
