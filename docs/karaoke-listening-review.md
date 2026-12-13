# Dinleyerek kontrol ve koruma

Senkron ekranındaki **Dinleme kontrolü** veya uyarı çubuğundaki **Dinleyerek
kontrol et** düğmesi belirsiz kelimeleri sırayla açar.

1. Kelime ve çevresindeki kısa ses normal, 0,75 veya 0,5 hızda dinlenir.
   Yavaş dinlemede ses perdesi korunur.
2. Başlangıç ve bitiş saniyeleri düzeltilebilir. Zamanlar değişince tekrar
   dinlemek gerekir. Süresi eksik kelime için önce satırın sesi dinlenebilir;
   geçerli kelime sınırı verilmeden onay açılamaz.
3. Aynı kelimenin başka bir bağlı tekrarı varsa **Diğer tekrarını dinle** ile
   karşılaştırılır. Bu işlem mevcut kelimeyi onaylamaz; kendi bölümü ayrıca
   dinlenmelidir. Diğer tekrarın insan tarafından doğrulandığı varsayılmaz.
4. Ses parçası tamamlandıktan sonra **Dinledim, doğru · Onayla ve koru** açılır.
   Yarıda durdurma, ses hatası, değişen sözler veya değişen süreler onay vermez.
5. Onaylı kelime mevcut manuel zaman korumasına katılır. Bir satırın tüm
   kelimeleri elle onaylandığında satır kilitlenir. Kilit mevcut satır
   düzenleyicisinden açılabilir; mevcut geri alma ve revizyon koruması kullanılır.

Dinlemeden bütün uyarıları kaldıran **Tümünü onayla** düğmesi bu akışla
değiştirildi. Çakışan süre, geçersiz zaman, kilitli satır, metin/kelime
uyuşmazlığı ve eski düzenleme görüntüsü onaylanmaz. İç zaman haritaları,
kelime sınırı değiştiğinde temizlenir. Ana oynatıcıya dönmek kontrol sesini
kapatır; iki bağımsız oynatım üst üste bırakılmaz.

Bu özellik model eğitmez. Çoklu model ölçümü, orijinal/vokal kaynakların
karşılaştırılması ve hızlı kelimelerin perde koruyan yeniden ölçümü mevcut
otomatik akışta kalır. Son belirsiz yerlerde şarkının kendi tekrarları ve
kullanıcının dinleme kararı kullanılır. Bir ses parçasının tarayıcıda bitmesi,
kullanıcının dikkatini veya evrensel doğruluğu ispatlamaz; onay kullanıcının
açık kararıdır. Ham model puanları artırılmaz.

## Doğrulama

- 21 frontend CJS test dosyası ve TypeScript kontrolü geçti.
- Chromium'da gerçek HTML ses oynatımıyla: bitmeden onay yok, yarıda durdurma,
  süre değiştirme, kaynak satırını değiştirme, 0,75/0,5 hız, başka tekrarı
  dinlemenin mevcut kelimeyi onaylamaması ve onay sonrası manuel koruma/satır
  kilidi doğrulandı. Tarayıcı hatası yok.
- Onay fonksiyonu testleri eski görüntü, komşu çakışması, eksik süre, metin
  uyuşmazlığı, eski iç zaman haritaları, kilitli satır ve değişmez geçmişi kapsar.
- Tarayıcı testi sentetik ses ve ayrı yerel test sayfası kullanır; gerçek
  kullanıcı kayıtları test tarafından değiştirilmez.

Makine tarafından okunabilen rapor: `karaoke-listening-review-browser-validation.json`.
