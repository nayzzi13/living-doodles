'use strict';
// Три мови: українська, англійська, російська. Кнопка перемикає їх по колу на льоту.

const TEXTS = {
  uk: {
    title: 'Живі каракулі',
    canvas: 'Сторінка зошита. Малюй на ній мишкою або пальцем, і малюнок оживе.',
    other: 'EN', toOther: 'Switch to English',
    mute: 'Вимкнути звук', unmute: 'Увімкнути звук', undo: 'Прибрати останню лінію',
    go: 'Оживити', home: 'Назад до каракуль', pens: 'Фломастери', pen: 'Фломастер: ',
    more: 'Намалювати свого', race: 'Перегони', results: 'Фінал', boardLabel: 'Результати перегонів', again: 'Ще раз', done: 'Досить',
    fail: 'Цей браузер не вміє WebGL2, без нього каракулі не оживуть. Відкрий сторінку в Chrome, Edge, Firefox або Safari 15 і новіших.',
    hintDraw: 'Намалюй когось або напиши своє ім’я. Крапки всередині стануть очима.',
    hintLive: 'Кожного можна взяти, кинути або тицьнути.',
    hintSmall: 'Замало. Намалюй більшу фігуру.',
    hintEraser: 'Гумка стирає каракулі. Потягни її.',
    ready: 'Руш!', sec: ' с', dnf: 'не добіг', comma: ',',
    grades: ['12', '10', '8', '6', '4', '3'],
    inks: ['червоний', 'помаранчевий', 'жовтий', 'зелений', 'блакитний', 'синій', 'фіолетовий', 'рожевий', 'чорний'],
    eraser: 'ГУМКА',
    classwork: 'Класна робота', topic: 'Тема: живі каракулі', num: '№ 56', answer: 'Відповідь: 10.', scold: 'Не малюй у зошиті!',
    names: {
      walk: ['Цибатик', 'Тупцик', 'Швендя', 'Дибалик', 'Гопак', 'Шкандибка', 'Біжко', 'Чалапко'],
      side: ['Тупотун', 'Гасайко', 'Копитко', 'Шкряботун', 'Дріботун', 'Чвалайко'],
      fly: ['Пурхавка', 'Лопотун', 'Дзижчик', 'Махайло', 'Фуркало', 'Вітрогон'],
      hop: ['Плигайло', 'Гопця', 'Стрибунець', 'Пружинко', 'Гецало'],
      roll: ['Пампух', 'Колобзик', 'Дзиґа', 'Галушка', 'Котигорошко', 'Вареник'],
      worm: ['Повзунець', 'Ковбаска', 'Вужик', 'Макаронина', 'Лінивко'],
    },
    about: {
      walk: v => `Ніг: 2. Топає в такт, ${v} см за секунду.`,
      side: (v, n) => `Ніг: ${n}. Гасає риссю, ${v} см за секунду.`,
      fly: () => 'Крила більші за ноги, тому літає.',
      hop: (v, n) => n ? 'Нога одна, тому стрибає.' : 'Ніг нема, тому стрибає.',
      roll: () => 'Кругле й без ніг, тому котиться.',
      worm: () => 'Довге й без ніг, тому повзе.',
      eye: ' Око одне, зате велике.', eyes: n => ` Очей: ${n}, бачить усе.`,
    },
    today(d) {
      const O = ['', 'Перше', 'Друге', 'Третє', 'Четверте', 'П’яте', 'Шосте', 'Сьоме', 'Восьме', 'Дев’яте', 'Десяте', 'Одинадцяте', 'Дванадцяте', 'Тринадцяте', 'Чотирнадцяте', 'П’ятнадцяте', 'Шістнадцяте', 'Сімнадцяте', 'Вісімнадцяте', 'Дев’ятнадцяте', 'Двадцяте'];
      const M = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'], n = d.getDate();
      return (n <= 20 ? O[n] : n === 30 ? 'Тридцяте' : (n > 30 ? 'Тридцять ' : 'Двадцять ') + O[n % 10].toLowerCase()) + ' ' + M[d.getMonth()];
    },
  },
  en: {
    title: 'Living Doodles',
    canvas: 'A notebook page. Draw on it with a mouse or a finger and the drawing comes to life.',
    other: 'РУС', toOther: 'Переключить на русский',
    mute: 'Turn sound off', unmute: 'Turn sound on', undo: 'Remove the last line',
    go: 'Bring to life', home: 'Back to the doodles', pens: 'Felt-tip pens', pen: 'Pen: ',
    more: 'Draw your own', race: 'Race', results: 'Results', boardLabel: 'Race results', again: 'Race again', done: 'Done',
    fail: 'This browser has no WebGL2, and the doodles can’t come alive without it. Open the page in Chrome, Edge, Firefox, or Safari 15 and newer.',
    hintDraw: 'Draw somebody, or write your name. Dots inside become eyes.',
    hintLive: 'Pick them up, throw them, poke them.',
    hintSmall: 'Too small. Draw something bigger.',
    hintEraser: 'The eraser wipes doodles out. Drag it.',
    ready: 'Go!', sec: ' s', dnf: 'did not finish', comma: '.',
    grades: ['A+', 'A', 'B', 'C', 'D', 'E'],
    inks: ['red', 'orange', 'yellow', 'green', 'light blue', 'blue', 'purple', 'pink', 'black'],
    eraser: 'ERASER',
    classwork: 'Classwork', topic: 'Topic: living doodles', num: 'No. 56', answer: 'Answer: 10.', scold: 'No doodling in class!',
    names: {
      walk: ['Longshanks', 'Stompy', 'Moseley', 'Stilts', 'Twostep', 'Hobble', 'Jogger', 'Waddles'],
      side: ['Clatter', 'Scamper', 'Hoofy', 'Scratchy', 'Pitpat', 'Gallop'],
      fly: ['Flutter', 'Flapjack', 'Buzzby', 'Swoop', 'Whirly', 'Breezy'],
      hop: ['Boing', 'Hopscotch', 'Bouncer', 'Springy', 'Pogo'],
      roll: ['Donut', 'Roly', 'Spinner', 'Dumpling', 'Peabody', 'Meatball'],
      worm: ['Crawley', 'Sausage', 'Wiggles', 'Noodle', 'Slowpoke'],
    },
    about: {
      walk: v => `Two legs. Walks to the beat at ${v} cm a second.`,
      side: (v, n) => `Legs: ${n}. Trots at ${v} cm a second.`,
      fly: () => 'The wings are bigger than the legs, so it flies.',
      hop: (v, n) => n ? 'Only one leg, so it hops.' : 'No legs at all, so it hops.',
      roll: () => 'Round with no legs, so it rolls.',
      worm: () => 'Long with no legs, so it crawls.',
      eye: ' One eye, but a big one.', eyes: n => ` Eyes: ${n}. Nothing gets past it.`,
    },
    today: d => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }),
  },
  ru: {
    title: 'Живые каракули',
    canvas: 'Страница тетради. Рисуй на ней мышкой или пальцем, и рисунок оживёт.',
    other: 'УКР', toOther: 'Перемкнути на українську',
    mute: 'Выключить звук', unmute: 'Включить звук', undo: 'Убрать последнюю линию',
    go: 'Оживить', home: 'Назад к каракулям', pens: 'Фломастеры', pen: 'Фломастер: ',
    more: 'Нарисовать своего', race: 'Гонки', results: 'Финал', boardLabel: 'Результаты гонки', again: 'Ещё раз', done: 'Хватит',
    fail: 'Этот браузер не умеет WebGL2, без него каракули не оживут. Открой страницу в Chrome, Edge, Firefox или Safari 15 и новее.',
    hintDraw: 'Нарисуй кого-нибудь или напиши своё имя. Точки внутри станут глазами.',
    hintLive: 'Каждого можно взять, бросить или ткнуть.',
    hintSmall: 'Маловато. Нарисуй фигуру побольше.',
    hintEraser: 'Ластик стирает каракули. Потяни его.',
    ready: 'Марш!', sec: ' с', dnf: 'не добежал', comma: ',',
    grades: ['5+', '5', '4', '3', '2', '1'],
    inks: ['красный', 'оранжевый', 'жёлтый', 'зелёный', 'голубой', 'синий', 'фиолетовый', 'розовый', 'чёрный'],
    eraser: 'ЛАСТИК',
    classwork: 'Классная работа', topic: 'Тема: живые каракули', num: '№ 56', answer: 'Ответ: 10.', scold: 'Не рисуй в тетради!',
    names: {
      walk: ['Голенастик', 'Топотушка', 'Шатайка', 'Ходулькин', 'Плясун', 'Ковыляка', 'Бегунок', 'Шлёпик'],
      side: ['Топотун', 'Скакунок', 'Копытце', 'Царапка', 'Дробик', 'Галопчик'],
      fly: ['Порхушка', 'Хлопунчик', 'Жужжик', 'Махалкин', 'Вертушка', 'Ветерок'],
      hop: ['Прыгайка', 'Гопля', 'Попрыгун', 'Пружинка', 'Скок-Поскок'],
      roll: ['Пончик', 'Колобок', 'Юла', 'Фрикаделька', 'Горошек', 'Пельмень'],
      worm: ['Ползунок', 'Сосиска', 'Ужик', 'Макаронина', 'Ленивчик'],
    },
    about: {
      walk: v => `Ног: 2. Топает в такт, ${v} см в секунду.`,
      side: (v, n) => `Ног: ${n}. Бежит рысью, ${v} см в секунду.`,
      fly: () => 'Крылья больше ног, поэтому летает.',
      hop: (v, n) => n ? 'Нога одна, поэтому прыгает.' : 'Ног нет, поэтому прыгает.',
      roll: () => 'Круглое и без ног, поэтому катится.',
      worm: () => 'Длинное и без ног, поэтому ползёт.',
      eye: ' Глаз один, зато большой.', eyes: n => ` Глаз: ${n}, видит всё.`,
    },
    today(d) {
      const O = ['', 'Первое', 'Второе', 'Третье', 'Четвёртое', 'Пятое', 'Шестое', 'Седьмое', 'Восьмое', 'Девятое', 'Десятое', 'Одиннадцатое', 'Двенадцатое', 'Тринадцатое', 'Четырнадцатое', 'Пятнадцатое', 'Шестнадцатое', 'Семнадцатое', 'Восемнадцатое', 'Девятнадцатое', 'Двадцатое'];
      const M = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'], n = d.getDate();
      return (n <= 20 ? O[n] : n === 30 ? 'Тридцатое' : (n > 30 ? 'Тридцать ' : 'Двадцать ') + O[n % 10].toLowerCase()) + ' ' + M[d.getMonth()];
    },
  },
};

