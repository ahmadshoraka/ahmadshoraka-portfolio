# فایل‌های سرور

این پوشه نسخه مرجع تنظیمات VPS است. هیچ‌کدام با merge خودکار نصب نمی‌شوند. دستورها را با `root` و از پوشه `vorood/deploy` نسخه‌ای که نصب می‌کنید اجرا کنید.

| فایل | جای نصب |
| --- | --- |
| `vorood-autodeploy` و `vorood-local-backup` | `/usr/local/sbin/` (0755) |
| `systemd/*` | `/etc/systemd/system/` |
| `nginx/vorood-proxy.conf` | `/etc/nginx/snippets/vorood-proxy.conf` |
| `nginx/vorood-http.conf`، `nginx/vorood-ip-https.conf` یا `nginx/vorood-https.conf` | `/etc/nginx/sites-available/vorood` |
| `postgres/vorood.conf` | `/etc/postgresql/<version>/main/conf.d/vorood.conf` |
| `vorood.env.example` | `/etc/vorood/vorood.env` (0640، `root:vorood`) |

## ۱. استقرار تازه (بدون دامنه هم می‌شود)

ترتیب مهم است: سرویس تازه از `/opt/vorood/current` اجرا می‌شود و این پوشه را اولین استقرار می‌سازد.

```bash
systemctl stop vorood-autodeploy.timer
cp -a /usr/local/sbin/vorood-autodeploy /root/vorood-autodeploy.old
cp -a /etc/systemd/system/vorood.service /root/vorood.service.old
install -m 0755 vorood-autodeploy /usr/local/sbin/vorood-autodeploy
install -d -m 0755 /opt/vorood
vorood-autodeploy                      # می‌سازد؛ سایت هنوز از پوشه قبلی بالاست
install -m 0644 systemd/vorood.service systemd/vorood-autodeploy.* /etc/systemd/system/
systemctl daemon-reload
systemctl restart vorood.service
curl -fsS http://127.0.0.1:3000/api/health
systemctl start vorood-autodeploy.timer
```

اگر سایت بالا نیامد، دو فایل `.old` را برگردانید، `daemon-reload` و restart کنید.

رفتار اسکریپت:

- هر نسخه در `/opt/vorood/releases` جدا ساخته می‌شود و نسخه قبلی تا آماده‌شدن آن روشن است.
- استقرار ناموفق بعد از ۵، ۱۰، ۲۰، ۴۰ و سپس هر ۶۰ دقیقه دوباره امتحان می‌شود. commit تازه یا `vorood-autodeploy --force` منتظر نمی‌ماند.
- اگر نسخه تازه جواب ندهد، نسخه قبلی برمی‌گردد.
- اگر حساب روشن باشد و migration تازه‌ای باشد، اول بکاپ گرفته می‌شود. خطای هرکدام استقرار را متوقف می‌کند.
- نسخه قبلی بعد از migration هم باید کار کند. پس migration فقط اضافه می‌کند و چیزی را حذف یا عوض نمی‌کند.

وضعیت: `journalctl -u vorood-autodeploy -n 50` و `readlink /opt/vorood/current`.

## ۲. دیتابیس و تنظیمات

```bash
install -d -m 0750 -o root -g vorood /etc/vorood
install -m 0640 -o root -g vorood vorood.env.example /etc/vorood/vorood.env   # مقدارها را عوض کنید
install -d -m 0700 -o vorood -g vorood /var/backups/vorood
```

نقش `vorood` در PostgreSQL مالک دیتابیس `vorood` است و superuser نیست. دیتابیس فقط روی `localhost` گوش می‌دهد.

## ۳. بکاپ

### ساده، فقط روی همین سرور (الان این نصب است)

```bash
install -m 0755 vorood-local-backup /usr/local/sbin/
install -m 0644 systemd/vorood-local-backup.* /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now vorood-local-backup.timer
```

هر شب ساعت ۳:۳۰ تهران و پیش از هر migration یک dump در `/var/backups/vorood-local` می‌نویسد که فقط root می‌خواند. ۷ نسخه روزانه و ۳ نسخه پیش از migration می‌ماند. رمز ندارد و جای دیگری کپی نمی‌شود، پس **اگر سرور از دست برود داده‌ها هم از دست می‌رود.**

آزمون بازگردانی در یک دیتابیس موقت:

```bash
cd / && f=$(ls -t /var/backups/vorood-local/*.dump | head -1)
runuser -u postgres -- createdb -O vorood vorood_restore_test
runuser -u postgres -- pg_restore --exit-on-error --no-owner --role=vorood -d vorood_restore_test < "$f"
runuser -u postgres -- psql -d vorood_restore_test -c 'SELECT count(*) FROM users'
runuser -u postgres -- dropdb vorood_restore_test
```

برای بازگردانی واقعی، برنامه و تایمر استقرار را متوقف کنید، دیتابیس `vorood` را به نام دیگری ببرید و همین کار را با یک دیتابیس خالی به نام `vorood` بکنید. پیش از روشن‌کردن برنامه `UPDATE users SET data_epoch = gen_random_uuid()` را اجرا کنید تا دستگاه‌ها داده جاافتاده را دوباره بفرستند.

### رمزشده، با کپی بیرون از سرور

وقتی `/etc/vorood/backup-key.asc` باشد، بکاپِ پیش از migration هم رمزشده گرفته می‌شود. بعد از راه‌افتادن این روش، تایمر ساده را خاموش کنید.

کلید را روی کامپیوتر خودتان بسازید. کلید خصوصی هیچ‌وقت روی سرور نرود و دو نسخه از آن نگه دارید؛ بدون آن هیچ بکاپی باز نمی‌شود.

