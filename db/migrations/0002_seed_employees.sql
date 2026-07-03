-- Demo employees so the leave-balance tool has data to work with.
insert into employees (employee_code, name, department, location, hire_date, annual_leave_days, leave_taken, sick_days_taken)
values
  ('EMP-1024', 'Anna Schmidt', 'Battery Engineering', 'Prüm', '2022-03-01', 30, 11, 2),
  ('EMP-2311', 'Lukas Weber', 'Manufacturing', 'Prüm', '2020-09-15', 30, 22, 5),
  ('EMP-3047', 'Priya Nair', 'Software', 'Remote (Trier)', '2023-06-01', 28, 6, 0),
  ('EMP-4188', 'Jonas Becker', 'People Operations', 'Prüm', '2019-01-07', 30, 15.5, 1),
  ('EMP-5926', 'Sofia Rossi', 'Supply Chain', 'Prüm', '2024-02-19', 28, 4, 3)
on conflict (employee_code) do nothing;
