# Şarkı sözü kaynakları

## Smart Lyrics Pro

Stüdyoda sanatçı ve başlığı kontrol edip **Bul, doğrula ve bağla** seçeneğini kullanın. Bu işlem
yalnızca ayrı vokal ve enstrüman dosyalarıyla çalışır. Dış kaynaklara arama metni gider.
Vokal yerelde işlenir. Mevcut elle bağlanmış veya kilitli satırlar topluca değiştirilmez.

Her kaynaktan uygun bir sürüm seçilir. Sıralama için tek bir Whisper çözümlemesi paylaşılır.
Eşleşme puanı, sırasını koruyan ortak kelime sayısının F2 ölçüsüdür.
100 üzerinden puan = 500 × eşleşen / (kaynak kelimeleri + 4 × vokalde tanınan kelimeler).
Bu değer zamanlama doğruluğunu ölçmez. Tekrarlar korunur. İki satır arasındaki boşluk
başka bir kaynaktaki tam satırlarla ve yüksek güvenli vokal kelimeleriyle örtüşüyorsa doldurulur.
Yalnızca kazanan sürüm, mevcut CTC, tekrar, ara müzik ve dinleme denetimlerinden geçer.
Bu son denetimlerde belirsiz bölümler için ek model çalıştırılabilir.

## Kaynaklar

Katalogda 23 kaynak tanımlı. Yeni 18 kaynak için `catalog_web.py` arama ve metin ayrıştırma kurallarını içerir.

- Türkçe ve bölgesel arşivler: Şarkı Sözüm, Şarkı Sözleri Web, Lyrics.com.tr, Türkü Seli, Kürtçe Şarkı Sözü, Türkü Dostları ve Nazlım.
- Diğer arşivler: Наизусть, Karaoke-Lyrics.net, LyricsKid, SongMeanings, SongLyrics, LyricsMode, Tekstowo, Lyrics Mania, Paroles.net, Lyrics.az ve Lyrics.ovh.

Yeni kaynaklar ilk sonuç sayfasında aranır. Arama terimi harici sitelere gönderilir. Arayüzde kaynak seçimi dönen sonuçları filtreler. Bir kaynağın sonuç vermesi, her şarkının metninin erişilebilir olduğu anlamına gelmez. Yazım farkları ve sanatçı adları sonuçları etkileyebilir. Lyrics.ovh öneri ve metin servislerinin kapsamı farklıdır.

Yeni kaynaklarda arama başına 10 saniyelik üst sınır, 3 MB yanıt sınırı ve sabit HTTPS alan adı/yol kontrolü uygulanır. Yönlendirmeler izlenmez. Canlı denemelerde İstanbul, Dayê, Калинка ve Amazing Grace gibi sorgular kullanıldı. Çevrimdışı kontroller için `env/python.exe -m unittest tests.test_catalog_web tests.test_lyrics_catalog tests.test_musixmatch_web`.

Bu paket, kullanıcının `Desktop/lyric` projesindeki `providers.py` ve LyricsTranslate ayrıştırıcısından uyarlanmıştır. Asıl proje değiştirilmez; uygulama bu klasörün başka bir bilgisayarda bulunmasına ihtiyaç duymaz.

UVR'nin mevcut sunucusu `/api/lyrics/catalog/search` ve `/api/lyrics/catalog/lyrics` adreslerini sunar. Ayrı sunucu, port veya başlatma betiği yoktur. Arama ve söz getirme kayıtları değiştirmez; kullanıcı seçtiği metni inceleyip mevcut senkronlama akışını başlatır.

- LyricsTranslate: orijinal söz bölümü; çeviriler alınmaz.
- LRCLIB: düz metin sözler. Kaynak zamanları farklı kayda ait olabileceği için otomatik uygulanmaz.
- Genius: halka açık arama ve söz bölümü.
- LyricFind: arama sonuçları; söz API erişimi kısıtlıysa sonuç tıklanarak aynı şarkı ve sanatçı diğer kaynaklarda aranır. `viewable` alanı söz API'si izni anlamına gelmez.
- Musixmatch: API anahtarı olmadan, sanatçı ve şarkı adından halka açık şarkı sayfası bulunur. Sözler HTML içindeki `__NEXT_DATA__` JSON verisinden alınır. Kaynak engelleri veya CAPTCHA aşılmaz; sayfa yapısı değişirse kaynak hatası gösterilir.

Her arama kaynağı en fazla 22 saniye beklenir, söz getirme toplam 25 saniyeyle sınırlıdır. Hatalar kaynak bazında gösterilir; kullanıcı her zaman elle söz yapıştırabilir. Dış kaynakların HTML veya erişim kurallarındaki değişiklikler ayrıştırıcı güncellemesi gerektirebilir. Anahtarlar yanıtlara eklenmez. Sözlerdeki satırlar ve kıta boşlukları korunur.

Bağımlılıklar ana `requirements.txt` üzerinden `setup.bat` ile kurulur. Kontroller: `env/python.exe -m unittest discover -s tests -p test_lyrics_catalog.py`.

Musixmatch araması 10 Ekim 2026 tarihinde gerçek tarayıcı araması ve ağ trafiğiyle incelendi. `/search?query=...` ekranı, dağıtıma bağlı `/_next/data/<buildId>/en/search.json?query=...` yanıtını kullanıyor; yakalanan HTTP 200 yanıtında `data.openSearch.error = __COM_RESPONSE_408__` vardı, şarkı sonuçları yoktu. Sonraki arama giriş ekranına yönlendirildi. Arama JavaScript'i ayrıca `community/opensearch/tracks` yolunu tanımlıyor; doğrudan anonim istekte bu yol geçerli sonuç sağlamadı. Bu uçlar çalışan, anahtarsız arama API'si olarak kullanılmıyor ve dağıtım kimliği sabitlenmiyor. Erişilebilir şarkı sayfasındaki JSON yöntemi ayrı olarak çalışır. Sanatçı boş bırakıldığında diğer kaynaklardaki tam başlık eşleşmesinden sanatçı bulunarak bu sayfa denenir.