```bash
gpg --quick-generate-key vorood-backup future-default default never
gpg --armor --export vorood-backup > backup-key.asc    # فقط همین به /etc/vorood/backup-key.asc برود (0644)
```

```bash
install -m 0644 systemd/vorood-backup.* /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now vorood-backup.timer
```

- هر شب ساعت ۳:۳۰ تهران اجرا می‌شود و هم‌زمان با build نیست. تا وقتی حساب خاموش است کاری نمی‌کند.
- ۷ بکاپ روزانه، ۳ هفتگی و ۳ بکاپِ پیش از migration می‌ماند و هیچ‌کدام از ۲۹ روز قدیمی‌تر نمی‌شود. پاک‌کردن فقط بعد از بکاپ موفق است، پس اگر بکاپ‌ها خراب شد زود درستش کنید؛ صفحه حریم خصوصی قول ۳۰ روز می‌دهد.
- برای کپی بیرون از سرور، برنامه اجرایی `/etc/vorood/copy-backup` را بسازید. دو فایل را به‌عنوان ورودی می‌گیرد و با کاربر `vorood` اجرا می‌شود. نسخه‌های آنجا هم باید تا ۳۰ روز پاک شوند. تا وقتی این برنامه نیست، بکاپ فقط روی همین سرور است.
- خطای بکاپ خبر نمی‌دهد. فعلاً با `systemctl status vorood-backup` نگاه کنید.

آزمون بازگردانی، ماهی یک‌بار، روی کامپیوتری که کلید خصوصی دارد. فایل `.json` کنار بکاپ هم لازم است و نسخه PostgreSQL آن کامپیوتر باید با سرور یکی باشد:

```bash
TEST_DATABASE_URL=postgres://… node scripts/db/restore-backup.mjs vorood-daily-….dump.gpg
```

این دستور در دیتابیس موقت بازمی‌گرداند، تعداد ردیف‌ها را مقایسه و دیتابیس موقت را پاک می‌کند. بازگردانی واقعی به دیتابیس خالی با `DATABASE_URL=… node scripts/db/restore-backup.mjs فایل --for-real` است. از همان کامپیوتر با تونل SSH وصل شوید تا کلید به سرور نرود. حساب‌هایی که بعد از آن بکاپ حذف شده‌اند برمی‌گردند و باید دوباره حذف شوند.

## ۴. HTTPS

### تا وقتی دامنه نیست: گواهی برای خود IP

گواهی Let's Encrypt برای IP فقط با پروفایل `shortlived` داده می‌شود و ۶ روز اعتبار دارد. Certbot نسخه ۵.۴ یا تازه‌تر لازم است؛ نسخه apt اوبونتو قدیمی است.

```bash
snap install --classic certbot
install -d /var/www/letsencrypt
install -m 0644 nginx/vorood-proxy.conf /etc/nginx/snippets/
# اول بخش acme-challenge را به بلوک پورت ۸۰ اضافه و nginx را reload کنید.
/snap/bin/certbot certonly --webroot -w /var/www/letsencrypt --ip-address 188.212.98.190 \
  --required-profile shortlived --cert-name vorood-ip
printf '#!/bin/sh\nnginx -t && systemctl reload nginx\n' > /etc/letsencrypt/renewal-hooks/deploy/reload-nginx
chmod 755 /etc/letsencrypt/renewal-hooks/deploy/reload-nginx
install -m 0644 nginx/vorood-ip-https.conf /etc/nginx/sites-available/vorood
nginx -t && systemctl reload nginx
```

تایمر `snap.certbot.renew.timer` روزی دو بار تمدید را بررسی می‌کند. خطای تمدید خبر نمی‌دهد و بعد از چند روز HTTPS از کار می‌افتد: `certbot certificates`.

### با دامنه

`vorood.example` را در `nginx/vorood-https.conf` عوض کنید. گواهی باید پیش از نصب این فایل آماده باشد. بعد:

```bash
nginx -t && systemctl reload nginx
```

سپس در `vorood.env` نشانی تازه را در `APP_ORIGIN` و همه نشانی‌های قبلی را در `OLD_ORIGINS` بگذارید و سرویس را restart کنید:

```bash
APP_ORIGIN=https://vorood.example
OLD_ORIGINS=http://188.212.98.190 https://188.212.98.190
```

نشانی‌های قبلی عمداً redirect نمی‌شوند: مرورگر وعده‌های ذخیره‌شده را خودش به نشانی تازه نمی‌دهد. برنامه آنجا دکمه «انتقال به نشانی تازه» را نشان می‌دهد. گواهی IP را هم تمدید کنید تا `https://188.212.98.190` باز بماند؛ وگرنه گوشی‌هایی که برنامه را ذخیره کرده‌اند نسخه قدیمی را نشان می‌دهند و از نشانی تازه باخبر نمی‌شوند. جزئیات در بخش «انتقال به نشانی تازه» [README برنامه](../README.md) است.

## پیش از روشن‌کردن حساب

`VOROOD_AUTH=on` را نگذارید تا همه این‌ها روی خود سرور دیده شود:

- [ ] `nginx -T` نشان می‌دهد هر `proxy_pass`، مخصوصاً در بلوک HTTPS، هر چهار header فایل `vorood-proxy.conf` را دارد.
- [ ] `curl -H 'X-Forwarded-Proto: https' http://188.212.98.190/api/auth/session` می‌گوید `"enabled":false`.
- [ ] HTTPS کار می‌کند و تمدید گواهی آزمایش شده است.
- [ ] یک بکاپ از سرور بیرون رفته و واقعاً بازگردانده شده است.
- [ ] حافظه هنگام build با PostgreSQL روشن کافی است.
