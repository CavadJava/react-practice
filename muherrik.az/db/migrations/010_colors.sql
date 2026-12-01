-- turbo.az-dakı rəng siyahısı (mövcud olanlara toxunmur)
INSERT INTO colors (name, hex) VALUES
 ('Ağ', '#ffffff'), ('Qara', '#000000'), ('Gümüşü', '#c0c0c0'), ('Boz', '#808080'), ('Yaş Asfalt', '#4b5563'),
 ('Göy', '#1e40af'), ('Mavi', '#3b82f6'), ('Qırmızı', '#dc2626'), ('Tünd qırmızı', '#7f1d1d'), ('Bej', '#d6c6a5'),
 ('Qəhvəyi', '#7c4a24'), ('Yaşıl', '#15803d'), ('Sarı', '#facc15'), ('Narıncı', '#f97316'), ('Bənövşəyi', '#7e22ce'),
 ('Çəhrayı', '#ec4899'), ('Qızılı', '#d4af37')
ON CONFLICT (name) DO NOTHING;
UPDATE colors SET hex = '#4b5563' WHERE name = 'Yaş Asfalt' AND hex IS NULL;
