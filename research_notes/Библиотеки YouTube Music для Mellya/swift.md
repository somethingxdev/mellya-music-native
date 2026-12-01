# Swift-библиотеки YouTube Music для Mellya

## Какой пакет оставить для воспроизведения?

### Вывод
Оставить **alexeichhorn/YouTubeKit** резервным источником аудио. На 01.12.2026 Mellya уже использует последнюю проверенную ревизию и учитывает исправление для preroll. Подключать пакет заново не нужно.

### Подтверждено
- **MIT**; релиз **0.4.11 от 30.11.2026**, последний коммит `main` — **30.11.2026**, `7e06ef7aa5`. Релиз исправляет получение подписи потока и добавляет `waitUntilAvailable()`: слишком ранний запрос может сделать URL недоступным с HTTP 403 до конца его срока действия. — [Релиз](https://github.com/alexeichhorn/YouTubeKit/releases/tag/0.4.11), [коммит](https://github.com/alexeichhorn/YouTubeKit/commit/7e06ef7aa5), [лицензия](https://api.github.com/repos/alexeichhorn/YouTubeKit/license).
- Это экстрактор по `videoID`, а не поисковый каталог. В Mellya закреплена та же ревизия: после попытки `YouTubeAudio.url` код запрашивает `.local`, выбирает нативно воспроизводимый audio-only M4A с максимальным битрейтом и ждёт готовности URL перед передачей в `AVURLAsset`. — [API пакета](https://github.com/alexeichhorn/YouTubeKit/tree/0.4.11), [ревизия в Xcode](../../ios/MellyaMusic.xcodeproj/project.pbxproj#L422-L429), [реализация](../../ios/MellyaMusic/Playback.swift#L290-L321).

### Следствие для Mellya
- Замена экстрактора имеет смысл только при измеримом выигрыше. Сравнить на одном iPhone одни и те же записи, включая `XqoanTj5pNY` и `kJQP7kiw5Fk`: не только старт, но и перемотку к концу, переход очереди при заблокированном экране и отмену при смене трека. — [Сценарии Mellya](../../README.md#playback-smoke-check-on-iphone).

### Что не проверено
- Проверены исходники и публикации GitHub, не живое воспроизведение на iPhone. Сам upstream не гарантирует работу во всех регионах. — [README](https://github.com/alexeichhorn/YouTubeKit/tree/0.4.11).

## Есть ли поддерживаемый Swift-пакет для музыкального каталога и потоков?

### Вывод
**SwiftyMedia/SwiftyTube** — наиболее подходящий кандидат для прототипа обоих слоёв. Основной вопрос перед интеграцией — совместимость GPLv3 с предполагаемым распространением Mellya.

### Подтверждено
- Релиз **v0.1.0 от 23.11.2026**; последний коммит `main` **30.11.2026**, добавляет историю YouTube и YouTube Music уже **после** релиза. Лицензия **GPL-3.0**, продукт SwiftPM — статическая библиотека, iOS 17+, Swift tools 5.9. — [Релиз](https://github.com/SwiftyMedia/SwiftyTube/releases/tag/v0.1.0), [коммит](https://github.com/SwiftyMedia/SwiftyTube/commit/eaf0301610), [манифест](https://github.com/SwiftyMedia/SwiftyTube/blob/eaf0301610/Package.swift), [лицензия](https://api.github.com/repos/SwiftyMedia/SwiftyTube/license).
- Уже в теге есть `.music`, `browse` с продолжениями, поиск, `next`, `playerResponse` и разбор музыкальных полок. Отдельный `StreamFallback` возвращает URL потока; UI и проигрыватель остаются на стороне приложения. Транспорт возвращает JSON: готового соответствия всем моделям Mellya ожидать не стоит. — [Music API в теге](https://github.com/SwiftyMedia/SwiftyTube/blob/v0.1.0/Docs/Music.md), [API потоков](https://github.com/SwiftyMedia/SwiftyTube/blob/v0.1.0/Docs/Usage.md), [границы пакета](https://github.com/SwiftyMedia/SwiftyTube/tree/eaf0301610).

### Следствие для Mellya
- Сейчас поиск и Explore работают через TypeScript на устройстве, а фоновой очередью управляет `AVQueuePlayer`. Для оценки SwiftyTube начать с изолированного сравнения результатов поиска песен и артистов, страниц альбомов и продолжений Explore. Только при подтверждённом преимуществе проектировать мост Swift → Svelte; проигрыватель для этого менять не требуется. — [Архитектура Mellya](../../README.md), [действующий каталог](../../src/lib/youtube.ts), [музыкальные методы](https://github.com/SwiftyMedia/SwiftyTube/blob/v0.1.0/Docs/Music.md).

### Что не проверено
- Нет сравнительных замеров покрытия каталога, задержки или успешности потоков на сети пользователя. GPLv3 нельзя считать эквивалентом MIT при встраивании в распространяемый бинарник. — [Лицензия SwiftyTube](https://api.github.com/repos/SwiftyMedia/SwiftyTube/license).

## Какие альтернативы не следует путать с готовой заменой?

### Вывод
Для эксперимента с каталогом под MIT наиболее интересен **atpugvaraa/YouTubeSDK**, но у него слабее свидетельства текущей поддержки. Два других одноимённых YouTubeKit решают иные задачи.

### Подтверждено
- **atpugvaraa/YouTubeSDK — MIT**, iOS 17+, Swift tools 6.0. Есть `YouTubeMusicClient.search`, музыкальные результаты с артистами, liked songs и обёртка AVPlayer. Последний коммит основной ветки **29.03.2026** меняет правовое уведомление. На дату проверки нет тегов, хотя пример в README требует `from: "1.0.0"`; сам автор называет проект proof of concept. — [README](https://github.com/atpugvaraa/YouTubeSDK), [манифест](https://github.com/atpugvaraa/YouTubeSDK/blob/main/Package.swift), [коммит](https://github.com/atpugvaraa/YouTubeSDK/commit/fa9bd98baf), [теги](https://api.github.com/repos/atpugvaraa/YouTubeSDK/tags), [лицензия](https://api.github.com/repos/atpugvaraa/YouTubeSDK/license).
- **b5i/YouTubeKit — MIT**, релиз **v2.8.0 от 15.06.2026**, последний коммит `main` **02.08.2026**. Документированы обычный поиск YouTube, каналы, видео и форматы загрузки; это не подтверждает поддержку музыкальных полок Explore. Импорт тоже называется `YouTubeKit`, как у действующей зависимости. — [README и методы](https://github.com/b5i/YouTubeKit/tree/6532af39da), [релиз](https://github.com/b5i/YouTubeKit/releases/tag/v2.8.0), [коммит](https://github.com/b5i/YouTubeKit/commit/6532af39da), [лицензия](https://api.github.com/repos/b5i/YouTubeKit/license).
- **rinov/YoutubeKit — MIT**, релиз **0.14.0 от 06.10.2026**: это обёртка IFrame Player и YouTube Data API, а не источник прямого AAC URL для очереди. — [README](https://github.com/rinov/YoutubeKit), [релиз](https://github.com/rinov/YoutubeKit/releases/tag/0.14.0), [лицензия](https://api.github.com/repos/rinov/YoutubeKit/license).

### Следствие для Mellya
- Если GPLv3 не подходит, базовый выбор — сохранить существующие TypeScript-каталог и MIT-экстрактор. Для отдельного теста YouTubeSDK фиксировать SHA, а не несуществующий тег. — [Текущая схема](../../README.md), [теги YouTubeSDK](https://api.github.com/repos/atpugvaraa/YouTubeSDK/tags).

### Что не проверено
- Для YouTubeSDK не подтверждены полнота Explore и устойчивость его потоков при долгом воспроизведении. Даты выше — даты публикации релизов и коммитов основной ветки в UTC, а не более поздний `pushed_at`, который сам по себе не доказывает обновление кода.
