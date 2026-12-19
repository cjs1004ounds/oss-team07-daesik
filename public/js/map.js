// 첫 화면의 지도.
// 서버에서 카카오 JavaScript 키를 받아 카카오맵을 띄운다.
// 기록이 있는 가게를 마커로 찍고, 마커나 옆 칸의 목록을 누르면 그 가게의 한 줄 추천을 옆 칸에 보여 준다 (이슈 #13).
// 지도를 못 띄워도 옆 칸의 목록과 상세는 그대로 쓸 수 있다.
// 옆 칸 위의 필터 칸에서 가격 상한, 음식 종류, 태그를 고르면 GET /api/places 를 다시 불러
// 목록과 마커를 바꾼다 (이슈 #133). 거르기(R1~R3)와 정렬(R5)은 서버가 한다.

// 지도 가운데. 카카오에서 찾은 광운대학교 위치를 임시로 쓴다.
// 가게 검색의 가운데(server/kakao.js의 SEARCH_CENTER)와 같은 값이다. 바꿀 때는 두 곳을 같이 바꾼다.
// 학교 기준점은 아직 팀에서 못 정했다 (README "아직 못 정한 것")
const SCHOOL = { lat: 37.61924, lng: 127.05827 };

// 숫자가 작을수록 확대된다. 4는 학교 주변 골목이 보이는 정도
const MAP_LEVEL = 4;

// 이 시간 안에 지도가 안 뜨면 실패로 본다
const LOAD_TIMEOUT_MS = 8000;

const mapEl = document.getElementById('map');
const messageEl = document.getElementById('map-message');

const panelEl = document.getElementById('side-panel');

// 만들어진 지도. 마커를 찍을 때 이 변수를 쓴다
let map = null;

// GET /api/places 로 받은 가게 목록. 지도와 옆 칸이 같이 쓴다
let places = [];

// GET /api/places/today 로 받은 오늘의 추천. 없으면 null
let todayPick = null;

// 지금 지도에 얹은 마커. 필터를 바꿔 다시 찍을 때 먼저 지운다
let overlays = [];

// 필터 칸에서 고를 수 있는 태그. R6 태그 목록과 같다.
// public/js/review.js, shared/reviewValidator.js, README에도 같은 목록이 있다. 바꿀 때는 네 곳을 같이 바꾼다
const FILTER_TAGS = ['양 많음', '혼밥', '가성비', '빨리 나옴', '조용함', '단체 가능', '늦게까지 함', '매움', '청결함'];

// 지금 고른 필터. 서버에 보낼 값 그대로 둔다
const filter = { maxPrice: '', category: '', tags: [] };

// 음식 종류 칸에 넣을 종류. 필터 없이 받은 가게들의 종류를 모은다.
// 필터로 걸러진 목록에서만 모으면 다른 종류로 바꿀 수 없게 되기 때문이다
const knownCategories = [];

// 필터 칸. 한 번만 만들고, 옆 칸을 다시 그릴 때마다 같은 칸을 다시 붙여서 고른 값이 남게 한다
const filterForm = makeFilterForm();

startMap();
loadPlaces();
loadToday();

async function startMap() {
  showMapMessage('지도를 불러오는 중입니다.');

  try {
    const res = await fetch('/api/config');
    const config = await res.json();

    if (!config.kakaoJsKey) {
      showMapMessage('지도 키가 설정되지 않아 지도를 띄우지 못했습니다. 가게 검색은 그대로 쓸 수 있습니다.');
      return;
    }

    await loadKakaoSdk(config.kakaoJsKey);
    drawMap();
    drawMarkers();
  } catch (err) {
    showMapMessage('지도를 불러오지 못했습니다. 가게 검색은 그대로 쓸 수 있습니다.');
  }
}

function showMapMessage(text) {
  messageEl.textContent = text;
}

// 카카오맵 SDK 스크립트를 페이지에 넣고, 준비가 끝나면 다음으로 넘어간다.
// 키가 있어야 주소를 만들 수 있어서 HTML에 미리 적지 않고 여기서 넣는다
function loadKakaoSdk(key) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://dapi.kakao.com/v2/maps/sdk.js?appkey=' + encodeURIComponent(key) + '&autoload=false';
    script.onload = () => kakao.maps.load(resolve);
    script.onerror = reject;
    document.head.append(script);

    // 등록하지 않은 주소에서 열면 카카오가 응답을 안 줘서 계속 기다리게 된다
    setTimeout(() => reject(new Error('지도를 불러오는 데 너무 오래 걸립니다.')), LOAD_TIMEOUT_MS);
  });
}

