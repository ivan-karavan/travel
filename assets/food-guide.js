(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.FoodGuide=factory();
}(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normalize=value=>String(value??'').normalize('NFKD').replace(/([a-z])[\u0300-\u036f]+/gi,'$1').normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/э/g,'е').trim();
  const plate='<ellipse cx="140" cy="105" rx="110" ry="44" fill="#f2ead8" stroke="#b6ab92" stroke-width="2"/><ellipse cx="140" cy="103" rx="96" ry="34" fill="#fff9e9" stroke="#d5c9b3"/>';
  const greens=(x=140,y=80)=>`<g fill="#609568"><ellipse cx="${x}" cy="${y}" rx="17" ry="6" transform="rotate(-25 ${x} ${y})"/><ellipse cx="${x+12}" cy="${y-4}" rx="14" ry="5" transform="rotate(25 ${x+12} ${y-4})"/></g>`;
  function noodles(color,width,x=91,y=80){return `<g fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round">${[0,1,2,3,4].map(i=>`<path d="M${x} ${y+i*7}c22-14 40 14 65 0s35-3 25 7"/>`).join('')}</g>`;}
  function bowl(broth,body='#a9654e',inside='') {return `<path d="M43 96Q57 152 140 155Q223 152 237 96Z" fill="${body}" stroke="#745342" stroke-width="2"/><ellipse cx="140" cy="96" rx="97" ry="39" fill="#eadfc9" stroke="#745342" stroke-width="2"/><ellipse cx="140" cy="95" rx="87" ry="31" fill="${broth}"/>${inside}<path d="M64 127q76 33 151 0" fill="none" stroke="#e7b6a0" stroke-width="3" opacity=".55"/>`;}
  const egg='<ellipse cx="186" cy="88" rx="18" ry="24" fill="#fff7de" stroke="#c5ac83" transform="rotate(25 186 88)"/><ellipse cx="186" cy="89" rx="10" ry="13" fill="#edb349" transform="rotate(25 186 89)"/>';
  const cutlet=()=>plate+'<path d="M54 95q12-43 71-32q45 8 42 39q-4 30-58 24q-44 0-55-31" fill="#ca8b47" stroke="#9b6634" stroke-width="2"/>'+[78,96,114,132,150].map(x=>`<path d="M${x} 71l-4 47" stroke="#f5d6a5" stroke-width="6"/>`).join('')+'<g stroke="#8dab6f" stroke-width="3"><path d="m172 76 31 42m-23-48 12 49m-6-52 27 43m-10-43-4 49m13-42-9 42"/></g><path d="m203 124 22-18-4 24Z" fill="#edc85d"/>';
  const nigiri=(x,y,color='#df8e66')=>`<ellipse cx="${x}" cy="${y+12}" rx="29" ry="16" fill="#fff9e9" stroke="#d6cbb6"/><path d="M${x-32} ${y+3}q5-17 26-13l37 4-2 17q-28-12-61 0Z" fill="${color}" stroke="#bc7159"/><path d="m${x-16} ${y-6} 12 12m6-11 12 13" stroke="#f7c49b" stroke-width="3"/>`;
  const riceBowl=(inside,body='#658e9a')=>bowl('#f4e8c8',body,inside);
  const drawings={
    coffee:()=>'<ellipse cx="136" cy="127" rx="98" ry="25" fill="#d2c2a8"/><path d="M194 64q56-14 40 22-9 20-40 16" stroke="#99624a" stroke-width="14" fill="none"/><path d="M65 53q3 87 69 84t71-84" fill="#ba7454"/><ellipse cx="135" cy="53" rx="70" ry="25" fill="#fff5df"/><ellipse cx="135" cy="55" rx="61" ry="19" fill="#754933"/><path d="M134 67q-44-26-12-20l12 5q20-16 29-5t-29 20" fill="#efd5aa"/>',
    egg:()=>plate+[0,1,2,3].map(i=>`<g transform="translate(${52+i*42} ${93-i*4}) rotate(-9)"><rect y="-27" width="48" height="52" rx="12" fill="#efb751" stroke="#c58543" stroke-width="3"/><path d="M6-4h35M8 8h32" stroke="#ffe597" stroke-width="6"/></g>`).join('')+greens(210,119),
    onigiri:()=>plate+[67,145].map((x,i)=>`<g transform="translate(${x} ${i?9:-3})"><path d="M5 88l25-44q14-24 31 0l28 47q13 28-15 30H18Q-9 122 5 88" fill="#fffae9" stroke="#bcad96" stroke-width="3"/><rect x="26" y="79" width="40" height="44" rx="3" fill="#395047"/><path d="M25 67h5m21-9 3 6m14 14-4 3" stroke="#dbcdb4" stroke-width="5"/></g>`).join(''),
    curry:()=>plate+'<ellipse cx="141" cy="98" rx="90" ry="28" fill="#a86735"/><path d="M52 93q36-73 100-23l-35 42q-43 9-65-19" fill="#fcf5dd"/><path d="m148 86 21-8 12 16-21 7m37-15 17 10-16 16-14-12" fill="#df9346"/>'+greens(103,64),
    omurice:()=>plate+'<ellipse cx="141" cy="104" rx="90" ry="27" fill="#96513b"/><path d="M63 101q25-81 134-28l24 33q-115 30-158-5" fill="#edb64b"/><path d="m98 72 9 23 22-29 19 29 24-20" stroke="#c85a39" stroke-width="9" stroke-linecap="round" fill="none"/>'+greens(185,101),
    rice:()=>riceBowl('<path d="M65 100Q75 45 136 58t76 37q-61 36-147 5" fill="#ead5a9"/>'+[90,128,168].map(x=>`<ellipse cx="${x}" cy="87" rx="18" ry="10" fill="#b1825d" stroke="#906547" stroke-width="3"/>`).join('')+greens(132,75)),
    grill:()=>'<ellipse cx="140" cy="103" rx="119" ry="48" fill="#6a5a51"/><ellipse cx="140" cy="97" rx="110" ry="41" fill="#413c39"/><ellipse cx="123" cy="92" rx="71" ry="36" fill="#97573c"/><path d="m95 66-17 42m51-48-25 64m62-55-27 53m49-36-16 29" stroke="#693a30" stroke-width="7"/>'+greens(209,94),
    bento:()=>'<rect x="33" y="32" width="214" height="111" rx="13" fill="#783b33"/><rect x="40" y="38" width="99" height="96" rx="7" fill="#fff6e2"/><circle cx="89" cy="86" r="13" fill="#c15543"/><path d="M148 39h90v43h-90Z" fill="#697356"/><path d="m159 59 65 3" stroke="#e4946c" stroke-width="25" stroke-linecap="round"/><rect x="149" y="91" width="47" height="42" rx="6" fill="#eaba4d"/>'+greens(215,110),
    croquette:()=>plate+[95,172].map(x=>`<ellipse cx="${x}" cy="88" rx="49" ry="33" transform="rotate(-25 ${x} 88)" fill="#d49550" stroke="#9e613d" stroke-width="4"/><path d="M${x-25} 89l21-13 9 20 24-19" stroke="#f1bc72" stroke-width="5" fill="none"/>`).join('')+greens(205,113),
    bread:()=>plate+'<path d="M64 101q10 40 78 35t74-35" fill="#c97d44"/><path d="M67 101h142" stroke="#e39378" stroke-width="18" stroke-linecap="round"/><path d="M58 93q5-53 77-54t85 54q-91 21-162 0" fill="#dda35e"/><path d="m103 48-23 27m66-30-28 35m62-27-22 26" stroke="#f5d399" stroke-width="8" stroke-linecap="round"/>',
    gyoza:()=>plate+[53,94,135,176].map(x=>`<g transform="translate(${x} 66) rotate(12)"><path d="M3 42Q-3-18 65 0q1 48-62 42" fill="#e9c384" stroke="#ae7546" stroke-width="3"/><path d="m10 13 10 7m-1-16 10 9m5-13 5 8" stroke="#fff1d2" stroke-width="6"/></g>`).join(''),
    ramen:()=>bowl('#b98a53','#af6754',noodles('#f3d37e',3)+'<ellipse cx="99" cy="80" rx="21" ry="15" fill="#e2ac8c" stroke="#b5775a"/><path d="M87 80q15-12 24 0q-10 12-17 0" fill="none" stroke="#bc7d62" stroke-width="3"/>'+greens(143,76)+egg),
    tsukemen:()=>'<ellipse cx="105" cy="112" rx="87" ry="36" fill="#f0e5cf" stroke="#bcae91"/>'+noodles('#e4bf64',4,48,90)+'<path d="M185 103q5 40 39 40t37-40Z" fill="#9d5a48" stroke="#67483c" stroke-width="2"/><ellipse cx="223" cy="102" rx="39" ry="23" fill="#d5b68f" stroke="#67483c"/><ellipse cx="223" cy="102" rx="31" ry="17" fill="#76503d"/>'+greens(214,101),
    soba:()=>'<rect x="28" y="58" width="205" height="84" rx="10" fill="#a27a4d" stroke="#765c3f" stroke-width="3"/>'+[45,60,75,90,105,120,135,150,165,180,195,210].map(x=>`<path d="M${x} 65v69" stroke="#c9a771" stroke-width="3"/>`).join('')+noodles('#8f7a5a',4,72,78)+'<path d="M215 121q3 27 24 27t24-27Z" fill="#586e69"/><ellipse cx="239" cy="120" rx="26" ry="14" fill="#624834"/>'+greens(121,69),
    udon:()=>bowl('#bd9c66','#7f9b9d',noodles('#fff0c8',7)+'<ellipse cx="95" cy="78" rx="20" ry="11" fill="#f4cfc2" transform="rotate(-25 95 78)"/><ellipse cx="95" cy="78" rx="15" ry="7" fill="#fff4df" transform="rotate(-25 95 78)"/>'+greens(168,80)),
    sushi:()=>'<rect x="23" y="56" width="237" height="92" rx="12" fill="#556e69"/>'+nigiri(83,88)+nigiri(153,89,'#b86765')+'<ellipse cx="219" cy="101" rx="22" ry="25" fill="#384e40"/><ellipse cx="219" cy="100" rx="17" ry="19" fill="#fff4da"/><ellipse cx="219" cy="99" rx="8" ry="10" fill="#d58b70"/>',
    sashimi:()=>plate+'<path d="m60 107 57-55q68 2 96 63q-96 30-153-8Z" fill="#77a06c"/>'+[73,99,125,151,177].map((x,i)=>`<path d="m${x} ${83+i%2*4} 27-11 9 36-26 8Z" fill="${i<3?'#df916a':'#b96c67'}" stroke="#f6c39d" stroke-width="2"/>`).join(''),
    kakinoha:()=>plate+'<path d="M47 85q9-17 31-15l47 8-3 44-57 8-18-15Z" fill="#5b8757" stroke="#426640" stroke-width="2"/><path d="m51 88 64 25m-41-17 3-19m14 26 15 14" fill="none" stroke="#9db47c"/><path d="M140 112q-6-53 45-53q50 7 47 66-47 20-92-13Z" fill="#9db570"/><rect x="153" y="89" width="65" height="30" rx="4" fill="#fff4d8" stroke="#d0c3a7"/><path d="M152 83q32-8 67 0v15q-33-5-67 0Z" fill="#dc8b67" stroke="#b87256"/><path d="m166 82 10 13m8-14 10 13m8-12 9 13" stroke="#f3bb93" stroke-width="3"/>',
    donburi:()=>riceBowl('<path d="M72 96q3-24 34-21t52 2 49 25q-71 29-135-6Z" fill="#e2b16a"/>'+[82,108,136,166,190].map((x,i)=>`<rect x="${x}" y="${80+i%2*14}" width="23" height="18" rx="7" fill="#ae7850"/>`).join('')+greens(145,76)),
    kamameshi:()=>'<ellipse cx="62" cy="69" rx="35" ry="44" fill="#b58a54" stroke="#805c38" transform="rotate(-25 62 69)"/><path d="m45 35 32 69m-44-58 33 69" stroke="#d9b67c" stroke-width="3"/>'+riceBowl('<g fill="#b57843"><ellipse cx="103" cy="82" rx="18" ry="10"/><ellipse cx="163" cy="94" rx="17" ry="9"/></g><path d="m111 112 22-13m34-15 17 20" stroke="#da8451" stroke-width="7"/>'+greens(142,78),'#626660')+'<path d="M45 107H29m206 0h17" stroke="#626660" stroke-width="10" stroke-linecap="round"/>',
    tonkatsu:cutlet,
    tempura:()=>plate+[0,1,2].map(i=>`<g transform="translate(${i*47} ${i%2*6}) rotate(${i*8-12} 92 94)"><path d="M73 109q-16-29 12-46q26-8 29 10q-26-5-21 29Z" fill="#e4b85e" stroke="#bf9148" stroke-width="3"/><path d="m73 110-12 16 15-3 7 11 3-27Z" fill="#d18356"/></g>`).join('')+'<path d="m193 111 19-38 21 41Z" fill="#719662" stroke="#d9b165" stroke-width="6"/>',
    okonomiyaki:()=>plate+'<ellipse cx="139" cy="100" rx="85" ry="33" fill="#c79556" stroke="#a0703e" stroke-width="3"/><ellipse cx="139" cy="96" rx="79" ry="28" fill="#875238"/>'+[78,96,114].map(y=>`<path d="M72 ${y}q34-18 68 0t67-2" stroke="#f1e2b6" stroke-width="4" fill="none"/>`).join('')+[94,116,138,160,182].map(x=>`<path d="M${x} 74q-5 20 7 43" stroke="#f1e2b6" stroke-width="3" fill="none"/>`).join('')+'<g fill="#67915e"><circle cx="98" cy="88" r="3"/><circle cx="161" cy="78" r="3"/><circle cx="171" cy="108" r="3"/><circle cx="123" cy="111" r="3"/></g>',
    takoyaki:()=>'<path d="m27 91 29-25h173l26 28-29 53H58Z" fill="#cbb38a" stroke="#a18a62" stroke-width="2"/>'+[0,1].flatMap(row=>[0,1,2].map(col=>{const x=85+col*55,y=85+row*36;return `<circle cx="${x}" cy="${y}" r="22" fill="#b47a43" stroke="#986438"/><path d="M${x-15} ${y-3}q15-13 30 0" fill="none" stroke="#69452f" stroke-width="6"/><path d="m${x-14} ${y+3} 25-6" stroke="#f3e7c2" stroke-width="3"/><path d="m${x-5} ${y-13} 9 4m-1 14 6-4" stroke="#73905c" stroke-width="3"/>`;})).join(''),
    kushikatsu:()=>plate+[75,138,202].map((x,i)=>`<g transform="rotate(${i*7-7} ${x} 90)"><path d="M${x} 35v111" stroke="#a07845" stroke-width="3"/><rect x="${x-14}" y="${53+i*3}" width="28" height="32" rx="${i===1?14:7}" fill="#c7954c" stroke="#ac7b3b" stroke-width="2"/><rect x="${x-13}" y="91" width="26" height="25" rx="8" fill="#d3a657" stroke="#ac7b3b" stroke-width="2"/></g>`).join(''),
    tofu:()=>plate+'<path d="m59 83 45-17 33 18-2 43-43 13-34-19Z" fill="#fff4d6" stroke="#cabb9c"/><path d="m59 83 33 20 45-19m-45 19v37" fill="none" stroke="#d2c4a4"/>'+greens(94,74)+'<g fill="#eee0ae" stroke="#c1ad77" stroke-width="1.5"><path d="M158 77q11-20 23 0t23 0l11 39q-12 22-25 0t-24 0Z"/><path d="M173 73q12 37 3 49m20-46q-9 38 7 48" fill="none"/></g>',
    kaiseki:()=>'<ellipse cx="140" cy="100" rx="111" ry="51" fill="#d9c9ad" opacity=".35"/>'+[ [68,66,'#91aaa1'],[144,55,'#b39488'],[217,73,'#83a0a9'],[84,126,'#727e71'],[183,124,'#ae6f59']].map(([x,y,c],i)=>`<ellipse cx="${x}" cy="${y}" rx="${i<3?30:34}" ry="${i<3?23:25}" fill="${c}"/><ellipse cx="${x}" cy="${y-3}" rx="23" ry="15" fill="#f4e8cd"/>`).join('')+'<path d="m49 62 18-9 17 12-22 8Zm81-12 22-3 7 13-28 2Z" fill="#d58e72"/>'+greens(206,65)+'<g fill="#f7f0d7"><circle cx="81" cy="120" r="13"/><rect x="171" y="114" width="12" height="10"/><rect x="187" y="123" width="11" height="8"/></g>',
    teishoku:()=>'<rect x="20" y="40" width="240" height="108" rx="12" fill="#9a7958" stroke="#785e44" stroke-width="3"/><ellipse cx="167" cy="81" rx="73" ry="29" fill="#e9e3cf"/><path d="M113 79q33-27 69 0l29-15v29l-29-12q-34 27-69-2Z" fill="#8c8270"/><path d="m135 69 8 20m8-24 8 23m8-23 8 17" stroke="#5d625a" stroke-width="3"/><ellipse cx="64" cy="116" rx="29" ry="21" fill="#647d7b"/><ellipse cx="64" cy="109" rx="23" ry="13" fill="#fff0cc"/><ellipse cx="62" cy="65" rx="25" ry="18" fill="#9f5d48"/><ellipse cx="62" cy="62" rx="20" ry="12" fill="#9e865d"/>'+greens(211,119),
    mochi:()=>plate+'<ellipse cx="95" cy="101" rx="36" ry="28" fill="#8fb072" stroke="#6e9459"/><ellipse cx="168" cy="104" rx="37" ry="28" fill="#f0d9ce" stroke="#cda99c"/><path d="M168 79q33 0 34 29q-29 24-57-1q0-26 23-28Z" fill="#d8c6a9"/><ellipse cx="168" cy="105" rx="23" ry="16" fill="#765449"/>',
    manju:()=>plate+'<path d="M60 106q-4-48 42-49t47 48q-45 31-89 1Z" fill="#cda779" stroke="#ac865a" stroke-width="2"/><path d="M157 111q-2-45 34-47t39 46q-35 26-73 1Z" fill="#e0c3a0" stroke="#b79972"/><path d="M169 110q-1-30 23-31t25 30q-23 18-48 1Z" fill="#725449"/><path d="m76 87 5 2m25-15 3 4m18 18 5-2" stroke="#b18b5d" stroke-width="3"/>',
    miso:()=>bowl('#a28b60','#875447','<g fill="#fff0d3" stroke="#dbccaa"><rect x="84" y="79" width="24" height="16" rx="2"/><rect x="140" y="99" width="26" height="17" rx="2"/><rect x="177" y="76" width="23" height="16" rx="2"/></g><g fill="#4e7951"><path d="m117 75 13 5-4 14-14-6Zm51 17 10 5-5 14-13-6Z"/></g>')
  };
  // Reuse a decoded image instead of instantiating the SVG tree in every list row.
  const thumbnails = new Map();
  function thumbnail(id) {
    if (!Object.hasOwn(drawings,id)) throw new Error('Unknown dish illustration: '+id);
    if (!thumbnails.has(id)) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 14 280 152">${drawings[id]()}</svg>`;
      thumbnails.set(id,'data:image/svg+xml,' + encodeURIComponent(svg));
    }
    return thumbnails.get(id);
  }
  function illustration(id,label='',decorative=false){
    if(!Object.hasOwn(drawings,id))throw new Error('Unknown dish illustration: '+id);
    return `<svg class="fg-art" viewBox="0 0 280 170" ${decorative?'aria-hidden="true"':`role="img" aria-label="${esc(label)} — иллюстрация"`}>
      <title>${esc(label)}</title><g id="dish-art-${esc(id)}"><ellipse cx="140" cy="145" rx="106" ry="9" fill="#53492f" opacity=".09"/>${drawings[id]()}</g>
    </svg>`;
  }
  const dishText = dish => normalize([dish.id,...(dish.aliases||[]),dish.name,dish.ja,dish.romaji,dish.summary,...dish.ingredients,dish.eat,dish.notice].join(' '));
  const matches = (text,words) => words.every(word=>text.includes(word));
  function filterDishes(dishes,filters={}){
    const words=normalize(filters.query).split(/\s+/);
    return dishes.filter(dish=>(!filters.category||filters.category==='all'||dish.category===filters.category)&&matches(dishText(dish),words));
  }
  const cityNames={Tokyo:'Токио',Hakone:'Хаконэ',Kyoto:'Киото',Nara:'Нара',Osaka:'Осака',Nikko:'Никко',Disneyland:'Disneyland'};
  const sourceLinks=urls=>urls.map(url=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(new URL(url).hostname.replace(/^www\./,''))}</a>`).join(' · ');
  function placeButton(place){return `<button type="button" class="fg-place" data-place="${esc(place.id)}"><span>${esc(cityNames[place.city]||place.city)}</span>${esc(place.name)} ↗</button>`;}
  function render(data,places){
    if(!data)data=JSON.parse(document.getElementById('food-guide-data').textContent);
    if(!places)places=JSON.parse(document.getElementById('places-data').textContent).places;
    const byId=new Map(places.map(place=>[place.id,place]));
    return `<section class="fg-guide" data-fg-guide data-fg-category="all">
      <div class="fg-categories" role="group" aria-label="Категории блюд">${[{id:'all',label:'Все блюда'},...data.categories].map(category=>
        `<button type="button" class="fg-category" data-fg-filter="${esc(category.id)}" aria-pressed="${category.id==='all'}">${esc(category.label)}</button>`).join('')}</div>
      <label class="fg-search"><span class="sr-only">Найти блюдо</span><input id="fg-query" type="search" placeholder="Блюдо или ингредиент"></label>
      <p class="fg-result-count sr-only" role="status">Показано ${data.dishes.length} из ${data.dishes.length}</p>
      <div class="fg-grid" role="list">${data.dishes.map(dish=>{
        const search=dishText(dish);
        const linked=dish.place_ids.map(id=>byId.get(id)).filter(Boolean);
        return `<article class="fg-card" role="listitem" data-fg-dish="${esc(dish.id)}" data-fg-kind="${esc(dish.category)}" data-fg-search="${esc(search)}">
          <div class="fg-card-body">
            <div class="dish-thumb" aria-hidden="true">${illustration(dish.id,dish.name,true)}</div>
            <h3>${esc(dish.name)}</h3>
            <p class="fg-japanese"><span lang="ja">${esc(dish.ja)}</span><span>${esc(dish.romaji)}</span></p>
            <p class="fg-summary">${esc(dish.summary)}</p>
            <details class="fg-full"><summary>Состав и места</summary>
              <figure class="fg-figure"><svg class="fg-art" viewBox="0 0 280 170" role="img" aria-label="${esc(dish.name)} — иллюстрация"><use href="#dish-art-${esc(dish.id)}"/></svg></figure>
              <ul class="fg-ingredients" aria-label="Типичный состав">${dish.ingredients.map(ingredient=>`<li>${esc(ingredient)}</li>`).join('')}</ul>
              <details class="fg-dish-detail"><summary>Как едят и что учесть</summary><p>${esc(dish.eat)}</p>${dish.notice?`<p>${esc(dish.notice)}</p>`:''}<div class="fg-sources">${sourceLinks(dish.sources||[])}</div></details>
              ${linked.length?`<div class="fg-places"><span class="fg-places-label">Где попробовать</span>${linked.slice(0,2).map(placeButton).join('')}${linked.length>2?`<details class="fg-more-places"><summary>Ещё ${linked.length-2}</summary>${linked.slice(2).map(placeButton).join('')}</details>`:''}</div>`:''}
            </details>
          </div></article>`;
      }).join('')}</div><div class="fg-empty" hidden><p>Таких блюд не нашлось.</p><button type="button" class="button" data-fg-reset>Сбросить поиск</button></div><p class="fg-note">На иллюстрациях — типичная подача. Состав и размер порций зависят от заведения.</p><details class="fg-reference-sources"><summary>Источники о японской кухне</summary><ul>${(data.sources||[]).map(source=>`<li><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.name)}</a></li>`).join('')}</ul></details></section>`;
  }
  let mounted=false;
  function update(root){
    const category=root.dataset.fgCategory||'all',words=normalize(root.querySelector('#fg-query').value).split(/\s+/);
    let visible=0;const cards=Array.from(root.querySelectorAll('[data-fg-dish]'));
    for(const card of cards){card.hidden=!(category==='all'||card.dataset.fgKind===category)||!matches(card.dataset.fgSearch,words);if(!card.hidden)visible++;}
    const count=root.querySelector('.fg-result-count');
    count.textContent=`Показано ${visible} из ${cards.length}`;
    count.classList.toggle('sr-only', visible===cards.length);
    root.querySelector('.fg-empty').hidden=visible>0;
    root.querySelectorAll('[data-fg-filter]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.fgFilter===category)));
  }
  function mount(){
    if(mounted)return;mounted=true;
    document.addEventListener('click',event=>{
      const control=event.target.closest('[data-fg-filter],[data-fg-reset]'),root=control?.closest('[data-fg-guide]');
      if(!root)return;
      if(control.hasAttribute('data-fg-reset')){root.dataset.fgCategory='all';root.querySelector('#fg-query').value='';}
      else root.dataset.fgCategory=control.dataset.fgFilter;
      update(root);
    });
    document.addEventListener('input',event=>{if(event.target.id==='fg-query')update(event.target.closest('[data-fg-guide]'));});
  }
  return {render,mount,illustration,thumbnail,filterDishes};
}));
