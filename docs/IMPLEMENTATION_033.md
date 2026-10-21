# v0.3.3 · рабочий реестр требований (цель не сокращается)

Источник: исходный UX-запрос пользователя и сохранённый целиком docs/V033_REQUIREMENTS.md (goal-objective.md) от20октября2026. Важнейший результат — персональная образовательная система, а не только варианты статических уроков. Код продолжается от032, не новыйпроект.

## Последовательные проверяемые части
- [x] 0. Перечень всех функций/настроек, свежий baseline, before-architecture COMPLETE, замеры реальных эффектов.
- [x] Основание C. Закрытые явные контракты result/construct/inputs/operations/free; фактическая provenance до print, альтернативы, честный restricted subset/неизвестное.
- [x] C. Объяснение что/почему/строка/следующий шаг без automatic expected; SyntaxError/traceback.
- [ ] A. Versioned per-language LearningProgram (модель/версии/7целей реализованы; остальное ниже ещё обязательно), цели7типов, необязательная практическая стартовая проверка, раздельные evidence/self-report.
- [ ] A. AI Learning Architect (контракт/preview/accept реализованы, персональные материалы ещё не применяются, серии practiceCount/action/difficulty уже работают): propose/review/accept, dependencies, verified availability, причины/evidence links, разные synth learners, план не стирает историю и не меняет ветку сам.
- [x] A. Подсрез Creator: 6 новых содержательных форм/version2, 3 настоящих preflight до публикации, receipt/attempts/help, повторные spec не увеличивают статистику. Привязка к реальным персональным сериям добавлена следующим проверяемым срезом.
- [ ] A. AI Exercise Creator целиком (применение к программе реализовано; персональные материалы ещё не завершены): существенное разнообразие в доверенных типах; immutable spec+contract+versions+hints+history, near-repeat suppression; real reference/negative preflight перед публикацией; материал/объяснения версионированы/сохраняются.
- [ ] A. Адаптация после значимых успехов/ошибок/помощи/смены цели; пользователь подтверждает. Никаких per-click генераций.
- [x] B. Интеграционный срез: server-only local LM Studio adapter + сохранённый cloud, endpoint allowlist/no redirects/no arbitraryURLs/tools, строгие схемы и приватность/limits; реальный статус и инструкции при отсутствии модели. Контракт проверен controlled HTTP/UI, не живой моделью; пользователь подтвердил её отсутствие.
- [ ] B. Остальной персональный сценарий: свободные вопросы/другие объяснения/error/recommendation/plan review; локальные правила≠localLLM≠cloud; без автоплатных запросов/скачиваний.
- [x] A. Срез принятой программы: ProgramReference, отдельные серии/черновики/версии, реальные quantity/action/difficulty, preflight всех задач, подготовленность отдельно от completed/mastery, old-version resume и синтетический reset. Проверки: PROGRAM_PRACTICE.md.
- [x] UI первого предложения программы (не вся персональная программа): цель/current/evidence/steps/review/alternatives/reasons, Моя программа/Что дальше/Изменить цель/Другой путь/Пересмотреть, persistence.
- [ ] C. Profile gear desktopbottom/mobiletop, убрать лишний workspace-label. Task typography/requirements безповтора уже улучшены и проверяются в semantic foundation.
- [ ] D. System/dark/light,8+accents/custom contrast/preview/reset, density/radius/effects/glass/textsize, versioned persistence.
- [ ] D. Monaco12–28/family/lineHeight/wrap/tab/numbers/minimap/highlight/whitespace/ligatures/cursor/reset, live actualrendering во всех редакторах.
- [ ] D. Audio diagnose/resume/gain/categories/presets/preview/events/errors optional/mute/persistence, defaultOFF. Не заявлять физическую слышимость.
- [ ] D. Motion4modes/effects/success/progress/steps/theory/settings/skill/preview; actualtimedframes иOSpriority.
- [ ] D. RU/EN/system централизованно, всеосновныеэкраны/контент/hints/checks/status, missingkeytests, no changed studentcode/expectedliterals.
- [ ] E. Полный FUNCTIONAL_AUDIT сдоказательствомкаждогоэффекта, negative/fastclick/leave/reload/back; список оставшихсяошибок.
- [ ] E. До/послеperformance (Monaco/Python/check/save/theme/settings/locale/motion), безспекулятивнойоптимизации.
- [ ] E. Fresh TS/unit/integration/build/e2e/snapshot gates, restoredZIP/hashes/COMPLETE/CHECKS/STATE/FUNCTIONAL_AUDIT, обновлённыеVISION/ROADMAP/README/AI/PERSONALdocs.

## Дополнительные критерии исходного UX-запроса
Настройки редактора: фактически измеряемые font12–28/family/lineHeight/wrap/tabSize/lineNumbers/minimap/lineHighlight/whitespace/ligatures/cursorStyle/cursorBlinking, отдельный reset и эффекты вPython,JS,HTML/учебныхредакторах.
Цвета:8+готовых+customHEX/colorpicker сдоступнымконтрастом, previewдоapply, systemtheme. Плотность3режима, радиусы, декоративныеэффекты/glass, прозрачностьеслидобавлена, масштабтекстаеслиlayoutбезопасен, resetтолькооформлениябезпрогресса.
Звук: masterOFFпоумолчанию,volume0–100,отдельныекатегорииуспех/урок/skill/confirm/optionalerror,несколькопресетов,реальныйpreviewсresume иизмеряемойгенерацией; физическиеслышимостьчеловекподтверждаетсам.
Анимации:4режимаoff/minimal/standard/extended, previewэкран, фактическиесвойствавовремени/разницаoff,безlayoutjump/блокировкиредактора,OSreduceприоритет.
Локализация: RU/EN/system,ключи/словарь/fallback/missingkeys,всеосновныеэкраны/уроки/проверки/hints/статусы; начатыйкод/контракт/проверяемыелитералыстабильны.
Аудит: таблицаFunction/Expected/Actual/Status/Limitations; всеэффектыswitch,positive/negative/rapidclick/leave/reload/resume,обаоформления/узкиеэкраны/keyboard/Axe.

## Неизменяемые условия
СтарыеID/ключи/код/версионированная история сохраняются. Нельзя отзывать старые завершения при улучшении правил. Runtime/Worker/CSP/DBresetbarrier не ослаблять. Интересы/план/goal/evidence не смешивать, язык не добавлять за человека. Нет массовыхновыхуроков/APK/EXE/монетизации.
Модель безреальногоответаAPI не называется проверенной. Test doubles только контракты. Отсутствие модели не блокирует бесплатное обучение, но не становится фальшивой AI-генерацией.
Готовность всейцели не доказана, пока любой обязательный пункт незавершён/непроверен. Промежуточный COMPLETE означает только конкретный проверенный срез; цель остаётся активной.