function drawMap() {
  // 안내 글자를 지우고 그 자리에 지도를 그린다
  messageEl.remove();

  map = new kakao.maps.Map(mapEl, {
    center: new kakao.maps.LatLng(SCHOOL.lat, SCHOOL.lng),
    level: MAP_LEVEL,
  });

  // 창 크기가 바뀌거나 휴대폰을 돌리면 지도를 새 크기에 맞게 다시 그린다.
  // relayout만 하면 왼쪽 위가 고정된 채로 크기만 바뀌어서 보고 있던 곳이 밀린다.
  // 그래서 바꾸기 전의 가운데를 기억해 뒀다가 다시 맞춘다
  window.addEventListener('resize', () => {
    const center = map.getCenter();
    map.relayout();
    map.setCenter(center);
  });
}

// 기록이 있는 가게 목록을 받아 옆 칸에 보여 준다. 필터를 고른 상태면 그 조건을 같이 보낸다.
// 지도가 먼저 떠 있으면 마커도 이때 찍는다. 지도가 나중에 뜨면 drawMap 다음에 찍는다
async function loadPlaces() {
  let body;
  try {
    const res = await fetch('/api/places' + filterQuery());
    body = await res.json();
    if (!res.ok) {
      // 가격 상한이 숫자가 아니면 서버가 400과 이유를 돌려준다
      throw new Error(body.error || '가게 목록 요청 실패');
    }
  } catch (err) {
    showPanelMessage('가게 목록을 불러오지 못했습니다. 잠시 뒤에 새로고침해 주세요.');
    return;
  }

  places = body.places;
  if (!hasFilter()) {
    rememberCategories(places);
  }
  updateCategoryOptions();

  showPlaceList();
  drawMarkers();
}

// 지금 고른 필터를 주소 쿼리로. 고른 것이 없으면 빈 문자열
function filterQuery() {
  const params = new URLSearchParams();
  if (filter.maxPrice !== '') {
    params.set('maxPrice', filter.maxPrice);
  }
  if (filter.category !== '') {
    params.set('category', filter.category);
  }
  if (filter.tags.length > 0) {
    params.set('tags', filter.tags.join(','));
  }
  const query = params.toString();
  return query === '' ? '' : '?' + query;
}

function hasFilter() {
  return filter.maxPrice !== '' || filter.category !== '' || filter.tags.length > 0;
}

function rememberCategories(list) {
  for (const place of list) {
    const category = shortCategory(place.category);
    if (category !== '' && !knownCategories.includes(category)) {
      knownCategories.push(category);
    }
  }
  knownCategories.sort((a, b) => a.localeCompare(b, 'ko'));
}

