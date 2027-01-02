---
title: Free Launcher — один APK, через который ставятся и обновляются порты Героев 3, NFS, Morrowind, Diablo, Baldur's Gate и XCOM 2 на Android
description: Free Launcher — APK, который сам скачивает, распаковывает и обновляет порты Героев 3, NFS, Morrowind, Diablo, Baldur's Gate и XCOM 2 на Android.
tags: новости, android, игры, порты, free-launcher, r/Ru_Piracy
type: article
author: u/Necessary_Acadia_342 · r/Ru_Piracy
date: 2026-12-31
reddit_id: 1yxw93y
reddit_url: https://www.reddit.com/r/Ru_Piracy/comments/1yxw93y/free_launcher_один_apk_через_который_ставятся_и/
---

Сделал для себя лаунчер, решил поделиться, вдруг кому пригодится.

Проблема знакомая: порт игры на Android официально не достать, нужно на пк его скачать, потом еще на планшет закинуть. Ищешь нужный APK среди десятка сборок (arm64, v7a, с данными, без данных), качаешь, ставишь, а через месяц выходит обнова, и всё по новой. А если APK больше 2 ГБ, его режут на 7z-тома, которые ещё надо склеить и распаковать.

Free Launcher делает это сам:

показывает каталог игр и сразу отмечает, что уже стоит и для чего вышло обновление;

сам выбирает подходящую сборку под устройство (arm64, по возможности со встроенными файлами игры, чтобы ничего не докидывать руками);

качает и ставит в один тап, включая архивы .apk.7z и тома .7z.001/.002…. Распаковка идёт потоком прямо в установщик, без промежуточного файла, поэтому NFS Most Wanted на 3,3 ГБ ставится без двойного запаса места;

запускает игру прямо из лаунчера;

удаляет игру вместе с папками в памяти, которые Android после удаления оставляет (nfsu2, nfsmw, omw и т. п.);

обновляет сам себя.

Что сейчас в каталоге:

Герои Меча и Магии III (VCMI)

Need for Speed Underground / Underground 2 / Most Wanted (2005)

Morrowind (OpenMW)

Diablo (DevilutionX)

Baldur's Gate EE, Baldur's Gate II EE, Icewind Dale EE, Planescape: Torment EE

XCOM 2 Collection

Каталог подгружается из репозитория, поэтому новые игры появляются без обновления самого лаунчера.

Требования: Android 8+, arm64. Проверял на POCO Pad и Xiaomi 15T. Нужно разрешить установку из неизвестных источников. «Доступ ко всем файлам» нужен только для удаления папок с сохранёнными данными игр.

Никакой рекламы, аккаунтов и Google Play. Исходники открыты.

📥 Скачать: [https://des1roer.github.io/free-launcher/](https://des1roer.github.io/free-launcher/) 💻 GitHub: [https://github.com/des1roer/free-launcher](https://github.com/des1roer/free-launcher)

Если что-то не ставится или хотите добавить игру в каталог, пишите сюда или в issues.

---

*Материал перенесён из сообщества [r/Ru_Piracy](https://www.reddit.com/r/Ru_Piracy/comments/1yxw93y/free_launcher_один_apk_через_который_ставятся_и/) и добавлен в день публикации на Reddit: [оригинальный пост](https://www.reddit.com/r/Ru_Piracy/comments/1yxw93y/free_launcher_один_apk_через_который_ставятся_и/). Автор — u/Necessary_Acadia_342.*
