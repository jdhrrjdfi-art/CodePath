# CodePath Motion Design · 30 декабря 2026

В настройках «Анимации и нажатия» выберите стиль и скорость. Удерживайте «Нажми и потяни», смените направление и отпустите. Кнопка отклоняется вслед за пальцем или мышью и мягко возвращается. С клавиатуры можно удерживать пробел. Отключите «Упругое нажатие» и сравните отклик. Скорость переходов, индикаторы выбора и графики при этом сохраняются.

Для новых элементов используйте общую настройку времени из `motion-presets.ts` и переменные `--surface-duration` и `--ease-surface`. `SegmentedControl` перемещает подсветку между кнопками с `aria-pressed`. `MotionList` рассчитан на небольшие списки с устойчивыми ключами и обычными DOM-элементами в качестве строк. При удалении строка сразу становится недоступна для ввода. Не помещайте туда редакторы и iframe.

Окна и меню закрываются после завершения анимации. Повторное открытие продолжает движение с видимой позиции. Проверки в `tests/motion-design.spec.ts` охватывают прерывание жестов, промежуточные кадры, смену периода статистики и уменьшение движения. Далее сохранена история изменений.

# Быстрый отклик · 30 октября 2026

По жалобе владельца на тяжёлые переходы уменьшены длительности и амплитуда общей системы. Нормальный переход занимает 180–220 мс; даже неспешное торжественное появление ограничено 416 мс. Страница целиком больше не масштабируется, поэтому её ширина не меняется. Каскад карточек ограничен 64 мс. Анимированные тени убраны; отклик на нажатие и спокойный контур минимального режима сохранены. Фон, частицы, стекло, выбранные стили и профиль не заменены.

Прежние отчёты ниже относятся к историческим этапам. После правок проверяйте анимации на реальном размере экрана и с включённым уменьшением движения.

# Уточнение: новые буквы при вводе · 23 октября 2026

Прямым новым запросом разрешены четыре коротких анимации только новых символов в полях и редакторах. Это исключение из прежнего правила отсутствия эффектов на ввод; остальной текст/каретка/Monaco не двигаются, звука на буквы нет. Выбор и границы: [TYPING_MOTION.md](TYPING_MOTION.md). Ниже сохранён отчёт предыдущего этапа.

# CodePath — общие стили анимаций · 22 октября 2026

Запрос: красивые согласованные анимации во всём приложении и выбор анимаций в настройках. Продолжение существующего оформления, без смены архитектуры, курсов, исполнителей или хранилища.

## План и критерии

1. Общие «Плавный», «Пружинный», «Воздушный» и «Без анимаций» в настройках. Выбор сразу применяется ко всем маршрутам и сохраняется после reload. Сохранять последний стиль при выключении и возвращать при включении.
2. Скорость «Неспешно/Обычно/Быстро», прежняя интенсивность minimal/standard/rich и настоящий предпросмотр завершения. Фон остаётся независимым выбором.
3. Переходы страниц/onboarding/теории, появление карточек по мере видимости, нажатия/выбор, меню, раскрытие и закрытие details, прогресс и результаты/успех используют общую систему и выбранные параметры. Не начинать циклы во время чтения.
4. Monaco/iframe и содержащие их поверхности не смещаются и не получают filter. Ввод не порождает эффекты или звук. Текст остаётся непрозрачным; минимальный режим ограничен световым откликом.
5. Общий OFF и системный reduced motion отменяют эффекты; скрытая вкладка останавливает их. При отмене details остаётся в последнем запрошенном состоянии. Cleanup, быстрые клики, смена параметров, навигация и старые профили не ломаются.
6. Реальная проверка кадров, обе темы, мобильные размеры, доступность, сохранность данных, ввод Monaco и Python stdout. Никаких реальных AI/платных запросов.
7. Документация, проверка исходников, штатный snapshot с честным CHECKS, verify и восстановление в новую папку.

## Реализация

`appearance/motion-presets.ts` описывает общие параметры и события; `motion.ts` использует их в прежних hooks. `motion-surfaces.ts` подключён через прежний обработчик взаимодействий, наблюдает только добавление продуктовых поверхностей и их видимость, исключая Monaco/фон/слой нажатий. Не больше 24 одновременных surface-эффектов, 12 эффектов нажатий и 160 ожидающих появления элементов. Фон имеет прежний отдельный ограниченный цикл. Новых зависимостей нет.

