-- Pastel Garden Romance. Keep existing albums and activity settings intact.
INSERT INTO public.events (id, name, event_code, event_date, cover_image, theme, is_active)
VALUES (
  '283f58d1-f6e1-4b9d-b367-1f3c48368ac3',
  'Deo & Romalyn',
  'deo-romalyn-2026',
  '2026-12-23',
  '/images/garden-bench.jpg',
  '{
  "name": "Pastel Garden Romance",
  "tagline": "A day for love. A lifetime together.",
  "ceremonyTime": "9:00 AM",
  "ceremonyLocation": "Luntiang Oasis Function Hall",
  "receptionTime": "11:00 AM",
  "receptionLocation": "Luntiang Oasis Farm and Resort",
  "colors": {
    "background": "#FFF9F2",
    "paper": "#FCFAF5",
    "primary": "#35483C",
    "secondary": "#A8BBA3",
    "accent": "#79866E",
    "action": "#52674E",
    "blush": "#F4D6D6",
    "body": "#65695E",
    "border": "#D8D9CC"
  },
  "coupleNames": "Deo & Romalyn"
}'::jsonb,
  true
)
ON CONFLICT (event_code) DO UPDATE SET
  name = EXCLUDED.name,
  event_date = EXCLUDED.event_date,
  cover_image = EXCLUDED.cover_image,
  theme = EXCLUDED.theme;
