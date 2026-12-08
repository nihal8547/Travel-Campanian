-- Public bucket for AI illustrations (read-only to the public; writes via service role only)
insert into storage.buckets (id, name, public) values ('media', 'media', true) on conflict (id) do nothing;

-- Areas for the manual-location fallback (approximate centres)
insert into public.areas (name_en, name_ar, location) values
  ('West Bay', 'الخليج الغربي', 'POINT(51.5310 25.3240)'),
  ('Al Sadd', 'السد', 'POINT(51.4930 25.2850)'),
  ('Bin Mahmoud', 'بن محمود', 'POINT(51.5180 25.2860)'),
  ('Al Mansoura', 'المنصورة', 'POINT(51.5290 25.2690)'),
  ('Najma', 'نجمة', 'POINT(51.5480 25.2700)'),
  ('Old Airport', 'المطار القديم', 'POINT(51.5560 25.2510)'),
  ('Al Muntazah', 'المنتزه', 'POINT(51.5180 25.2700)'),
  ('Fereej Bin Omran', 'فريج بن عمران', 'POINT(51.4980 25.3120)'),
  ('The Pearl', 'اللؤلؤة', 'POINT(51.5510 25.3700)'),
  ('Lusail', 'لوسيل', 'POINT(51.5100 25.4200)'),
  ('Al Rayyan', 'الريان', 'POINT(51.4240 25.2920)'),
  ('Al Gharrafa', 'الغرافة', 'POINT(51.4500 25.3380)'),
  ('Al Wakrah', 'الوكرة', 'POINT(51.6030 25.1710)'),
  ('Al Khor', 'الخور', 'POINT(51.4960 25.6840)'),
  ('Industrial Area', 'المنطقة الصناعية', 'POINT(51.4300 25.2000)'),
  ('Mesaieed', 'مسيعيد', 'POINT(51.5470 24.9900)')
on conflict do nothing;