`MotionSettings` включён в действующие настройки. Необязательные `motionStyle/motionSpeed` добавлены в appearance v1; старые профили получают smooth/normal при чтении, без миграции/перезаписи базы. Общие CSS-токены управляют меню, кнопками, подсказками и результатами; ProgressBar использует тот же motion controller. Локальные эффекты открытия details заменены координированной анимацией высоты при обычном/выразительном уровне; editor-containing details используют нативную раскладку.

## Статус приёмки

Пункты 1–6: DONE. Свежие TypeScript PASS, 313/313 unit/integration PASS (59 файлов) и 32/32 целевых browser PASS за 3,1 минуты. Добавлены 5 unit и 10 browser регрессий; прежние 22 целевых UI/appearance/background теста также прошли. Реально проверены разные WAAPI/CSS-кадры и высоты details, скорость, сохранение/reload в обеих темах, 13 семейств маршрутов, быстрые отмены, неподвижный Monaco и настоящий Python stdout. Отдельно проверены панель редактора, отсутствие эффектов на ввод, клавиатура и axe на новых настройках. На 320/390 карточки стилей имеют удобную строку с миниатюрой сбоку; desktop проверен на 1440, прежний onboarding также на 1920.

Текстовые поверхности не используют opacity/filter для исчезновения: читаемость сохраняется во время движения, minimal/editor используют световой отклик. Первые пробные проверки выявили доступные имена карточек без видимого описания — исправлено полным именем, правило axe не отключалось. Проверка Monaco должна сначала фокусировать настоящий редактор: внутренний native EditContext до фокуса имеет нулевую геометрию и не является видимым canvas редактора. Последняя целевая серия после всех правок прошла полностью.

Пункт 7: документы обновлены; штатные build/snapshot-gates выполняются отдельно после фиксации этих результатов. Фактические CHECKS/COMPLETE и независимый итоговый отчёт вне исходников фиксируют упаковку и восстановление. Целевые JSON/скриншоты находятся в игнорируемой artifacts/animation-system и не включаются в ZIP. Исходники во время builder не изменять.

Исторический полный e2e имеет устаревшие onboarding-сценарии; его результат не подменяется целевой серией. Физический Android/iOS, батарея/FPS, ручной экранный диктор, AI, APK и публикация не входят в этот этап и не подтверждены.

## Пользовательская проверка

Настройки → «Анимации и нажатия» → карточка стиля → скорость и выразительность → «Предпросмотр анимаций». Перейдите в другие разделы, раскройте список/подсказку или откройте меню: параметры общие. «Без анимаций» выключает движение интерфейса и фона; прежний стиль сохраняется. Системное уменьшение движения имеет приоритет над карточкой.

## Website interaction refinement - 22 November 2026

Reference videos supplied by the owner were inspected as contact sheets, including consecutive frames of the moving segmented selection and morphing controls. Adapted principles: continuous selection geometry, short press with damped release, layered dialog arrival and staggered integration controls. No new animation dependency or click ripples.

- Shared controller now owns press/release for enabled buttons, links, switches and summaries, including keyboard activation. Cancelled gestures and hidden tabs clear the held pose. Google SDK hit targets are excluded from press transforms.
- Language selection uses one persistent moving plate; desktop navigation uses one measured plate. Label layout is unchanged. Reversals use the current interpolated position.
- Route changes use the common controller, including transitions between top-level pages. Editor/iframe surfaces retain the stationary path.
- Dialog entry uses translation, never panel scaling, with separate backdrop opacity. Profile integration entries are staggered. Closing remains 180 ms to match retained presence.
- Motion off and OS reduced motion disable the new transitions; style, intensity and speed preferences remain in the existing controller.

Validation: intermediate language and dialog poses, release cancellation, navigation settling, reduced motion, responsive 390px alignment and transformed-input glyph baselines are covered by focused browser checks. The complete historical browser suite was not run for this stage.

### Palette continuity and final profile details

The circular palette transition now captures `.app-shell`/`.setup-screen` content only, with a separate inverse circular color veil behind the canvas. The wallpaper stays outside those snapshots. ApplicationBackground uses one renderer with live options, so changing theme/accent does not reset its clock. Trusted clicks on palette controls remain actionable while the previous reveal is active; an interrupted transition is cancelled and the latest choice commits immediately. Tests measure actual intermediate clip paths, rapid clicks before reveal completion, unchanged canvas sizing, ongoing canvas paints and phase continuity.

