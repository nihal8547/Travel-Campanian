-- Sign-up asks for name + mobile (Nihal, 2026-12-08). Mobile is stored in E.164 form (+97455123456), one account per number.
alter table profiles add column if not exists phone text check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$');
create unique index if not exists profiles_phone_key on profiles (phone) where phone is not null;
