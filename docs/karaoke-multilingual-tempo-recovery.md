# Dört dil için kısa ve hızlı kelime kontrolü

Türkçe, Azerbaycanca, İngilizce ve Kurmancî otomatik kurtarma aşamasına,
yalnızca çözülemeyen kısa/hızlı satırlar için perdeyi koruyan 0,8 ve 0,65
hızında ek ölçüm eklendi. Bu bir dil veya söz değiştirme işlemi değildir.

## Zaman ve doğrulama kuralları

- Her klip önceki/sonraki satırın gerçek sınırları içinde kalır; 0/0 kelimeler
  sınır kabul edilmez. En çok 8 saniye özgün ses işlenir.
- Ölçülen zamanlar örnek sayılarının gerçek oranıyla özgün kayda döner.
  Uzun ses dosyası bütünüyle yavaşlatılmaz; geçici klipler silinir.
- Aynı modelin farklı hızları, kanalları ve bağlamları bağımsız model sayılmaz.
- Yavaşlatılmış ölçümlerle otomatik onay için en az iki modelin mevcut uzlaşma
  kurallarına ek olarak özgün hızda yakın bir CTC sınır tanığı gerekir.
- Sessiz/geçersiz ses onaylanmaz; iptal isteği yayılır; kilitli ve elle
  zamanlanmış veriler değiştirilmez. Eski revizyon koruması geçerlidir.
- Denemeler sonludur. Skoru yükseltmek amacıyla uyarı eşiği düşürülmez veya
  model olasılığı 1,0 yapılmaz. CTC olasılığı kalibre edilmiş doğruluk yüzdesi değildir.

Azerbaycanca ana model aynı kalır. Kurulu Türkçe CV7/CV8 modelleri ve Türkçe
MMS adaptörü yardımcı kanıt sağlar. Aynı MMS ailesindeki adaptörler ikinci
bağımsız model sayılmaz; model indirme zorunluluğu eklenmedi.

## Ölçümler ve kapsam

- İlgili 164 birim/API regresyon testi geçti. Dört model dili için özgün
  zamana dönüş, komşu satır sınırları, geçici dosya temizliği; ayrıca aynı
  modelin iki hızla iki oy sayılmaması, sessizlik ve iptal testleri var.
- Mevcut Azerbaycanca kayıtta 6 dinleme uyarısı 5'e indi; eksik süre 0,
  video zamanlama hatası 0. Sonuç revizyon karşılaştırmasıyla kaydedildi.
  Beş düşük güvenli kelimenin uyarısı kaldırılmadı.
- Sabit İngilizce insan referansında, aynı 13 kelime, aynı cümle pencereleri
  ve 80 ms başlangıç/bitiş toleransında 10/13 -> 10/13. Bu testte doğruluk
  artışı veya %100 başarı iddiası yok.
- Diğer gerçek kayıtların kontrollü 40 ms bozma testleri ayrı raporlanır.
  Makine zamanlarından üretilen bu kontroller insan doğruluğu benchmarkı değildir.

Raporlar: `karaoke-tempo-azerbaijani-validation.json`,
`karaoke-tempo-recovery-human-benchmark.json`,
`karaoke-tempo-recording-regressions.json`.

## Araştırma

- [CTC Forced Alignment API — PyTorch](https://docs.pytorch.org/audio/stable/tutorials/ctc_forced_alignment_api_tutorial.html):
  verilen metin ile sesin uyuşmaması mevcut kelimeleri de yanlış yere kaydırabilir.
- [Huang vd., 2024](https://arxiv.org/abs/2406.02560): sivri CTC dağılımları
  özellikle bitiş sınırlarını yanıltabilir; raporlanan iyileşmeler sınırlı veri
  kümelerindeki hata azalmasıdır, tüm şarkılar için doğruluk garantisi değildir.
- [Teytaut ve Roebel, 2021](https://www.isca-archive.org/interspeech_2021/teytaut21_interspeech.html):
  şarkıya özel fonetik hizalama farklı bir modelleme problemidir; yayınlanan
  ortalama hatalar bile sıfır değildir. Mevcut konuşma modelinin olasılığını
  şarkı doğruluğu yüzdesi olarak sunmamak gerekir.

Perde koruyan tempo denemesi burada test edilen mühendislik yaklaşımıdır;
bu yayınların dört dilde garanti verdiği veya bu yöntemi doğrudan doğruladığı
iddia edilmez. Türkçe, Azerbaycanca ve Kurmancî için kapsamlı bağımsız insan
etiketli şarkı testleri olmadan diller arası %100 doğruluk söylenemez.
