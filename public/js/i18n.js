/* Interface texts in Russian and English. t('key', {param}) fills {param} placeholders. */
(function () {
  const dict = {
    ru: {
      title: 'Мебель на заказ — планировщик комнаты',
      brand: 'Мебель на заказ',
      subtitle: 'Планировщик комнаты',
      room: 'Комната',
      width: 'Ширина, см',
      length: 'Длина, см',
      height: 'Высота, см',
      apply: 'Применить',
      furniture: 'Мебель',
      catalog: 'Из каталога',
      custom: 'Своя мебель',
      name: 'Название',
      add: 'Добавить',
      onPlan: 'На плане',
      empty: 'Пока пусто. Добавьте мебель слева.',
      rotate: 'Повернуть на 90°',
      findPlace: 'Найти место',
      remove: 'Удалить',
      save: 'Сохранить',
      selected: 'Выбранный предмет',
      hint: 'Перетаскивайте мебель мышью. R — поворот, Delete — удалить.',
      order: 'Заявка',
      clientName: 'Ваше имя',
      phone: 'Телефон',
      comment: 'Комментарий',
      send: 'Отправить заявку',
      lang: 'EN',
      cm: 'см',
      // messages
      'err.size': 'Размеры должны быть целыми числами от 1 до 3000 см.',
      'err.name': 'Введите название мебели.',
      'err.wall.left': 'выходит за левую стену на {cm} см',
      'err.wall.right': 'выходит за правую стену на {cm} см',
      'err.wall.top': 'выходит за верхнюю стену на {cm} см',
      'err.wall.bottom': 'выходит за нижнюю стену на {cm} см',
      'err.overlap': 'пересекается с «{name}»',
      'err.height': 'выше потолка на {cm} см',
      'err.item': '«{name}»: {reasons}',
      'err.dropReverted': '«{name}» нельзя поставить сюда: {reasons}. Предмет возвращён на место.',
      'err.rotate': '«{name}» нельзя повернуть: {reasons}.',
      'err.noPlace.height': 'Для «{name}» нет места: выше потолка на {cm} см.',
      'err.noPlace.room': 'Для «{name}» нет места: комнате не хватает {parts}.',
      'err.noPlace.roomW': '{cm} см по ширине',
      'err.noPlace.roomL': '{cm} см по длине',
      'err.noPlace.space': 'Для «{name}» нет места: не хватает {cm} см свободного пространства.',
      'ok.placed': '«{name}» поставлен на место.',
      'ok.allGood': 'Все предметы стоят правильно.',
      'ok.roomApplied': 'Размеры комнаты обновлены.',
      'err.order.empty': 'Добавьте на план хотя бы один предмет.',
      'err.order.invalid': 'Сначала исправьте мебель, подсвеченную красным.',
      'err.order.contacts': 'Укажите имя и телефон.',
      'err.order.server': 'Не удалось отправить заявку. Попробуйте ещё раз.',
      'ok.order': 'Заявка №{id} отправлена. Мы свяжемся с вами.',
      'err.catalog': 'Не удалось загрузить каталог.',
      view3d: '3D-вид',
      userHeight: 'Ваш рост, см (для 3D-прогулки)',
      'err.userHeight': 'Рост должен быть целым числом от 50 до 250 см.',
      'v3d.height': 'Рост, см',
      'v3d.eye': 'Глаза на высоте {cm} см.',
      'v3d.overview': 'Обзор',
      'v3d.walk': 'Войти в комнату',
      'v3d.close': 'Закрыть',
      'v3d.hintOverview': 'Тяните мышью — вращать, колесо — приблизить. «Войти в комнату» — прогулка внутри.',
      'v3d.hintWalk': 'Щёлкните по сцене и двигайте мышью, чтобы смотреть. WASD или стрелки — идти, Shift — быстрее, Esc — отпустить мышь / выйти.',
      'v3d.noWebgl': 'Браузер не поддерживает WebGL, 3D-вид недоступен.',
    },
    en: {
      title: 'Custom furniture — room planner',
      brand: 'Custom furniture',
      subtitle: 'Room planner',
      room: 'Room',
      width: 'Width, cm',
      length: 'Length, cm',
      height: 'Height, cm',
      apply: 'Apply',
      furniture: 'Furniture',
      catalog: 'From catalogue',
      custom: 'Custom item',
      name: 'Name',
      add: 'Add',
      onPlan: 'On the plan',
      empty: 'Nothing yet. Add furniture on the left.',
      rotate: 'Rotate 90°',
      findPlace: 'Find a place',
      remove: 'Remove',
      save: 'Save',
      selected: 'Selected item',
      hint: 'Drag furniture with the mouse. R rotates, Delete removes.',
      order: 'Order',
      clientName: 'Your name',
      phone: 'Phone',
      comment: 'Comment',
      send: 'Send order',
      lang: 'RU',
      cm: 'cm',
      'err.size': 'Sizes must be whole numbers from 1 to 3000 cm.',
      'err.name': 'Enter the item name.',
      'err.wall.left': 'goes {cm} cm past the left wall',
      'err.wall.right': 'goes {cm} cm past the right wall',
      'err.wall.top': 'goes {cm} cm past the top wall',
      'err.wall.bottom': 'goes {cm} cm past the bottom wall',
      'err.overlap': 'overlaps “{name}”',
      'err.height': 'is {cm} cm taller than the ceiling',
      'err.item': '“{name}”: {reasons}',
      'err.dropReverted': '“{name}” can’t go here: {reasons}. Moved back.',
      'err.rotate': '“{name}” can’t be rotated: {reasons}.',
      'err.noPlace.height': 'No place for “{name}”: {cm} cm taller than the ceiling.',
      'err.noPlace.room': 'No place for “{name}”: the room is short by {parts}.',
      'err.noPlace.roomW': '{cm} cm in width',
      'err.noPlace.roomL': '{cm} cm in length',
      'err.noPlace.space': 'No place for “{name}”: {cm} cm of free space is missing.',
      'ok.placed': '“{name}” has been placed.',
      'ok.allGood': 'Everything fits.',
      'ok.roomApplied': 'Room size updated.',
      'err.order.empty': 'Add at least one item to the plan.',
      'err.order.invalid': 'Fix the furniture highlighted in red first.',
      'err.order.contacts': 'Enter your name and phone.',
      'err.order.server': 'Could not send the order. Please try again.',
      'ok.order': 'Order #{id} sent. We will contact you.',
      'err.catalog': 'Could not load the catalogue.',
      view3d: '3D view',
      userHeight: 'Your height, cm (for the 3D walk)',
      'err.userHeight': 'Height must be a whole number from 50 to 250 cm.',
      'v3d.height': 'Height, cm',
      'v3d.eye': 'Eyes at {cm} cm.',
      'v3d.overview': 'Overview',
      'v3d.walk': 'Enter the room',
      'v3d.close': 'Close',
      'v3d.hintOverview': 'Drag to rotate, wheel to zoom. “Enter the room” to walk inside.',
      'v3d.hintWalk': 'Click the scene and move the mouse to look. WASD or arrows to walk, Shift to run, Esc to release the mouse / exit.',
      'v3d.noWebgl': 'This browser has no WebGL, the 3D view is unavailable.',
    },
  };

  let lang = 'ru';
  try {
    const saved = localStorage.getItem('lang');
    if (saved === 'ru' || saved === 'en') lang = saved;
  } catch { /* storage unavailable: keep default */ }

  function t(key, params) {
    let s = (dict[lang] && dict[lang][key]) || dict.ru[key] || key;
    if (params) for (const k in params) s = s.split('{' + k + '}').join(params[k]);
    return s;
  }

  function apply() {
    document.documentElement.lang = lang;
    document.title = t('title');
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      el.title = t(el.dataset.i18nTitle);
    });
  }

  function setLang(next) {
    lang = next;
    try { localStorage.setItem('lang', lang); } catch { /* ignore */ }
    apply();
  }

  window.I18n = { t, apply, setLang, get lang() { return lang; } };
})();