Profile labels hop even on linked/disabled provider tiles; entry fill modes no longer suppress hover poses. Connected checks are green and Google uses a monochrome visible mark with an aligned real SDK hit target. Nickname save/conflict text is displayed beneath the field. The settings navigation indicator fades away rather than being hidden immediately. Rounded language icons, lighter avatar dimming, Golos heading weight 650 and a plain CodePath document title complete the requested UI corrections.

### Stacked palette waves - replaces snapshot-based reveals

The snapshot-based interface reveal was removed after the owner reported grey compositing, duplicated theme checks and interrupted animations. The interface now commits the chosen palette once and remains fully live. Each color change adds its own circular background-color layer below the existing animated canvas. Earlier waves keep running while newer waves expand above them. Finished layers are removed after the complete stack settles; the original CSS background is then restored. Reduced motion clears the stack immediately. A 24-layer limit bounds pathological click floods.

No View Transition snapshots, duplicated interface controls or synthetic click forwarding remain. The selected theme preview retains its own short animation. User selection is disabled on control labels, while inputs, textareas, contenteditable regions and code remain selectable.

Current validation: 22 focused renderer/motion/appearance unit checks and 3 browser checks passed. Browser checks inspect actual intermediate circle clips, exactly one theme selection/check, three simultaneous wave animations with the first still advancing, ongoing canvas paints without resize/restart, reduced-motion cleanup, and control-label versus editable-text selection.

### Wave-synchronized interface colors
Normal-speed palette waves now take 1200ms. Color-only animations on visible interface elements use distance and the inverse circle easing to delay their 70ms blend until wave arrival. New waves append without cancelling older animations; underlying destination styles are sampled with earlier color effects temporarily detached. No snapshots, layout transforms or selection duplication. Reduced motion clears all color effects. Four focused browser scenarios pass, including delayed distant sidebar recoloring.

### Complete opaque palette surfaces (supersedes per-element color timing)
The interface is no longer interpolated property by property. An inert closed-shadow visual surface preserves the previous complete palette, and each subsequent complete palette surface is clipped by one expanding circle. Surfaces have an opaque base, no crossfade, no native View Transition queue, and no per-control delays. A nonzero initial easing slope makes the wave visible on the first frames. Shared CSS is warmed before interaction; raw style text preserves CSS-variable background shorthands. Visual wallpaper surfaces render with the source clock/particles while retaining their own palette, so neither motion nor old colors jump before the edge. Each mirrors only new source frames. Real controls remain underneath and receive repeated palette clicks immediately. Route/viewport changes and non-palette pointer interactions remove the visual surfaces; reduced motion applies directly. Monaco views apply the palette directly to preserve live editor rendering. The stack is bounded to eight waves.
Four focused browser checks cover old-palette preservation, opaque surfaces, circle expansion at 20ms, identical logo gradient/font/geometry, overlap, reduced motion and selection behavior.

### Rapid switching and transparency correction
Static canvas thumbnails are copied once, clearing the destination first. They are not accumulated on every RAF. Only registered live wallpaper mirrors redraw. Palette visual surfaces disable backdrop filters to avoid a blur framebuffer per card per wave. At most four pending waves plus one base surface are retained; completed opaque waves immediately release covered surfaces. Snow is one React portal attached to body above temporary palette layers, and is never cloned or frozen with them. Its element and CSS animation clock persist through switches.
Validation: five focused browser scenarios passed, including 18 rapid clicks, unchanged thumbnail pixels during a held wave, bounded surfaces, cleanup, and a continuously running original snow animation. No claim about user-device FPS is made from this regression test.

### Bounded native palette reveal (replaces cloned visual surfaces)
User feedback after the prior publication: rectangles and lag still occurred. The clone/mirror architecture is removed entirely, including the wallpaper mirror API and shadow stylesheets. One native old/live root pair remains for the whole interaction burst. New presses immediately update the target palette and extend a union of up to eight circle coordinates. Previously revealed regions use the latest live palette; this is one continuing reveal, not a retained bitmap per historical palette. Vector path keyframes run through Web Animations; no JS RAF loop updates CSS or redraws copies. Pointer hit testing reaches the real controls. Scrolling, navigation, resizing or reduced motion clears the temporary transition. Snow has its own live named group, without an old screenshot. Expensive glass backdrop filters and color interpolation are disabled during the reveal.
Primary API reference: https://developer.chrome.com/docs/web-platform/view-transitions/same-document
Focused checks: 24 rapid clicks at both 1280/2560, no extra DOM surfaces/canvases, immediate final palette, old/live normal blending, real snow clock continuity, reduced motion, cleanup and selectable inputs. Local development RAF p95 during the click flood was around 50-56ms; this is not a promise of 60fps or a user-device measurement. Production verification follows the build.