// 필터 칸: 1인 가격 상한, 음식 종류, 태그, 필터 지우기
function makeFilterForm() {
  const form = document.createElement('form');
  form.className = 'filter-form';
  form.setAttribute('aria-label', '가게 거르기');

  // 1인 가격 상한. 숫자만 받고, 비우면 거르지 않는다
  const priceLabel = document.createElement('label');
  priceLabel.className = 'filter-field';
  priceLabel.textContent = '1인 가격 상한(원)';
  const priceInput = document.createElement('input');
  priceInput.type = 'text';
  priceInput.inputMode = 'numeric';
  priceInput.name = 'maxPrice';
  priceInput.placeholder = '예: 9000';
  priceInput.autocomplete = 'off';
  // 쉼표나 글자를 쳐도 숫자만 남긴다. 서버는 숫자만 받는다 (R3)
  priceInput.addEventListener('input', () => {
    priceInput.value = priceInput.value.replace(/[^0-9]/g, '');
  });
  // 칸을 벗어나거나 Enter를 치면 적용한다
  priceInput.addEventListener('change', () => applyFilter());
  priceLabel.append(priceInput);

  // 음식 종류. 기록된 가게의 종류에서 고른다
  const categoryLabel = document.createElement('label');
  categoryLabel.className = 'filter-field';
  categoryLabel.textContent = '음식 종류';
  const categorySelect = document.createElement('select');
  categorySelect.name = 'category';
  categorySelect.addEventListener('change', () => applyFilter());
  categoryLabel.append(categorySelect);

  // 태그. 여러 개 고르면 모두 나온 가게만 남는다 (R3)
  const tagGroup = document.createElement('div');
  tagGroup.className = 'filter-tags';
  tagGroup.setAttribute('role', 'group');
  tagGroup.setAttribute('aria-label', '태그 (고른 태그가 모두 있는 가게만)');
  for (const tag of FILTER_TAGS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tag-button';
    button.textContent = tag;
    button.dataset.tag = tag;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      const pressed = button.getAttribute('aria-pressed') === 'true';
      button.setAttribute('aria-pressed', pressed ? 'false' : 'true');
      applyFilter();
    });
    tagGroup.append(button);
  }

  const clearButton = document.createElement('button');
  clearButton.type = 'button';
  clearButton.className = 'link-button filter-clear';
  clearButton.textContent = '필터 지우기';
  clearButton.addEventListener('click', clearFilter);

  // Enter를 쳐도 페이지가 다시 열리지 않게 막고 적용만 한다
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    applyFilter();
  });

  form.append(priceLabel, categoryLabel, tagGroup, clearButton);
  return form;
}

// 음식 종류 칸의 목록을 지금 아는 종류로 다시 채운다. 고른 값은 그대로 둔다
function updateCategoryOptions() {
  const select = filterForm.elements.category;
  const all = document.createElement('option');
  all.value = '';
  all.textContent = '전체';
  const options = [all];
  for (const category of knownCategories) {
    const option = document.createElement('option');
    option.value = category;
    option.textContent = category;
    options.push(option);
  }
  select.replaceChildren(...options);
  select.value = filter.category;
}

// 필터 칸의 값을 읽어 다시 불러온다
function applyFilter() {
  filter.maxPrice = filterForm.elements.maxPrice.value.trim();
  filter.category = filterForm.elements.category.value;
  filter.tags = [...filterForm.querySelectorAll('.tag-button[aria-pressed="true"]')].map((button) => button.dataset.tag);
  loadPlaces();
}

function clearFilter() {
  filterForm.elements.maxPrice.value = '';
  filterForm.elements.category.value = '';
  for (const button of filterForm.querySelectorAll('.tag-button')) {
    button.setAttribute('aria-pressed', 'false');
  }
  applyFilter();
}

// 가게마다 기록 수가 적힌 마커를 찍는다.
// 카카오 기본 마커에는 글자를 넣을 수 없어서, 버튼을 만들어 지도 위에 얹는다(CustomOverlay)
function drawMarkers() {
  if (!map) {
    return;
  }

  // 필터를 바꾸면 전에 찍은 마커를 지우고 새로 찍는다
  for (const overlay of overlays) {
    overlay.setMap(null);
  }
  overlays = [];

  for (const place of places) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'place-marker';
    // 마커의 숫자는 한 줄 추천과 다녀왔어요를 합친 기록 수다. 다녀왔어요만 있는 가게가 0으로 보이지 않게 한다
    const recordCount = place.reviewCount + (place.visitCount || 0);
    button.textContent = String(recordCount);
    button.title = place.name;
    button.setAttribute('aria-label', `${place.name}, 기록 ${recordCount}개`);
    button.addEventListener('click', () => showPlaceDetail(place.id));

    const overlay = new kakao.maps.CustomOverlay({
      position: new kakao.maps.LatLng(place.lat, place.lng),
      content: button,
      yAnchor: 1,
    });
    overlay.setMap(map);
    overlays.push(overlay);
  }
}

// 오늘의 추천을 받아 둔다. 못 받아도 목록은 그대로 보여 준다.
// 요약을 새로 만드는 날에는 몇 초 걸릴 수 있어서 가게 목록을 기다리게 하지 않고 따로 받는다
async function loadToday() {
  try {
    const res = await fetch('/api/places/today');
    const body = await res.json();
    todayPick = res.ok ? body.pick : null;
  } catch (err) {
    todayPick = null;
  }
  // 목록이 먼저 떠 있으면 상자를 넣어 다시 그린다. 가게 상세를 보고 있을 때는 건드리지 않는다
  if (todayPick && panelEl.querySelector('.place-list')) {
    showPlaceList();
  }
}

