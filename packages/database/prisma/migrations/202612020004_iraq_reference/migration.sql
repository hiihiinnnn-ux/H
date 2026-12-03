-- Iraq Central Statistics Office via UN OCHA HDX. Halabja uses the Iraqi Gazette.
-- See docs/government/iraq-geography.md for attribution and temporal coverage.
BEGIN;
INSERT INTO governorates (id, name_ar, name_en, source_uri, verified_at) VALUES
  ('IQG01', 'الانبار', 'Al-Anbar', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG02', 'البصرة', 'Al-Basrah', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG03', 'المثنى', 'Al-Muthanna', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG04', 'النجف', 'Al-Najaf', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG05', 'القادسية', 'Al-Qadissiya', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG06', 'السليمانية', 'Al-Sulaymaniyah', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG07', 'بابل', 'Babil', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG08', 'بغداد', 'Baghdad', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG09', 'دهوك', 'Duhok', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG10', 'ديالى', 'Diyala', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG11', 'اربيل', 'Erbil', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG12', 'كربلاء', 'Kerbala', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG13', 'كركوك', 'Kirkuk', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG14', 'ميسان', 'Maysan', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG15', 'نينوى', 'Ninewa', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG16', 'صلاح الدين', 'Salah Al-Din', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG17', 'ذي قار', 'Thi Qar', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('IQG18', 'واسط', 'Wassit', 'https://data.humdata.org/dataset/cod-ab-irq', '2026-12-02T00:00:00Z'),
  ('darb-halabja', 'حلبجة', 'Halabja', 'https://moj.gov.iq/view.9251/', '2026-12-02T00:00:00Z')
ON CONFLICT (id) DO NOTHING;
COMMIT;