Captured-root pointer events may be retargeted to html. The palette coordinator resolves the small set of real palette button rectangles and forwards that actual press to its existing control, preserving all inputs without creating a second UI. The flood test now asserts the chosen accent after every individual press, not only the last result. When the first circle fully covers the viewport, that reveal is visually complete; a subsequent press can start a new reveal from the current full palette. There remains only one native pair at a time.

### Live wallpaper outside the interface capture
The root capture froze the visible old wallpaper even while its renderer counters advanced. A new on-screen regression changes a visible background probe after the transition is ready: the prior implementation failed; the interface-only capture passes. Root capture is now disabled. Only app-shell/setup interface pixels are named palette-content, with complementary circular clips; wallpaper and snow remain real live DOM. The single original wallpaper canvas draws old/new palette regions at the same existing clock/particle phase, and one empty CSS background layer shares the circle. No page/canvas copies are created. Fast presses update the current wave target; they do not rebuild or restart the wave. After full coverage the next press starts a fresh reveal.
Circle clip and wallpaper timing share the browser animation start time. Cleanup is idempotent to prevent a prior transition's finished promise from clearing a newer transition; cancellation immediately repaints the final palette even when motion stops. Programmatic scroll no longer cancels a just-started wave; user wheel/touch scrolling still settles it.
Checks: visible background pixel failed on the previous root snapshot and passes now; original canvas node and width-write count stay unchanged through 24 presses at both widths; four browser scenarios pass, each press settles within 150ms rather than waiting for the full 1200ms wave; 23 renderer/appearance/motion unit tests pass. Production verification is recorded separately.

### Cross-engine capture cost and input lifetime
The current implementation names only visible interface surfaces, never the document root or wallpaper. One native capture is retained through a continuous input burst and for up to 500ms after its last input once the circle is complete. The circle itself keeps its original 1200ms duration and phase. A constant-opacity hold animation prevents the browser from starting another capture halfway through a burst; cleanup removes it deterministically. Pointerdown retains the real palette control until click, including when a capture finishes between those events. A regression reproduces that cleanup/input race.

Managed palette changes skip the global animation/style scan; the empty background wave inherits palette variables directly from CSS, avoiding repeated readback. Settings controls share their panel's glass material, including the setup screen, instead of applying nested blur. Missing native capture support and reduced motion still apply the palette directly, preserving the original live canvas/snow. No browser-brand-specific branch or settings change is used.

Current source validation: 6 focused Chromium scenarios, 23 unit checks and 14 snapshot infrastructure checks passed. Isolated production-asset checks cover real pixels, every one of 24 input choices, unchanged canvas count, live original snow, thumbnail stability and cleanup in Chrome, Firefox and WebKit at 1280/2560. Performance is measured separately from those correctness assertions: Chrome is substantially faster than the Windows headless Firefox/WebKit runs; passing functional checks is not a claim of smoothness on all devices or a Safari hardware test. Full historical browser suite was not rerun.

### Independent waves and quiet Liquid Glass (replaces native captures)

CP-074 continuation: the incoming paint of a single wave uses a circular clip even on browsers without `path(evenodd)`; only the outgoing paint needs the SVG mask in that case. Both mask radii still update for the overlapping-wave path. Focused 1280/2560 pixel checks passed after this change. Onboarding now gives heading, content and actions their own View Transition timelines, observed in Chromium at 360/1280. The Settings control uses a distinct layered slider glyph. Real-device frame pacing remains unverified.

The owner reproduced freezes and fullscreen rectangles, and clarified that each new light/dark wave must run above earlier waves without changing their palettes. Native capture is removed. A burst retains one pruned inert UI skin and one CSS background skin per distinct palette; two themes reuse two UI skins, regardless of click count. Shared styles are prepared outside the interaction path. Scripts, provider iframes and live media are never copied into the skins; existing real controls remain the only interactive UI.