// 오늘의 추천 상자. 누르면 그 가게의 상세로 간다.
// 가게 이름과 추천 글은 textContent로 넣어서 HTML로 해석되지 않게 한다
function makeTodayBox(pick) {
  const box = document.createElement('button');
  box.type = 'button';
  box.className = 'today-pick';
  box.addEventListener('click', () => showPlaceDetail(pick.id));

  const label = document.createElement('span');
  label.className = 'today-label';
  label.textContent = '오늘의 추천';

  const name = document.createElement('strong');
  name.textContent = pick.name;

  box.append(label, name);

  if (pick.reason) {
    const reason = document.createElement('span');
    reason.className = 'sub';
    reason.textContent = pick.reason;
    box.append(reason);
  }

  // 요약이 있으면 요약을, 없으면 가장 최근 한 줄 추천을 보여 준다
  const words = pick.summary || (pick.quote ? '"' + pick.quote + '"' : '');
  if (words) {
    const text = document.createElement('span');
    text.className = 'today-words';
    text.textContent = words;
    box.append(text);
  }
  return box;
}

// 옆 칸: 기록이 있는 가게 목록
function showPlaceList() {
  stopLiveTimers();
  panelEl.replaceChildren();

  const title = document.createElement('h2');
  title.textContent = '기록이 있는 가게';

  // 기록이 하나도 없을 때는 필터 칸을 보여 줄 필요가 없다
  if (places.length === 0 && !hasFilter()) {
    const empty = document.createElement('p');
    empty.className = 'sub';
    empty.textContent = '아직 기록이 없습니다. 오른쪽 위의 기록 남기기에서 첫 한 줄 추천을 남겨 주세요.';
    panelEl.append(title, empty);
    return;
  }

  // 순서 안내. 정렬은 서버가 한다 (R5)
  const order = document.createElement('p');
  order.className = 'sub';
  order.textContent = `걸어서 15분 안 ${places.length}곳 · 또 갈래요 비율이 높은 순`;

  panelEl.append(title);
  // 오늘의 추천은 필터를 고르지 않았을 때만 보여 준다. 필터로 찾는 중에는 그 결과가 먼저다
  if (todayPick && !hasFilter()) {
    panelEl.append(makeTodayBox(todayPick));
  }
  panelEl.append(filterForm, order);

  if (places.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'sub';
    empty.textContent = '조건에 맞는 가게가 없습니다.';
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'link-button';
    clear.textContent = '필터 지우기';
    clear.addEventListener('click', clearFilter);
    panelEl.append(empty, clear);
    return;
  }

  const list = document.createElement('ul');
  list.className = 'place-list';

  for (const place of places) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'place-list-item';
    button.addEventListener('click', () => showPlaceDetail(place.id));

    const name = document.createElement('strong');
    name.textContent = place.name;

    const info = document.createElement('span');
    info.className = 'sub';
    info.textContent = placeSummaryText(place);

    button.append(name, info);

    // 지금 상황 제보가 있으면 한 줄 더 (R16)
    if (place.live) {
      const live = document.createElement('span');
      live.className = 'live-status';
      live.textContent = liveText(place.live);
      button.append(live);
    }
    item.append(button);
    list.append(item);
  }

  panelEl.append(list);
  startListLive();
}

// 목록의 가게 한 줄 설명: 종류 · 걸어서 몇 분 · 또 갈래요 비율 · 추천 수
function placeSummaryText(place) {
  const parts = [shortCategory(place.category)];
  if (Number.isFinite(place.walkMinutes)) {
    parts.push(`걸어서 ${place.walkMinutes}분`);
  }
  parts.push(place.againRatio === null || place.againRatio === undefined ? '기록 부족' : `또 갈래요 ${place.againRatio}%`);
  parts.push(`추천 ${place.reviewCount}개`);
  if (place.visitCount > 0) {
    parts.push(`다녀왔어요 ${place.visitCount}개`);
  }
  return parts.filter((part) => part !== '').join(' · ');
}

