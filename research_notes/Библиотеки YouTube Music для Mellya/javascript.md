# JS/TS-библиотеки каталога YouTube Music для Mellya — 01.12.2026

## 1. Какой клиент выбрать для Node?

### Вывод
**YouTube.js (`youtubei.js`) — первый выбор для Mellya:** он покрывает не только поиск и карточки, но и Explore, радио и домашнюю ленту. В соседнем проекте уже есть адаптер, который переводит его ответы в модели приложения.

### Подтверждено
- Последний стабильный релиз на дату проверки — **18.3.0, 23.10.2026**; дата публикации в npm совпадает. Это неофициальный клиент внутреннего API YouTube. [Релиз](https://github.com/LuanRT/YouTube.js/releases/tag/v18.3.0) · [npm: версии и даты](https://registry.npmjs.org/youtubei.js) · [README](https://github.com/LuanRT/YouTube.js/tree/v18.3.0#readme)
- В `yt.music`: `search(query, filters)`, `getSearchSuggestions`, `getArtist`, `getAlbum`, `getPlaylist`, `getHomeFeed`, `getExplore`, `getLibrary`, `getUpNext`, `getRelated`, `getLyrics`. У домашней ленты и плейлиста есть `getContinuation()` для следующей страницы. [Music.ts](https://github.com/LuanRT/YouTube.js/blob/v18.3.0/src/core/clients/Music.ts) · [HomeFeed.ts](https://github.com/LuanRT/YouTube.js/blob/v18.3.0/src/parser/ytmusic/HomeFeed.ts) · [Playlist.ts](https://github.com/LuanRT/YouTube.js/blob/v18.3.0/src/parser/ytmusic/Playlist.ts)
- Соседний `music-client` объявляет `^18.3.0`. В `createYouTube(http)` уже реализованы поиск песен и коллекций, подсказки, радио, тексты, главная, жанры, карточки и догрузка плейлистов. В самой Mellya опциональный Node-сервер импортирует этот адаптер из `POCKETMUSIC_DIR` (по умолчанию путь `../pocketmusic`, **не** `../music-client`), устанавливает `window`/`document` через JSDOM и передаёт `fetch` через прокси. [Зависимость соседа](../../../music-client/package.json) · [Адаптер](../../../music-client/src/lib/core/youtube.ts) · [Сервер Mellya](../../server/catalog.mjs)

### Рекомендация
- Для Node начать с существующего `createYouTube`, сохранив границу по типам `Track`/`Collection`: экранам не придётся разбирать классы парсера.

### Не проверено
- Наличие методов подтверждено кодом релиза; доступность конкретных выдач и продолжений в разных регионах и сессиях живыми запросами не измерялась.

## 2. Можно ли взять тот же пакет на устройство с JavaScriptCore?

### Вывод
**Порт выглядит реалистично, но совместимость не доказана.** Проверять стоит `youtubei.js/web` на целевом iPhone. До такой проверки разумно сохранить прямой InnerTube-каталог Mellya.

### Подтверждено
- У пакета есть отдельные входы `web`, `agnostic`, `react-native` и Node. Web-адаптер берёт у среды `fetch`, `Request`, `Response`, `Headers`, `FormData`, `File`, `ReadableStream`, `CustomEvent`; для UUID использует crypto, для кэша — IndexedDB. React Native использует свой `mmkvStorage` для кэша: наличие этого входа не подтверждает поддержку произвольного JSCore. [Экспорты](https://github.com/LuanRT/YouTube.js/blob/v18.3.0/package.json) · [Web](https://github.com/LuanRT/YouTube.js/blob/v18.3.0/src/platform/web.ts) · [React Native](https://github.com/LuanRT/YouTube.js/blob/v18.3.0/src/platform/react-native.ts)
- В Mellya закреплена собственная поставка `@sveltenative/swiftui`; в ней есть реализации Fetch, streams, crypto и IndexedDB. Текущий каталог уже обращается к `music.youtube.com/youtubei/v1` напрямую, а очередь воспроизведения разрешает поток отдельно на Swift. [Закреплённая поставка](../../package.json) · [Установка Web API в локальном рантайме](../../node_modules/@sveltenative/swiftui/dist/web/install.js) · [Каталог](../../src/lib/youtube.ts) · [Воспроизведение](../../ios/MellyaMusic/Playback.swift)

### Рекомендация
- Минимальная проверка на устройстве: холодный запуск с `youtubei.js/web`, создание сессии без загрузки плеера (`retrieve_player: false`), поиск песни → альбом → вторая страница длинного плейлиста. Это проверит транспорт, разбор и пагинацию независимо от аудио. [Параметры сессии](https://github.com/LuanRT/YouTube.js/blob/v18.3.0/src/core/Session.ts)

### Не проверено
- Сборка и запуск этой комбинации на iOS не выполнялись. Успех соседнего клиента или Node-сервера с JSDOM не заменяет проверку JSCore.

## 3. Чем отличаются альтернативы?

### Вывод
**`ytmusic-api` — подходящий запасной вариант для Node**, особенно если нужны готовые массивы данных и тексты с таймкодами. Два старых пакета уступают ему по свежести публикаций.

### Подтверждено
- **`ytmusic-api` 6.0.0, 15.11.2026.** После `initialize()` доступны `searchSongs(query, { limit })`, `searchArtists`, `getAlbum`, `getPlaylistVideos`, `getHomeSections`, `getUpNexts`, `getTimedLyrics`. В публичном API релиза нет отдельного `getExplore`. Клиент сам создаёт Axios и `tough-cookie` CookieJar; защищённые URL потоков не декодирует. [Релиз](https://github.com/zS1L3NT/ts-npm-ytmusic-api/releases/tag/v6.0.0) · [API версии 6.0.0](https://github.com/zS1L3NT/ts-npm-ytmusic-api/blob/v6.0.0/README.md) · [Транспорт](https://github.com/zS1L3NT/ts-npm-ytmusic-api/blob/v6.0.0/src/YTMusic.ts)
- **`node-youtube-music` 0.10.3, 02.06.2023.** Репозиторий архивирован. Есть `searchMusics`, `listMusicsFromPlaylist`, `listMusicsFromAlbum`, `getArtist`, `getSuggestions`; управление библиотекой и плейлистами в README не отмечено как реализованное. [Релиз](https://github.com/baptisteArno/node-youtube-music/releases/tag/v0.10.3) · [Архив и API](https://github.com/baptisteArno/node-youtube-music)
- **`youtube-music-api` 1.0.6, 21.12.2020** — дата публикации npm. Документированы поиск, подсказки, альбом, артист и плейлист; это другой пакет, не `ytmusic-api`. [История npm](https://registry.npmjs.org/youtube-music-api) · [README](https://github.com/emresenyuva/youtube-music-api)

### Рекомендация
- Выбрать `ytmusic-api`, если типизированных карточек и поиска достаточно, а Explore не нужен. Для самой Mellya отсутствие готового Explore и уже написанный адаптер соседа склоняют выбор к YouTube.js.

### Не проверено
- Для `ytmusic-api` не подтверждён запуск в SvelteNative/JSCore. Свежая дата npm или GitHub-релиза сама по себе не подтверждает работу с сегодняшней выдачей YouTube.