const Lang = (() => {
  const KEY = 'karakuli.lang', ORDER = Object.keys(TEXTS);
  // ?lang=en у посиланні, потім минулий вибір, потім мова браузера
  const guess = () => {
    let s = new URLSearchParams(location.search).get('lang');
    try { s = s || localStorage.getItem(KEY); } catch (e) { /* без пам'яті теж можна */ }
    const b = navigator.language || '';
    return ORDER.includes(s) ? s : /^uk\b/i.test(b) ? 'uk' : /^(ru|be|kk|ky)\b/i.test(b) ? 'ru' : 'en';
  };
  let id = guess();
  // підписи в розмітці: data-t — текст, data-a — aria-label
  function apply() {
    document.documentElement.lang = id; document.title = tr('title');
    document.querySelectorAll('[data-t]').forEach(e => { e.textContent = tr(e.dataset.t); });
    document.querySelectorAll('[data-a]').forEach(e => { e.setAttribute('aria-label', tr(e.dataset.a)); });
  }
  // те саме ім'я іншою мовою
  function name(type, s) {
    for (const l of Object.values(TEXTS)) { const i = (l.names[type] || []).indexOf(s); if (i >= 0) return TEXTS[id].names[type][i]; }
    return s;
  }
  return {
    apply, name, get id() { return id; },
    flip() { id = ORDER[(ORDER.indexOf(id) + 1) % ORDER.length]; try { localStorage.setItem(KEY, id); } catch (e) { /* нічого */ } apply(); },
  };
})();
const tr = k => TEXTS[Lang.id][k];