// 지금 상황 칸을 다시 부르는 주기와, 제보가 사라지는 순간에 맞춘 타이머
const LIVE_REFRESH_MS = 5 * 60 * 1000;
// 서버가 제보를 사라진 것으로 셈하는 시각보다 1초 뒤에 지운다 (시계 차이 여유)
const LIVE_EXPIRE_MARGIN_MS = 1000;
const EMPTY_LIVE_TEXT = '30분 안에 들어온 웨이팅, 자리 제보가 없습니다.';

let liveRefreshTimer = null; // 5분마다 다시 부르는 타이머
let liveExpireTimer = null; // 제보가 사라지는 순간의 타이머
let liveBox = null; // 지금 열려 있는 가게 상세의 지금 상황 칸 { placeId, textEl }

// 갱신 타이머를 모두 멈춘다. 다른 화면으로 옮길 때 부른다
function stopLiveTimers() {
  clearInterval(liveRefreshTimer);
  clearTimeout(liveExpireTimer);
  liveRefreshTimer = null;
  liveExpireTimer = null;
  liveBox = null;
}

// 만료 시각 목록 중 가장 이른 시각에 onExpire를 한 번 부른다. 시각이 없으면 아무것도 하지 않는다
function scheduleExpiry(expiresAtList, onExpire) {
  clearTimeout(liveExpireTimer);
  liveExpireTimer = null;
  const times = expiresAtList.filter(Boolean).map((text) => new Date(text).getTime());
  if (times.length === 0) {
    return;
  }
  const earliest = Math.min(...times);
  liveExpireTimer = setTimeout(onExpire, Math.max(0, earliest - Date.now() + LIVE_EXPIRE_MARGIN_MS));
}

// 가게 상세의 지금 상황 칸을 새 값으로 바꾼다. 칸이 없으면(다른 화면으로 옮긴 뒤) 아무것도 하지 않는다
function paintDetailLive(live) {
  if (!liveBox) {
    return;
  }
  liveBox.textEl.classList.toggle('live-empty', !live);
  liveBox.textEl.textContent = live ? liveText(live) : EMPTY_LIVE_TEXT;
}

// 가게 상세를 그린 뒤 시작한다. 5분마다 다시 부르고, 가장 최근 제보가 사라지는 순간에 칸을 비운다
function startDetailLive(placeId, live) {
  clearInterval(liveRefreshTimer);
  liveRefreshTimer = setInterval(() => refreshDetailLive(placeId), LIVE_REFRESH_MS);
  scheduleExpiry([live && live.expiresAt], () => paintDetailLive(null));
}

// 가게 상세의 지금 상황을 서버에서 다시 받아 칸을 바꾼다
async function refreshDetailLive(placeId) {
  let body;
  try {
    const res = await fetch('/api/places/' + encodeURIComponent(placeId));
    if (!res.ok) {
      return;
    }
    body = await res.json();
  } catch (err) {
    // 실패하면 다음 주기에 다시 받는다
    return;
  }
  // 그 사이 다른 가게나 목록으로 옮겨 갔으면 무시한다
  if (!liveBox || liveBox.placeId !== placeId) {
    return;
  }
  paintDetailLive(body.live);
  scheduleExpiry([body.live && body.live.expiresAt], () => paintDetailLive(null));
}

// 가게 목록을 그린 뒤 시작한다. 5분마다 목록을 다시 받고, 가장 이른 제보 만료 시각에도 다시 받는다
function startListLive() {
  stopLiveTimers();
  liveRefreshTimer = setInterval(loadPlaces, LIVE_REFRESH_MS);
  scheduleExpiry(places.map((place) => place.live && place.live.expiresAt), loadPlaces);
}

