# Musicy

تطبيق أندرويد لتشغيل الأغاني اللي على الجهاز والراديو، بواجهة عربية من اليمين للشمال، وبيشتغل من غير سيرفر ومن غير حساب.

## إزاي تبني الـ APK
1. ارفع كل الملفات اللي في الملف المضغوط على **مستودع فاضي** في GitHub، وخلي فولدر `.github` معاهم.
2. GitHub Actions هيبدأ البناء لوحده مع كل رفع، ولو عايز تشغّله بنفسك: **Actions ← Build APK ← Run workflow**.
3. لما البناء يخلص، هتلاقي الـ APK في صفحة **Releases** باسم `Musicy-1.N.apk`، وكمان في **Artifacts** جوه صفحة البناء.

> ملف التوقيع موجود في `keystore/musicy.jks`، فكل نسخة جديدة بتتثبت فوق القديمة من غير ما تمسحها.

## هيكل المشروع
- `app/src/main/java/com/musicy/app/` — الجزء الأصلي في أندرويد:
  - `MainActivity` — الواجهة (WebView).
  - `PlaybackService` — التشغيل في الخلفية وعلى شاشة القفل، باستخدام Media3 ExoPlayer وMediaSession.
  - `Library` — قراءة مكتبة الأغاني من الجهاز.
  - `ArtHandler` — أغلفة الألبومات.
  - `Widgets` — الويدجت بمقاسي 2×2 و4×1.
- `app/src/main/assets/www/` — الواجهة نفسها (HTML/CSS/JS).
- خط IBM Plex Sans Arabic بيتحمّل وقت البناء جوه GitHub Actions وبيتحزم جوه التطبيق.
