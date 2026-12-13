# Tekrar seçimi ve bitiş uzlaşması düzeltmeleri

## Koda eklenen düzeltmeler

`karaoke_phrase_audit.consensus` artık model/kanal oylarını zaman kümelerinin
içinde tekilleştirir. Önceden tüm adayları baştan tekilleştirmek, bir modelin
biraz daha yüksek puanlı yanlış tekrarını tutup iki modelin gerçekten
uzlaştığı doğru tekrarı silebiliyordu. Zamana göre arama hem başlangıç hem
bitiş için sınırlı dikdörtgenler kullanır; üstel altküme araması kaldırıldı.

Öncelik bağımsız model sayısındadır. Tek modelin çok sayıda ses görünümü,
daha fazla bağımsız modelin aynı zamandaki uzlaşmasını baskılayamaz. Eşit
destekli çelişki kontrolü artık bitişi de karşılaştırır: aynı başlangıç ve
farklı bitişler otomatik onaylanmaz.

Bir kelimenin zamanı değiştiğinde önceki hece/kelime içi zaman haritaları ve
referansları birlikte temizlenir. Denetim durumu yeni ölçüme göre güncellenir;
eski uyuşmazlık durumu ayrıca korunur. Ham olasılıklar yükseltilmez.

Bu düzeltmeler Türkçe, Azerbaycanca, İngilizce ve Kurmancî tarafından kullanılan
ortak denetim yolundadır. Manuel ve kilitli zamanlar ile kayıt revizyonu
koruması devam eder. Bu çalışmada kullanıcı şarkıları yeniden kaydedilmedi.

## Araştırmada reddedilen değişiklikler

Aynı üç İngilizce şarkı, aynı insan etiketleri, aynı cümle pencereleri,
başlangıç ve bitişte aynı 80 ms tolerans ile 280 kelime karşılaştırıldı:

| Yöntem | Tolerans içinde kelime |
| --- | ---: |
| Mevcut LV60 | 157/280 |
| Blank cezası 1 | 155/280 |
| Blank cezası 2 | 154/280 |
| Blank cezası 3 | 151/280 |
| TorchAudio MMS_FA | 129/280 |

Bu iki araştırma yönü üretime alınmadı. Ham CTC skorlarını değiştirmeden
hesaplamak için ceza deneyinde yolun puanı özgün log-olasılıklardan toplandı.
Deneyler insan referanslarını veya toleransı değiştirmedi. MMS_FA resmi
TorchAudio kaynağından indirildi; ağırlıklar Git'e eklenmez.

176 ilgili birim/API regresyon testi geçti. Yeni testler farklı bitişlerdeki
sahte uzlaşmayı, doğru ortak tekrarın korunmasını, bağımsız model sayısının
önceliğini ve eski iç zaman haritalarının geçersizleştirilmesini kapsar.
Başarılı birim testleri tüm şarkılarda %100 zamanlama doğruluğu anlamına gelmez.

Ölçümler: `karaoke-ctc-decoder-research-validation.json` ve
`karaoke-consensus-recovery-human-benchmark.json`.

Kaynaklar:
- [TorchAudio çok dilli hizalama](https://docs.pytorch.org/audio/2.4.0/tutorials/forced_alignment_for_multilingual_data_tutorial.html)
- [Resmi MMS_FA model tanımı](https://github.com/pytorch/audio/blob/main/src/torchaudio/pipelines/_wav2vec2/impl.py)
- [CTC etiket öncülleri araştırması](https://arxiv.org/abs/2406.02560)

Blank cezası deneyi yayınlanan eğitim yönteminin uygulanması değildir;
ayrı bir çıkarım deneyi olarak raporlanır. Konuşma üzerinde eğitilmiş yeni
bir modelin şarkı hizalamasını mutlaka iyileştirdiği varsayılmamıştır.