Every press adds only circle geometry and its own immutable palette/start time. Alpha radial masks use add/intersect composition to select the newest circle at each pixel. Earlier fronts retain their time and colors. No queue, forced wave completion, SVG fragment masks or full-screen capture per press. The SVG luminance prototype failed actual WebKit pixel tests and was replaced before publication. Palette groups add complementary edge coverage without a dark seam. Geometry is released only after a later wave fully covers the viewport.

Final mask implementation supersedes that gradient prototype: one shared SVG resource per palette converts black/white coverage explicitly to alpha with a viewport-bounded luminance-to-alpha filter. Both its UI and CSS background skin reuse the same resource. This avoids the earlier implicit luminance interpretation error in WebKit and the rising cost of a long gradient stack. The filter and mask region stay bounded to the viewport even when circle geometry extends far beyond it; later fronts do not allocate additional screen-sized resources. Every circle retains its own independent radius/time.

The original background canvas and particle clock remain in place. One paint and one alpha buffer per active palette render at that same clock, then compose the circles; 24 light/dark fronts still use two palette buffer pairs. Two spare pairs are reused across bursts; excess buffers and renderer disposal explicitly release their pixel storage. Static thumbnail copies are not repainted every frame. Snow remains the original live body portal.

Scroll offsets remain aligned during a burst. Route changes, wheel/touch scroll, viewport resize, focus moving to another control, popup blur, Escape and reduced motion release transient skins. Monaco and live preview containers apply colors directly. Unsupported mask composition also applies directly.

The light palette now uses lower-luminance grey surfaces and charcoal text, while text contrast remains checked for all accents. Liquid Glass uses translucent grey material, restrained highlights and a single panel blur; nested controls do not stack blur filters. All four sign-in controls share geometry and fit inside the sidebar.

Acceptance now includes real light/dark alternation, actual pixels behind and ahead of overlapping fronts at 1280/2560, continuous visible background, source canvas/snow identity, native capture count zero, 24 real inputs, accent palette reuse and cleanup. Controlled-clock pixel checks establish spatial correctness; real-clock flood measurements are reported separately. Full historical suite and real Safari hardware remain outside this stage's verification.

# CP-031 · отклик бегунков HSV · 8 декабря 2026

Цветовой маркер и регулятор яркости используют общие `--enter-duration`/`--ease-surface`. Tap получает короткое перемещение координат; при движении указателя дальше 3 px переключаемся в drag без transition, сохраняя точное следование. Бегунки используют полупрозрачный материал с бликом и цветом из текущего HSV. `--wheel-hue` больше не стартует с красного. Системное уменьшение движения и пользовательский motion-off продолжают отключать переходы существующими правилами.

## CP-033 · плавная смена цветовой палитры · 8 декабря 2026

Цветовые custom properties, используемые темой и фоновыми поверхностями, зарегистрированы через CSS `@property`, поэтому браузер интерполирует типизированные цвета, а не переключает их дискретно. Продолжительность берётся из существующих настроек движения. Для `prefers-reduced-motion`, motion-off и minimal она равна нулю.

Пять производных оттенков CP-032 переходят между состояниями в OKLab в фоновом renderer. Новая цель начинает переход из текущего отображаемого состояния, поэтому частые изменения перенаправляют анимацию без очереди и накопления задержки. Изменение темы использует тот же путь для фоновых цветов и коэффициентов смешивания; геометрия фоновых слоёв, частицы, выбор скинов и HSV-модель не изменяются.

## CP-064 · 12 декабря 2026

- Палитра разделяет исходную краску `--accent-original` и контрастный `--accent`. Во время перетаскивания не запускать догоняющие переходы палитры. Маркер показывает фактический HSV с выбранной яркостью.
- Одиночная волна использует отсечение canvas. Для пересекающихся фронтов сохраняются маски. Чтобы редактор сразу принимал ввод, нажатие на slider снимает снимок перехода.
- Стартовая сцена удерживает анимацию Welcome до начала ухода заставки. Логотип, ореолы, текст и действие появляются с интервалами от `--enter-duration`. Учитываются motion level и системный reduced motion.
- Высотой раскрытия модулей управляет только motion-surfaces. Подписи графиков вынесены за пределы анимируемых столбцов. У графика ответов ограничен размер строки grid. Смену вкладки ускоряет локальный коэффициент dock, глобальная скорость не изменена.
- Проверять палитру на 390 и 1280, возврат от нулевой яркости, оба режима темы, переключение разделов и наполнение графиков за несколько дней.

