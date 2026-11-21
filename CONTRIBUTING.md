# Разработка CodePath

## Локальный запуск

Установите Node.js 22.12+ и из папки проекта запустите такие команды.

```sh
npm ci
npm run dev
```

Откройте [CodePath в браузере](http://127.0.0.1:5173/).

## Проверки

```sh
npm run typecheck
npm test
npm run build
npm run test:snapshots
```

Готовьте изменения в отдельной ветке. Для слияния нужны независимое ревью и успешный CI.