// 옆 칸: 가게 하나와 그 가게의 한 줄 추천
async function showPlaceDetail(placeId) {
  stopLiveTimers();
  showPanelMessage('불러오는 중입니다.');

  let body;
  try {
    const res = await fetch('/api/places/' + encodeURIComponent(placeId));
    if (!res.ok) {
      throw new Error('가게 상세 요청 실패');
    }
    body = await res.json();
  } catch (err) {
    showPanelMessage('가게 정보를 불러오지 못했습니다.');
    panelEl.append(makeBackButton());
    return;
  }

  const { place, reviews } = body;
  panelEl.replaceChildren();
  panelEl.append(makeBackButton());

  const title = document.createElement('h2');
  title.textContent = place.name;

  const category = document.createElement('p');
  category.className = 'sub';
  const visitCount = body.stats ? body.stats.visitCount || 0 : 0;
  category.textContent = `${shortCategory(place.category)} · 한 줄 추천 ${reviews.length}개` + (visitCount > 0 ? ` · 다녀왔어요 ${visitCount}개` : '');

  panelEl.append(title, category);
  const statsLine = makeStatsLine(body.stats || { againRatio: null, responseCount: 0, averagePrice: null, lastRecordAt: null });
  panelEl.append(statsLine);

  // 다녀왔어요. "또 갈래요"나 "글쎄요"를 남기면 위의 비율 줄을 새로 그린다
  panelEl.append(makeVisitBox(place.id, statsLine));

  // 지금 상황 (R16). 30분 안 제보와 제보 버튼
  panelEl.append(makeLiveBox(place.id, body.live));
  startDetailLive(place.id, body.live);

  // 한 줄 추천들을 LLM이 정리한 요약. 추천이 2개보다 적거나 만들지 못했으면 없다
  if (body.summary) {
    const summary = document.createElement('p');
    summary.className = 'place-summary';
    summary.textContent = body.summary;
    summary.title = '한 줄 추천들을 모아 LLM이 정리한 요약입니다.';
    panelEl.append(summary);

    // 요약과 같이 뽑은 좋은 점과 아쉬운 점. 없는 쪽은 줄을 만들지 않는다
    const points = body.summaryPoints || { good: [], bad: [] };
    for (const [label, list, className] of [['좋은 점', points.good, 'point-good'], ['아쉬운 점', points.bad, 'point-bad']]) {
      if (!Array.isArray(list) || list.length === 0) {
        continue;
      }
      const line = document.createElement('p');
      line.className = 'summary-points ' + className;
      const name = document.createElement('strong');
      name.textContent = label;
      line.append(name, ' ' + list.join(', '));
      panelEl.append(line);
    }
  }

  // 이 가게에서 많이 먹은 메뉴. 메뉴가 적힌 추천이 없으면 줄을 만들지 않는다
  if (Array.isArray(body.topMenus) && body.topMenus.length > 0) {
    const menus = document.createElement('p');
    menus.className = 'summary-points top-menus';
    const name = document.createElement('strong');
    name.textContent = '많이 먹은 메뉴';
    menus.append(name, ' ' + body.topMenus.map((menu) => (menu.count > 1 ? menu.name + ' ' + menu.count : menu.name)).join(', '));
    panelEl.append(menus);
  }

  if (map) {
    map.panTo(new kakao.maps.LatLng(place.lat, place.lng));
  }

  const list = document.createElement('ul');
  list.className = 'review-list';

  for (const review of reviews) {
    const item = document.createElement('li');

    const text = document.createElement('p');
    text.className = 'review-text';
    text.textContent = review.text;
    item.append(text);

    // 가격과 태그는 적은 경우에만 보여 준다
    const extras = [];
    if (review.price !== null && review.price !== undefined) {
      // 이상한 가격으로 보류된 것(R17)은 평균에 안 들어간다고 알려 준다
      const held = review.priceHeld ? ' (가격 확인 중, 평균에서 뺌)' : '';
      extras.push(`1인 ${review.price.toLocaleString('ko-KR')}원${held}`);
    }
    // 먹은 메뉴. 쓴 사람이 적은 것이 있으면 그것을, 없으면 LLM이 글에서 뽑은 것을 보여 준다
    const menuText = review.menu || (Array.isArray(review.menus) ? review.menus.join(', ') : '');
    if (menuText) {
      extras.push('메뉴 ' + menuText);
    }
    if (Array.isArray(review.tags)) {
      extras.push(...review.tags);
    }
    extras.push(formatDate(review.createdAt));
    // 쓴 사람의 칭호 (R18). 교내 인증하고 기록을 남긴 사람에게만 있다
    if (review.writerTitle) {
      extras.push('칭호 ' + review.writerTitle);
    }

    const meta = document.createElement('p');
    meta.className = 'sub';
    meta.textContent = extras.join(' · ');
    item.append(meta);

    // 신고 (R15). 누르면 확인을 받고 POST /api/reports
    const reportButton = document.createElement('button');
    reportButton.type = 'button';
    reportButton.className = 'report-button';
    reportButton.textContent = '신고';
    reportButton.addEventListener('click', () => reportReview(review.id, item, reportButton));
    item.append(reportButton);

    list.append(item);
  }

  panelEl.append(list);
}

