'use strict';
// The index is built once, on demand, from the same data as the offline screens.
window.TripSearch = function createTripSearch({ days, places, lodgings, phrases, dishes, terms, guide, topics, screens, areas, cityName, dateLabel }) {
  const normalize = window.PlannerCore.normalizeSearch;
  const entries = [];
  const topicsByQuery = {
    'guide/money-insurance':['помощь','скорая','скорая помощь','полиция','экстренные телефоны','119','110'],
    'guide/transport-ic':['метро','карта suica','проездной'],
    'guide/transport-flights':['авиабилеты','пересадка в китае','перелёт'],
    'guide/transport-bags':['багаж','чемоданы','доставка багажа'],
    'guide/transport-nikko':['поезд в никко','поезд никко','поезда никко','автобус никко'],
    'guide/connectivity':['связь','интернет','esim','сим карта'],
    'guide/visa':['виза','визовый центр'],
    'guide/entry-japan':['въезд','visit japan web'],
    'reference/phrases':['японские фразы','перевод'],
    'reference/terms':['словарь'],
    'settings':['офлайн','без интернета','установка','тёмная тема']
  };
  function add(result, aliases = [], text = '', group = result.hash) {
    const names = [result.title, ...aliases, ...(topicsByQuery[result.hash] || [])].filter(Boolean).map(normalize);
    entries.push({ result, names, text: names.join(' ') + ' ' + normalize(text), group });
  }

  for (const [title, hash, icon] of screens) add({ title, hash, icon, label: 'Поездка' });
  for (const [title, hash, icon] of topics) add({ title, hash, icon, label: 'Гид' });
  for (const group of phrases.groups) for (const phrase of group.items) {
    add({ title: phrase.meaning, label: 'Разговорник · ' + phrase.ja, shortLabel: 'Разговорник · ' + group.title, icon: 'people',
      hash: 'reference/phrases/' + encodeURIComponent(phrase.meaning) }, [phrase.ja, phrase.romaji, phrase.ru]);
  }
  for (const dish of dishes) {
    add({ title: dish.name, label: 'Еда Японии · ' + dish.ja + ' · ' + dish.romaji, shortLabel: 'Еда Японии', icon: 'bowl',
      hash: 'reference/food/' + dish.id }, [dish.id, dish.ja, dish.romaji, ...(dish.aliases || []), dish.name.replace(/э/g, 'е')],
      dish.ingredients.join(' '), 'word/' + dish.name);
  }
  for (const term of terms) {
    add({ title: term.name, label: 'Словарь · ' + term.meaning, shortLabel: 'Словарь', icon: 'book',
      hash: 'reference/terms/' + encodeURIComponent(term.name) }, term.aliases, '', 'word/' + term.name);
  }
  lodgings.forEach((hotel, i) => {
    const city = cityName(hotel.city);
    add({ title: hotel.preferred, label: 'Отель · ' + city + ' · ' + dateLabel(hotel.checkin), icon: 'bed',
      hash: 'lodging/' + i }, [hotel.address, 'отель ' + city, 'адрес ' + city, 'адрес отеля ' + city], hotel.access);
  });
  for (const day of days) {
    const date = dateLabel(day.date);
    const [, month, number] = day.date.split('-');
    const dates = [date, day.date, number + '.' + month, Number(number) + '.' + month];
    for (const [i, variant] of day.variants.entries()) {
      const hash = 'itinerary/all/' + day.date + '/' + variant.id;
      const title = i ? variant.label : day.title;
      const city = areas[variant.city || day.city];
      const route = { date:day.date, variant:variant.id };
      add({ ...route, title: date + ' · ' + title, hash, icon: 'calendar', label: city + ' · ' + variant.blocks[0].at },
        [title, variant.label, ...dates], city);
      if (variant.blocks.some(block => block.place_ids?.length)) {
        add({ ...route, title:'Еда по пути · ' + date, hash:'places/day/' + day.date + '/' + variant.id,
          icon:'bowl', label:variant.label }, ['еда ' + date, date + ' еда', 'где поесть ' + date, 'где поесть', 'поесть', 'еда']);
      }
      for (const block of variant.blocks) {
        const point = variant.map_points[block.point];
        const aliases = [point?.name, block.at];
        if (block.hotel_address) aliases.push('багаж ' + cityName(block.hotel_address));
        add({ ...route, title: block.title, hash: hash + '/' + block.at, icon: 'route',
          label: date + ' · ' + city + ' · ' + block.at }, aliases,
          [date, city, point?.query, block.note, block.detail, block.notice?.label, block.notice?.text].join(' '), hash);
      }
    }
  }
  for (const place of places) {
    add({ place:place.id, dates:place.dates, title:place.name, icon:'bowl', label:cityName(place.city) + ' · ' + place.category },
      [place.name_ja], place.indexText, 'place/' + place.id);
  }
  for (const item of guide) {
    add({ hash: 'guide/' + item.key, title: item.label, label: 'Гид', icon: 'book' }, [], item.text);
  }

  return function find(query, day, plan, dated) {
    const value = normalize(query);
    if (!value) return [];
    const words = value.split(' ');
    const ranked = Array.from({length:12}, () => []);
    const short = /^[a-zа-я]{1,2}$/.test(value);
    for (const { result, names, text, group } of entries) {
      if (dated && result.date !== day.date && !result.dates?.includes(day.date)) continue;
      if (short && value.length === 1 && !names[0].startsWith(value)) continue;
      if (!words.every(word => text.includes(word))) continue;
      // A long chapter can contain unrelated words far apart.
      const phrase = text.includes(value);
      if (!phrase && result.hash?.startsWith('guide/') && !words.every(word => names[0].includes(word))) continue;
      const rank = names.includes(value) ? 0
        : names[0].startsWith(value) ? 1
        : names.some(name => name.startsWith(value)) ? 2
        : names.some(name => name.includes(value)) ? 3 : phrase ? 4 : 5;
      const onRoute = result.date === day.date && result.variant === plan.id;
      ranked[rank * 2 + (onRoute ? 0 : 1)].push({ result, group });
    }
    const seen = new Set();
    const matches = [];
    for (const bucket of ranked) for (const { result, group } of bucket) {
      if (seen.has(group)) continue;
      seen.add(group);
      matches.push(short && result.shortLabel ? { ...result, label: result.shortLabel } : result);
    }
    return matches;
  };
};
