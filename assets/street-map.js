// Offline vector maps. All layers share the city projection from day-map.js.
(() => {
  'use strict';
  const map = window.DayMap;
  const width = 360, height = 420;
  const requests = new Map(), controllers = new WeakMap();
  const alternateWalks = new WeakSet();
  const cities = ['tokyo','kyoto','osaka','hakone','nikko','nara','kix','moscow','beijing','shanghai'];
  const layerOrder = ['park','water','stream','river','rail','street','main','terminal','path'];
  const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
  const svgNode = (tag,attrs) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    return node;
  };

  function loadCity(id) {
    if (!cities.includes(id)) return Promise.resolve([]);
    if (!requests.has(id)) requests.set(id,new Promise(resolve => {
      // A local script also works when the itinerary is opened directly as a file.
      const script = document.createElement('script');
      script.src = 'maps/streets/' + id + '.js';
      script.onload = () => resolve(map.streets[id] || []);
      script.onerror = () => { requests.delete(id); resolve([]); };
      document.head.append(script);
    }));
    return requests.get(id);
  }

  // Geometry is immutable. Cache paths in local E5 coordinates, then transform the
  // whole layer once per projection rather than re-projecting each vertex every day.
  const shapes = new WeakMap();
  function streetPath(pack,type,lat,lng) {
    if (!shapes.has(pack)) shapes.set(pack,{});
    const cached = shapes.get(pack);
    if (!cached[type]) cached[type] = pack.layers[type].split('!').map(line=>{
      const points = map.decodePath(line);
      return 'M' + points.map(p=>Math.round((p.lng-lng)*1e5)+','+Math.round((lat-p.lat)*1e5)).join(' ');
    }).join('');
    return cached[type];
  }

  function streetLayer(svg, panel, packs) {
    const v = panel.viewport, group = svg.querySelector('[data-streets]');
    const west = Math.floor(panel.city.bounds[0]), north = Math.ceil(panel.city.bounds[3]);
    const sx = width/(v.east-v.west), sy = height/(v.north-v.south);
    const layers = new Map(), added = new Set();
    group.setAttribute('transform',`translate(${(west-v.west)*sx} ${(v.north-north)*sy}) scale(${sx/1e5} ${sy/1e5})`);
    svg.querySelector('.dm-overview').after(group);
    for (const type of layerOrder) {
      const layer = svgNode('g',{});
      group.append(layer);
      layers.set(type,layer);
    }
    const overview = packs.some(p=>p.overview);
    return function loadVisible(view,meters) {
      const left = v.west + view.x / sx, right = left + width / view.zoom / sx;
      const top = v.north - view.y / sy, bottom = top - height / view.zoom / sy;
      for (const pack of packs) {
        const b = pack.bounds;
        if (b && (b[0]>top || b[1]>right || b[2]<bottom || b[3]<left)) continue;
        if (overview && b && !pack.overview && meters>6500) continue;
        for (const type of Object.keys(pack.layers)) {
          if ((type==='path' && meters>=2300) || (type==='street' && meters>6500)) continue;
          const key = pack.id+'-'+type;
          if (added.has(key)) continue;
          const d = streetPath(pack,type,north,west);
          layers.get(type).append(svgNode('path',{class:'street-'+type,d}));
          added.add(key);
        }
      }
      if (added.size) svg.classList.add('dm-streets-ready');
    };
  }

  function setScale(scale, meters) {
    const magnitude = 10 ** Math.floor(Math.log10(meters / 5));
    const distance = [5,2,1].find(x => x*magnitude <= meters/5) * magnitude;
    scale.textContent = distance < 1000 ? distance+' м' : distance/1000+' км';
    scale.style.width = (distance/meters*100) + '%';
  }

  function mount(card,panel,originals) {
    let walks = originals;
    const canvas = card.querySelector('.dm-city-canvas');
    const svg = canvas.querySelector('.dm-map');
    const overlay = canvas.querySelector('.dm-overlay');
    const scale = canvas.querySelector('.dm-scale');
    let locationPoint, locationDot;
    const buttons = Array.from(canvas.querySelectorAll('.dm-pin'));
    const controls = Array.from(card.querySelectorAll('[data-map-fit]'));
    const zoomOut = card.querySelector('[data-zoom="-1"]'), zoomIn = card.querySelector('[data-zoom="1"]');
    const span = (panel.viewport.north-panel.viewport.south)*111195*width/height;
    const maxZoom = Math.max(2, span / 170);
    let view = {x:0,y:0,zoom:1,mode:'all'};
    const toScreen = point => ({x:(point.x-view.x)*view.zoom, y:(point.y-view.y)*view.zoom});
    const pins = panel.markers.map((marker,i)=>({marker,button:buttons[i]}));
    let active = buttons.find(button=>button.getAttribute('aria-pressed')==='true');
    const locate = button => pins.find(item=>item.button===button)?.marker;
    const walkShapes = Array.from(svg.querySelectorAll('[data-walk]'));
    const option = card.querySelector('[data-walk-choice]');
    const labels = (panel.city.areas || []).map(area=>({
      name:area.name, point:map.project(panel.viewport,area.lat,area.lng), type:'dm-area-label'
    }));
    for (const feature of panel.city.features || []) {
      if (feature.label && ['river','water'].includes(feature.kind)) {
        labels.push({name:feature.name,point:map.project(panel.viewport,...feature.label),type:'dm-water-label'});
      }
    }
    const legend = canvas.querySelector('.dm-transit-key');
    let loadVisible;
    const streetNames = [];
    loadCity(panel.city.id).then(packs => {
      if (!card.isConnected || !packs.length) return;
      loadVisible = streetLayer(svg,panel,packs);
      for (const pack of packs) for (const [lat,lng,angle,name] of pack.labels || []) {
        const point = map.project(panel.viewport,lat,lng);
        if (point.x>=0 && point.x<=width && point.y>=0 && point.y<=height) streetNames.push({point,angle,name});
      }
      draw();
    });

    function draw() {
      svg.setAttribute('viewBox',[view.x,view.y,width/view.zoom,height/view.zoom].join(' '));
      const meters = span/view.zoom;
      loadVisible?.(view,meters);
      setScale(scale,meters);
      svg.classList.toggle('dm-distant',meters>6500);
      svg.classList.toggle('dm-close',meters<2300);
      svg.classList.toggle('dm-zoomed',view.zoom>1.01);
      canvas.classList.toggle('dm-walking',walks.length>0 && view.mode!=='all');
      zoomOut.disabled = view.zoom<=1.001;
      zoomIn.disabled = view.zoom>=maxZoom-.001;
      const visible = [];
      for (const pin of pins) {
        const {x,y} = toScreen(pin.marker.anchor);
        const omitted = view.mode!=='all' && pin.button!==active && originals.some((original,i)=>
          original.alternate && pin.marker.indices.some(index =>
            (original.stops.includes(index)||original.alternate.stops.includes(index)) && !walks[i].stops.includes(index)));
        pin.button.hidden = omitted || x<0 || y<0 || x>width || y>height;
        if (!pin.button.hidden) visible.push({...pin,anchor:{x,y}});
      }
      // Collapse crowded pins instead of drawing long spokes over the actual walk.
      const priority = pin => pin.button === active ? 0 : ['food','hotel'].includes(pin.marker.type) ? 1 : 2;
      visible.sort((a,b)=>priority(a)-priority(b));
      map.placeMarkers(visible,44,true);
      const elements = [];
      for (const {button,position,anchor,nearby} of visible) {
        if (!position) { button.hidden=true; continue; }
        if (nearby?.length) {
          button.dataset.cluster = '+'+nearby.length;
          button.setAttribute('aria-description','Приблизить · '+nearby.map(p=>p.marker.point.name).join(', '));
        } else {
          delete button.dataset.cluster;
          button.removeAttribute('aria-description');
        }
        button.style.left = position.x/width*100+'%';
        button.style.top = position.y/height*100+'%';
        if (Math.hypot(anchor.x-position.x,anchor.y-position.y)>10) {
          elements.push(svgNode('line',{class:'dm-leader',x1:anchor.x,y1:anchor.y,x2:position.x,y2:position.y}),
            svgNode('circle',{class:'dm-anchor',cx:anchor.x,cy:anchor.y,r:3}));
        }
      }
      const shown = visible.filter(p=>p.position);
      if (shown.length || labels.length || streetNames.length) {
        const placed = [];
        const topMargin = legend && !canvas.classList.contains('dm-walking') ? 31 : 7;
        function labelAt(name,x,y,type,angle=0) {
          const radius = name.length*(/[一-龯ぁ-ヿ]/.test(name)?5.8:3.7);
          const radians = angle*Math.PI/180;
          const half = Math.max(8,Math.abs(Math.cos(radians))*radius);
          const vertical = Math.max(8,Math.abs(Math.sin(radians))*radius);
          if (x<half+6 || x>width-half-6 || y<vertical+topMargin || y>height-vertical-20 ||
              shown.some(p=>Math.abs(p.position.x-x)<half+21&&Math.abs(p.position.y-y)<vertical+19) ||
              placed.some(p=>Math.abs(p.x-x)<half+p.half+5&&Math.abs(p.y-y)<vertical+p.vertical+2)) return false;
          const text = svgNode('text',{class:type,x,y});
          if (angle) text.setAttribute('transform',`rotate(${angle} ${x} ${y})`);
          text.textContent = name;
          elements.push(text);
          placed.push({x,y,half,vertical});
          return true;
        }
        for (const {marker,position,nearby} of shown) {
          const name = marker.point.name;
          if (nearby || name.length>22 || (view.zoom<=1.01 && shown.length>8)) continue;
          const {x,y} = position;
          if (labelAt(name,x,y-30,'dm-place-label') || labelAt(name,x,y+31,'dm-place-label')) continue;
          const dx = 24+name.length*3.7;
          labelAt(name,x+dx,y,'dm-place-label') || labelAt(name,x-dx,y,'dm-place-label');
        }
        for (const label of labels) {
          const {x,y} = toScreen(label.point);
          if (x<0 || x>width || y<0 || y>height) continue;
          if (shown.some(p=>p.marker.point.name===label.name)) continue;
          if (!labelAt(label.name,x,y,label.type) && !labelAt(label.name,x,y-28,label.type)) {
            labelAt(label.name,x,y+28,label.type);
          }
        }
        if (meters<1600) {
          const used = new Set();
          for (const {point,name,angle} of streetNames) {
            if (used.has(name)) continue;
            const {x,y} = toScreen(point);
            if (labelAt(name,x,y,'dm-street-label',angle)) used.add(name);
            if (used.size===6) break;
          }
        }
      }
      overlay.replaceChildren(...elements);
      if (locationPoint) {
        const {x,y} = toScreen(locationPoint);
        locationDot.style.left = x/width*100+'%';
        locationDot.style.top = y/height*100+'%';
      }
    }

    function move(zoom,x,y,mode='') {
      zoom = clamp(zoom,1,maxZoom);
      if (zoom===1 && !mode) mode='all';
      view = {zoom,mode,x:clamp(x,0,width*(1-1/zoom)),y:clamp(y,0,height*(1-1/zoom))};
      for (const control of controls) control.setAttribute('aria-pressed',String(control.dataset.mapFit===mode));
      walkShapes.forEach((g,i)=>g.classList.toggle('dm-other-walk',!!mode && mode!=='all' && String(i)!==mode));
      draw();
    }
    function center(point,zoom,mode) {
      zoom=clamp(zoom,1,maxZoom);
      move(zoom,point.x-width/(2*zoom),point.y-height/(2*zoom),mode);
    }
    function zoomBy(factor) {
      const pin = pins.find(p=>p.button===active&&!p.button.hidden);
      const point = pin && view.zoom===1 ? pin.marker.anchor : {x:view.x+width/(2*view.zoom),y:view.y+height/(2*view.zoom)};
      center(point,view.zoom*factor);
    }
    function reveal(button) {
      const marker = locate(button);
      if (option && marker && !walks.some(walk=>walk.stops.some(stop=>marker.indices.includes(stop)))) {
        const other = originals.some(walk=>{
          const route = option.checked ? walk : walk.alternate;
          return route?.stops.some(stop=>marker.indices.includes(stop));
        });
        if (other) changeWalk(!option.checked);
      }
      active = button;
      if (marker) center(marker.anchor,Math.max(view.zoom*(button.dataset.cluster ? 2 : 1),span/650));
    }
    function keepBelow(button, top) {
      const shift = top - button.getBoundingClientRect().top;
      if (shift <= 0 || view.zoom === 1 || !canvas.clientHeight) return;
      move(view.zoom, view.x, view.y - shift * height / canvas.clientHeight / view.zoom, view.mode);
    }
    function fitWalk(i, select = true) {
      const walk = walks[i];
      const pin = pins.find(p=>p.marker.indices.includes(walk.stops[0]));
      if (pin) active=pin.button;
      const points = walk.points.map(p=>map.project(panel.viewport,p.lat,p.lng));
      const xs = points.map(p=>p.x), ys = points.map(p=>p.y);
      const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
      const zoom = Math.min((width-76)/(right-left),(height-76)/(bottom-top));
      center({x:(left+right)/2,y:(top+bottom)/2},zoom,String(i));
      if (select && pin) pin.button.click();
    }
    function updateWalk(useAlternate) {
      if (!option) return;
      option.checked = useAlternate;
      canvas.classList.toggle('dm-alternate',useAlternate);
      walks = originals.map((original,i)=>{
        const walk = useAlternate && original.alternate || original;
        const button = controls[i+1];
        button.firstChild.textContent = walk.name+' ';
        button.querySelector('small').textContent = map.distanceLabel(walk.meters);
        for (const path of walkShapes[i].children) path.setAttribute('d',walk.path);
        return walk;
      });
    }
    function changeWalk(useAlternate) {
      if (useAlternate) alternateWalks.add(panel);
      else alternateWalks.delete(panel);
      // The program and full-day dialog use the same immutable panel.
      for (const node of document.querySelectorAll('[data-map-city]')) {
        const controller = controllers.get(node);
        if (controller?.panel === panel) controller.updateWalk(useAlternate);
      }
    }
    controllers.set(card,{reveal,keepBelow,panel,updateWalk});
    const locateButton = card.querySelector('[data-locate]');
    const note = card.querySelector('.dm-location-note');
    function clearLocation() {
      locationDot?.remove();
      locationPoint = null;
    }
    // A single, user-initiated fix belongs only to this map. Never put it in a link or storage.
    locateButton.addEventListener('click',()=>{
      clearLocation();
      if (!navigator.geolocation) {
        note.textContent='Геопозиция недоступна в этом браузере.';
        return;
      }
      locateButton.disabled = true;
      note.textContent = 'Определяем ваше положение…';
      function fail(error) {
        locateButton.disabled = false;
        note.textContent = error.code===1 ? 'Нет доступа к геопозиции. Разрешите её в настройках браузера.'
          : 'Не удалось определить место. Попробуйте ещё раз на открытом воздухе.';
      }
      try {
        navigator.geolocation.getCurrentPosition(({coords})=>{
          locateButton.disabled = false;
          if (!card.isConnected) return;
          const point = map.project(panel.viewport,coords.latitude,coords.longitude);
          if (point.x<0 || point.x>width || point.y<0 || point.y>height) {
            note.textContent='Вы за пределами этой карты. Выберите другой день или город.';
            return;
          }
          locationPoint = point;
          locationDot = document.createElement('span');
          locationDot.className = 'dm-location';
          canvas.append(locationDot);
          center(point,Math.max(1,span/Math.max(600,coords.accuracy*3)));
          note.textContent='Ваша точка · точность около '+Math.ceil(coords.accuracy)+' м. Для обновления нажмите «Где я».';
        },fail,{enableHighAccuracy:true,maximumAge:0,timeout:12000});
      } catch (error) { fail(error); }
    });
    if (alternateWalks.has(panel)) updateWalk(true);
    option?.addEventListener('change',()=>{
      changeWalk(option.checked);
      const tab = controls.find(button=>button.getAttribute('aria-pressed')==='true');
      const current = Number(tab?.dataset.mapFit);
      const index = originals[current]?.alternate ? current : originals.findIndex(walk=>walk.alternate);
      fitWalk(index);
    });
    zoomOut.addEventListener('click',()=>zoomBy(.5));
    zoomIn.addEventListener('click',()=>zoomBy(2));
    card.addEventListener('click',event=>{
      const pin = event.target.closest('.dm-pin');
      if (pin) {
        active=pin;
        if (pin.dataset.cluster) reveal(pin);
        return;
      }
      const toggle = card.querySelector('[data-toggle-stops]');
      if (event.target.closest('[data-toggle-stops]')) {
        toggle.setAttribute('aria-expanded',String(toggle.getAttribute('aria-expanded')!=='true'));
        return;
      }
      const control = event.target.closest('[data-map-fit],[data-map-stop]');
      if (!control) return;
      if (control.hasAttribute('data-map-stop')) {
        const pin = pins.find(p=>p.marker.indices.includes(Number(control.dataset.mapStop)));
        if (pin) {
          active=pin.button;
          if (active.hidden || active.dataset.cluster) reveal(active);
          if (toggle.getAttribute('aria-expanded')==='true') {
            toggle.setAttribute('aria-expanded','false');
            active.focus({preventScroll:true});
          }
        }
      } else if (control.dataset.mapFit==='all') move(1,0,0,'all');
      else fitWalk(Number(control.dataset.mapFit));
    });
    canvas.addEventListener('keydown',event=>{
      const directions = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (Object.hasOwn(directions,event.key)) {
        const [dx,dy]=directions[event.key];
        move(view.zoom,view.x+dx*55/view.zoom,view.y+dy*55/view.zoom);
      } else if (event.key==='+' || event.key==='=') zoomBy(2);
      else if (event.key==='-') zoomBy(.5);
      else if (event.key==='Home') move(1,0,0,'all');
      else return;
      event.preventDefault();
    });
    gestures(canvas,()=>view,maxZoom,move);
    if (card.querySelector('[data-open-walk]')) fitWalk(0,false);
    else draw();
  }

  function gestures(canvas,camera,maxZoom,move) {
    const active = new Map();
    let start, dragged=false, rect;
    function gesture() {
      const [a,b=a] = active.values();
      return {x:((a.clientX+b.clientX)/2-rect.left)*width/rect.width,
        y:((a.clientY+b.clientY)/2-rect.top)*height/rect.height,
        span:Math.max(1, Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)),view:camera()};
    }
    canvas.addEventListener('pointerdown',event=>{
      if (event.button!==0 || active.size>=2) return;
      if (!active.size) { dragged=false; rect=canvas.getBoundingClientRect(); }
      active.set(event.pointerId,event);
      start=gesture();
      event.target.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove',event=>{
      if (!active.has(event.pointerId)) return;
      active.set(event.pointerId,event);
      const current=gesture();
      if (!dragged && Math.hypot(current.x-start.x,current.y-start.y)<5 && active.size===1) return;
      dragged=true;
      const v=start.view;
      const z=clamp(v.zoom*current.span/start.span,1,maxZoom);
      move(z,v.x+start.x/v.zoom-current.x/z,v.y+start.y/v.zoom-current.y/z);
    });
    function release(event) {
      if (active.delete(event.pointerId) && active.size) start=gesture();
    }
    for (const type of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(type,release);
    canvas.addEventListener('click',event=>{
      if (dragged && event.detail) {event.stopPropagation(); event.preventDefault();}
    },true);
  }

  window.StreetMap = {
    mount,
    reveal:button=>controllers.get(button.closest('[data-map-city]'))?.reveal(button),
    keepBelow:(button,top)=>controllers.get(button.closest('[data-map-city]'))?.keepBelow(button,top)
  };
})();