// 지금 상황 제보를 한 줄 글로. 예: "12분 전 웨이팅 있다는 제보 (30분 안에 웨이팅 2, 자리 1)"
function liveText(live) {
  const minutes = Math.max(1, Math.round((Date.now() - new Date(live.latestAt).getTime()) / 60000));
  const latest = live.latestKind === 'waiting' ? '웨이팅 있다는' : '자리 있다는';
  return `${minutes}분 전 ${latest} 제보 (30분 안에 웨이팅 ${live.waiting}, 자리 ${live.seats})`;
}

// 가게 상세의 다녀왔어요 칸. "또 갈래요"(again: true)나 "글쎄요"(again: false)를 POST /api/visits로 남긴다.
// 같은 가게에는 하루에 한 번만 남길 수 있다(R7). 남긴 뒤에는 비율 줄(statsLine)을 새 값으로 바꾼다
function makeVisitBox(placeId, statsLine) {
  const box = document.createElement('div');
  box.className = 'visit-box';

  const text = document.createElement('p');
  text.className = 'visit-text';
  text.textContent = '다녀오셨나요? 어땠는지 남겨 주세요.';

  const buttons = document.createElement('div');
  buttons.className = 'live-buttons';

  const setDisabled = (disabled) => {
    for (const button of buttons.querySelectorAll('button')) {
      button.disabled = disabled;
    }
  };

  for (const [again, label] of [[true, '또 갈래요'], [false, '글쎄요']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (!again) {
      button.className = 'button-quiet';
    }
    button.addEventListener('click', async () => {
      setDisabled(true);
      try {
        const res = await fetch('/api/visits', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ placeId: placeId, again: again, anonId: getOrCreateAnonId() }),
        });
        const data = await res.json();

        if (!res.ok) {
          // 409는 오늘 이미 남긴 경우다. 버튼은 꺼 둔 채로 안내만 보여 준다
          text.textContent = data.error || '남기지 못했습니다.';
          if (res.status !== 409) {
            setDisabled(false);
          }
          return;
        }

        text.textContent = '"' + label + '"로 남겼습니다.';
        // 교내 인증 없이 남긴 응답은 비율에 들어가지 않는다 (R14). 인증하는 곳을 알려 준다
        if (!data.visit.verified) {
          const hint = document.createElement('a');
          hint.href = '/search.html';
          hint.className = 'visit-hint';
          hint.textContent = '교내 인증을 하면 다음 응답부터 비율에 들어갑니다. 인증하러 가기';
          box.append(hint);
        }
        await refreshStats(placeId, statsLine);
      } catch (err) {
        text.textContent = '서버에 연결하지 못했습니다. 잠시 뒤에 다시 해 주세요.';
        setDisabled(false);
      }
    });
    buttons.append(button);
  }

  box.append(text, buttons);
  return box;
}

// 가게 상세를 다시 불러 비율 줄만 새 값으로 바꾼다. 못 불러오면 그대로 둔다
async function refreshStats(placeId, statsLine) {
  try {
    const res = await fetch('/api/places/' + encodeURIComponent(placeId));
    if (!res.ok) {
      return;
    }
    const body = await res.json();
    if (body.stats) {
      statsLine.replaceWith(makeStatsLine(body.stats));
    }
  } catch (err) {
    // 비율 줄은 다음에 상세를 열 때 새로 나온다
  }
}