### CP-066

Палитра сохраняет исходный спектр при изменении яркости. Движение маркера и раскрытие учебного пути учитывают настройки движения. В светлой теме вложенные панели не требуют повторного размытия. Границы графиков ограничивают заливку.

CP-068. Закрытая палитра использует одну копию видимого дерева для обеих тем. При открытом круге учитываются актуальные координаты маркера. Активные анимации плиток хранятся в WeakMap.

### CP-071 · стабилизация

Оболочка сохраняется при обычной навигации. Новая страница начинает движение до первого кадра, вертикальное смещение ограничено 4–8 px. IntersectionObserver заранее обрабатывает карточки за пределами видимой области. Мобильная высота использует динамический viewport без фиксации корневого скролла.

Заливка темы сохраняет исходные цвета палитры. Вместо синхронного scrollTop для каждой теневой копии обновляется положение общего слоя. Пиксельные Chrome-проверки, прокрутка и уменьшение движения прошли. Локальный замер forced layout снизился с 38–57 до 5–6 мс. p95 кадра 19–30 мс, пики до 121 мс требуют дальнейшей оптимизации. Это не обещание стабильных 60 FPS или измерение физического телефона.

### CP-071 · один фронт и Welcome-сцена · 13 декабря 2026

Повторные смены темы объединяются в один ожидающий выбор. Текущий фронт не меняет радиус скачком и не смешивается с последующим. Анимация плитки меняет opacity без растягивания. Маркеры палитры коротко интерполируются только при разрешённом движении.

Welcome использует три статически нарисованные световые поверхности с transform/opacity, без движущихся линий. Canvas обоев и снег приостановлены на Welcome, затем восстанавливают выбранные настройки. Переход к настройке использует общий easing и длительность, движение ограничено 5–10 px. Настройки motion off, minimal и системное уменьшение движения сохраняются.

Проверки: реальные пиксели клонированного UI, совпадение геометрии, очередь последнего выбора, освобождение слоёв, уменьшение движения, 24 переключения, перетаскивание цвета и мобильная палитра. Изолированный Chrome frame sample: p95 36 ms, максимум 65 ms; это не подтверждение стабильных 60 FPS на всех устройствах.

## CP-073 · 14 декабря 2026

Предпросмотр motion включает навигацию, карточки и раскрываемый элемент. Для spring и airy заданы отдельные траектории; взаимодействие повторяет сцену. При быстром изменении темы активный фронт сохраняет свою длительность, последний запрос ждёт его завершения. Сценарий 24 переключений и Chrome-проверка сохранения пресета прошли. Это не подтверждает частоту кадров на физическом телефоне.

Первый запуск длится 5,4–7,2 секунды по существующему motion timing. Сцена проходит через тёмный фон, дугу, световые слои, рисование монограммы и заголовок. Настройка reduced motion и уже просмотренная заставка сохранены. Тест проверил длительность, завершение и возврат к странице. Это промежуточное развитие сцены, не окончательная визуальная приёмка.

## CP-074 · 14 декабря 2026 · ожидает приёмки

- Для сайта сохранены раскладка и длительность заставки CP-073. Только Android получает сцену с горизонтом и импульсом на 8–9 секунд и плитки быстрых действий. Референс длится 8,82 с. Проверено в Chrome с идентификатором Android WebView, без физического устройства.
- Убрана кнопка возврата и повторное подключение готового ИИ в онбординге. Обновлены переходы, контраст полей и материалы. Предпросмотр движения разыгрывает навигацию, меню, смену палитры и подтверждение.
- Каждое переключение запускает свою волну. Прежняя проверка одной волны заменена проверкой двух, трёх и четырёх фронтов с сохранением проверок пикселей. Два размера 1280 и 2560, серия 24 переключений и очистка прошли. При записи серии p95 66 мс. Стабильная частота кадров не подтверждена.

CP-074. В рекомендациях наведение и фокус внутри карточки используют заливку и границу курса без смещения содержимого. При уходе указателя сохраняется выделение клавиатурного фокуса.

CP-074 продолжение. Одиночная палитровая волна использует контур круга и его дополнение. При нескольких волнах сохраняется общий SVG mask. Повторное нажатие планирует один кадр на все активные волны. Четыре разных многослойных значка нижней навигации показывают главную, путь, код и статистику. Сетка дополнительных навигационных плиток удалена.