// 가게 상세의 지금 상황 칸. 제보 내용과 "웨이팅 있어요", "자리 있어요" 버튼
function makeLiveBox(placeId, live) {
  const box = document.createElement('div');
  box.className = 'live-box';

  const text = document.createElement('p');
  // 제보가 없다는 안내는 눈에 띄는 색이 아니라 흐린 색으로 보여 준다. 빨간색이면 오류처럼 보인다
  text.className = live ? 'live-status' : 'live-status live-empty';
  text.textContent = live ? liveText(live) : EMPTY_LIVE_TEXT;
  liveBox = { placeId: placeId, textEl: text };

  const buttons = document.createElement('div');
  buttons.className = 'live-buttons';
  for (const [kind, label] of [['waiting', '웨이팅 있어요'], ['seats', '자리 있어요']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', async () => {
      for (const other of buttons.querySelectorAll('button')) {
        other.disabled = true;
      }
      try {
        const res = await fetch('/api/places/' + encodeURIComponent(placeId) + '/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: kind, anonId: getOrCreateAnonId() }),
        });
        const data = await res.json();
        text.classList.remove('live-empty');
        text.textContent = res.ok ? liveText(data.live) + ' 제보 고마워요.' : (data.error || '제보하지 못했습니다.');
        if (res.ok) {
          // 새로 남긴 제보가 사라지는 시각에 맞춰 다시 지운다
          scheduleExpiry([data.live.expiresAt], () => paintDetailLive(null));
        }
      } catch (err) {
        text.classList.remove('live-empty');
        text.textContent = '서버에 연결하지 못했습니다. 잠시 뒤에 다시 해 주세요.';
        for (const other of buttons.querySelectorAll('button')) {
          other.disabled = false;
        }
      }
    });
    buttons.append(button);
  }

  box.append(text, buttons);
  return box;
}

// 가게 상세의 비율, 가격, 마지막 기록 한 줄 (R14). 최근 기록일수록 크게 반영한 값이다
function makeStatsLine(stats) {
  const parts = [];
  if (stats.againRatio === null) {
    parts.push(`또 갈래요 비율은 기록 부족 (교내 인증 응답 ${stats.responseCount}개)`);
  } else {
    parts.push(`또 갈래요 ${stats.againRatio}% (교내 인증 응답 ${stats.responseCount}개)`);
  }
  if (stats.averagePrice !== null) {
    parts.push(`1인 약 ${stats.averagePrice.toLocaleString('ko-KR')}원`);
  }
  if (stats.lastRecordAt) {
    parts.push(`마지막 기록 ${formatDate(stats.lastRecordAt)}`);
  }

  const line = document.createElement('p');
  line.className = 'place-stats';
  line.textContent = parts.join(', ');
  line.title = '최근 기록일수록 크게 반영하고, 1년이 지난 기록은 넣지 않습니다.';
  return line;
}

// 한 줄 추천을 신고한다. 숨겨지면 목록에서 바로 빼고, 아니면 신고했다고만 보여 준다
async function reportReview(reviewId, item, button) {
  if (!confirm('이 한 줄 추천을 신고할까요? 욕설, 개인정보, 광고, 허위 사실 같은 글을 신고해 주세요.')) {
    return;
  }

  button.disabled = true;
  try {
    const res = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reviewId: reviewId, anonId: getOrCreateAnonId() }),
    });
    const body = await res.json();

    if (res.ok && body.hidden) {
      item.replaceChildren();
      const notice = document.createElement('p');
      notice.className = 'sub';
      notice.textContent = '신고가 반영돼 이 한 줄 추천을 숨겼습니다.';
      item.append(notice);
      return;
    }
    button.textContent = res.ok ? '신고함' : (body.error || '신고하지 못했습니다.');
  } catch (err) {
    button.textContent = '신고하지 못했습니다. 다시 눌러 주세요.';
    button.disabled = false;
  }
}

function makeBackButton() {
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'link-button';
  back.textContent = '목록으로';
  back.addEventListener('click', showPlaceList);
  return back;
}

function showPanelMessage(text) {
  panelEl.replaceChildren();
  const message = document.createElement('p');
  message.className = 'sub';
  message.textContent = text;
  panelEl.append(message);
}

// 카카오 분류 "음식점 > 한식 > 국밥" 에서 둘째 단계("한식")만 쓴다. 없으면 받은 그대로 둔다 (#21)
function shortCategory(category) {
  const parts = String(category || '').split('>').map((part) => part.trim());
  return parts[1] || parts[0] || '';
}

// "2026-11-24T08:00:00.000Z" -> "11월 24일" (한국 시간)
function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' });
}