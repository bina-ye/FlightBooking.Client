// קטלוג כל הטיסות — GET /api/flights/catalog
const PAGE_SIZE = 9;

// מופעי ההשלמה האוטומטית של שדות הנמל — מאותחלים ב-DOMContentLoaded
let filterOriginAutocomplete = null;
let filterDestinationAutocomplete = null;

document.addEventListener('DOMContentLoaded', () => {
  hideMessage('message');

  // התאריך המינימלי לבחירה = היום (לפי שעון המשתמש).
  // מנהל עם "היסטוריה" מסומן — יכול לבחור גם תאריכים בעבר.
  const minDate = toIsoDate(new Date());
  const fromEl = document.getElementById('filterFrom');
  const toEl = document.getElementById('filterTo');

  const applyMinDates = () => {
    if (!fromEl || !toEl) return;
    const floor = includePastEnabled() ? '' : minDate;
    fromEl.min = floor;
    toEl.min = fromEl.value && (!floor || fromEl.value > floor) ? fromEl.value : floor;
  };

  applyMinDates();

  // תאריך הסיום לא יכול להיות לפני תאריך ההתחלה
  fromEl?.addEventListener('change', () => {
    if (!toEl) return;
    applyMinDates();
    if (toEl.value && toEl.min && toEl.value < toEl.min) toEl.value = '';
  });

  // אפשרות ההיסטוריה — גלויה רק למנהל (השרת אוכף זאת גם אם יישלח בלי הרשאה)
  if (isAdmin()) {
    const pastFilter = document.getElementById('pastFilter');
    if (pastFilter) pastFilter.hidden = false;
    document.getElementById('filterIncludePast')?.addEventListener('change', () => {
      applyMinDates();
      loadCatalog(1);
    });
  }

  loadCatalog(1);
  loadTagFilter();

  // השלמה אוטומטית לשדות הנמל — הקוד שנבחר נשמר בשדות הנסתרים
  filterOriginAutocomplete = initFilterAirport(
    'filterOrigin', 'filterOriginCode', 'filterOriginSuggestions');
  filterDestinationAutocomplete = initFilterAirport(
    'filterDestination', 'filterDestinationCode', 'filterDestinationSuggestions');

  document.getElementById('filterBtn')?.addEventListener('click', () => loadCatalog(1));
  document.getElementById('clearFilterBtn')?.addEventListener('click', () => {
    ['filterOrigin', 'filterDestination', 'filterFrom', 'filterTo'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    // ניקוי הקודים שנבחרו בהשלמה האוטומטית
    filterOriginAutocomplete?.reset();
    filterDestinationAutocomplete?.reset();
    // היומן ההיסטורי חוזר לברירת המחדל (טיסות עתידיות בלבד)
    const pastToggle = document.getElementById('filterIncludePast');
    if (pastToggle) pastToggle.checked = false;
    if (fromEl) fromEl.min = minDate;
    if (toEl) toEl.min = minDate;
    // ניקוי סימוני התגיות
    document.querySelectorAll('input[name="filterTag"]:checked')
      .forEach(cb => { cb.checked = false; });
    applyMinDates();
    loadCatalog(1);
  });

  // Enter בכל שדה סינון מפעיל חיפוש
  ['filterOrigin', 'filterDestination', 'filterFrom', 'filterTo'].forEach(id => {
    document.getElementById(id)?.addEventListener('keydown', e => {
      if (e.key === 'Enter') loadCatalog(1);
    });
  });
});

/** האם התפקיד של המשתמש המחובר הוא מנהל (מתוך ה-JWT) */
function isAdmin() {
  const token = getToken();
  if (!token) return false;

  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    return payload["http://schemas.microsoft.com/ws/2008/06/identity/claims/role"] === "Admin";
  } catch {
    return false;
  }
}

/** האם מצב ההיסטוריה פעיל (מנהל שסימן "הצגת טיסות שכבר המריאו") */
function includePastEnabled() {
  return isAdmin() && document.getElementById('filterIncludePast')?.checked === true;
}

/** אתחול השלמה אוטומטית לשדה סינון אחד; מחזיר null אם השדות חסרים */
function initFilterAirport(inputId, hiddenId, listId) {
  const input = document.getElementById(inputId);
  const hidden = document.getElementById(hiddenId);
  const list = document.getElementById(listId);

  if (!input || !hidden || !list || typeof createAirportAutocomplete !== 'function') {
    return null;
  }

  return createAirportAutocomplete({ input, hidden, list });
}

/**
 * הקוד שנבחר בהשלמה האוטומטית בלבד. אין נפילה חזרה לטקסט חופשי:
 * אם המשתמש הקליד "אמסטרדם" בלי לבחור מהרשימה — אין קוד, והסינון
 * לא יישלח עבור השדה הזה, במקום לשלוח סינון שלא מסנן כלום.
 */
function selectedAirportCode(hiddenId) {
  return document.getElementById(hiddenId)?.value.trim() ?? '';
}

/**
 * בודק שכל שדה נמל שהוקלד בו טקסט — נבחר מהרשימה.
 * מחזיר הודעה למשתמש, או null אם הכל תקין.
 */
function validateAirportFilters(
  { inputId, hiddenId, label }) {

  const typed = document.getElementById(inputId)?.value.trim() ?? '';
  if (!typed) return null;                       // ריק = אין סינון, תקין

  return selectedAirportCode(hiddenId)
    ? null
    : `בחרו נמל ${label} מהרשימה — או נקו את השדה.`;
}

/** שגיאת ולידציה של הסינון — נבדלת מכשל רשת כדי להציג הודעה מדויקת */
function validationError(message) {
  const error = new Error(message);
  error.name = 'ValidationError';
  return error;
}

/** מחזיר את ערכי הסינון, זורק שגיאה אם הערכים אינם חוקיים */
function buildCatalogParams(page) {
  const params = new URLSearchParams({ pageNumber: page, pageSize: PAGE_SIZE });

  // שדות נמל — רק בחירה מהרשימה נחשבת
  const airportError =
    validateAirportFilters({ inputId: 'filterOrigin', hiddenId: 'filterOriginCode', label: 'מוצא' }) ||
    validateAirportFilters({ inputId: 'filterDestination', hiddenId: 'filterDestinationCode', label: 'יעד' });

  if (airportError) throw validationError(airportError);

  const origin = selectedAirportCode('filterOriginCode');
  const destination = selectedAirportCode('filterDestinationCode');
  const fromDate = document.getElementById('filterFrom')?.value;
  const toDate = document.getElementById('filterTo')?.value;

  // היסטוריה: רק למנהל, ורק אם סומן. השרת מאפס את הדגל למי שאינו מנהל.
  const includePast = includePastEnabled();

  const today = toIsoDate(new Date());

  // עם היסטוריה מותר לסנן גם לתאריכים שעברו (לחיפוש טיסות שהמריאו)
  if (!includePast && fromDate && fromDate < today) {
    throw validationError('לא ניתן לסנן מתאריך שכבר עבר.');
  }
  if (!includePast && toDate && toDate < today) {
    throw validationError('תאריך הסיום לא יכול להיות בעבר.');
  }
  if (fromDate && toDate && toDate < fromDate) {
    throw validationError('תאריך הסיום לא יכול להיות לפני תאריך ההתחלה.');
  }

  if (origin) params.set('originCode', origin.toUpperCase());
  if (destination) params.set('destinationCode', destination.toUpperCase());
  if (fromDate) params.set('fromDate', fromDate);
  if (toDate) params.set('toDate', toDate);
  if (includePast) params.set('includePast', 'true');

  // תגיות מסומנות — נשלחות כשמות, אחת לכל פרמטר (AND בשרת).
  // URLSearchParams.append חוזר על אותו מפתח, וזה מה שה-API מצפה לו.
  const tags = getSelectedTags();
  tags.forEach(tag => params.append('tags', tag));

  return {
    params,
    hasFilter: Boolean(origin || destination || fromDate || toDate || tags.length || includePast)
  };
}

/** שמות התגיות המסומנות בסינון */
function getSelectedTags() {
  return Array.from(document.querySelectorAll('input[name="filterTag"]:checked'))
    .map(cb => cb.value)
    .filter(Boolean);
}

/** טעינת התגיות לכפתורי הסינון — כישלון לא חוסם את שאר הסינון */
async function loadTagFilter() {
  const box = document.getElementById('filterTags');
  if (!box) return;

  try {
    // ציבורי — אין צורך בהרשאת מנהל כדי לסנן
    const tags = await apiFetch('/flights/tags/public', { cache: 'no-store' });

    if (!Array.isArray(tags) || tags.length === 0) {
      document.getElementById('tagsFilter')?.remove();
      return;
    }

    box.innerHTML = tags.map(t => {
      const name = esc(t.name);
      return `<label class="tag-option">
                <input type="checkbox" name="filterTag" value="${name}">
                <span>${name}</span>
              </label>`;
    }).join('');

  } catch (error) {
    console.error('טעינת תגיות הסינון נכשלה:', error);
    // בלי תגיות — מסתירים את האזור כולו, שאר הסינון ממשיך לעבוד
    document.getElementById('tagsFilter')?.remove();
  }
}

async function loadCatalog(page) {
  const list = document.getElementById('flightsList');
  const pagination = document.getElementById('pagination');
  const meta = document.getElementById('flightsMeta');

  hideMessage('message');

  // שלדים בגובה הכרטיסים — כדי שכשהתוצאות מגיעות העמוד לא "יקפוץ"
  const skeletons = Array.from({ length: PAGE_SIZE }, () => `
    <div class="skeleton-card" aria-hidden="true">
      <span class="skeleton-bar is-head"></span>
      <span class="skeleton-box"></span>
      <span class="skeleton-bar is-line"></span>
      <span class="skeleton-bar is-foot"></span>
    </div>`).join('');
  list.innerHTML = skeletons;
  pagination.innerHTML = '';
  meta.textContent = 'טוען טיסות…';

  try {
    // apiFetch מוסיף את API_BASE בעצמו — לכן נתיב יחסי בלבד
    const { params, hasFilter } = buildCatalogParams(page);
    // עם cache: 'no-store' — כל בקשה פוגעת בשרת. ב-Render השרת "נרדם", ולכן
    // הבקשה הראשונה עשויה לקחת 30–60 שניות. קיצוב כדי שלא ייראה כאילו הדף "תקוע/מתרענן".
    const data = await apiFetch(`/flights/catalog?${params.toString()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(70000)
    });

    const items = Array.isArray(data?.items) ? data.items : [];

    if (items.length === 0) {
      meta.textContent = 'לא נמצאו טיסות.';
      list.innerHTML = hasFilter
        ? '<div class="empty">אין טיסות שמתאימות לסינון. נסו לנקות את הסינון.</div>'
        : '<div class="empty">אין טיסות להצגה כרגע.</div>';
      return;
    }

    const totalPages = data.totalPages ?? 1;
    meta.textContent = `נמצאו ${data.totalCount} טיסות · עמוד ${data.pageNumber ?? page} מתוך ${totalPages}`;
    list.innerHTML = items.map(renderFlightCard).join('');
    renderPagination(data, page);
  } catch (err) {
    meta.textContent = '';
    list.innerHTML = '';

    // שגיאת ולידציה שהעלינו בעצמנו (למשל נמל שהוקלד בלי לבחור מהרשימה)
    // אינה כשל רשת — מציגים את ההודעה כמו שהיא, בלי כפתור "ניסיון חוזר".
    if (err?.name === 'ValidationError') {
      showMessage('message', err.message, 'error');
      return;
    }

    // כשל רשת / timeout — מסר ברור עם כפתור ניסיון חוזר (בלי לרענן את העמוד)
    const isNetwork = err?.status === 0
      || err?.name === 'TimeoutError'
      || err?.name === 'AbortError'
      || err?.name === 'TypeError';
    const text = err?.status === 0
      ? err.message                                  // "אין חיבור לשרת ה-API…" — הודעה מדויקת מ-api.js
      : isNetwork
        ? 'השרת לא הגיב בזמן. נסו שוב בעוד רגע.'
        : (err.message || 'לא ניתן לטעון את רשימת הטיסות.');
    showMessage('message', text, 'error');

    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn btn-outline';
    retry.textContent = 'ניסיון חוזר';
    retry.addEventListener('click', () => loadCatalog(page));
    document.getElementById('message')?.appendChild(retry);
  }
}

function renderFlightCard(flight) {
  const departure = formatDateTime(flight.departureTime);
  const arrival = formatDateTime(flight.arrivalTime);

  const priceNumber = Number(flight.price);
  const price = Number.isFinite(priceNumber)
    ? priceNumber.toLocaleString('he-IL', { style: 'currency', currency: 'ILS', maximumFractionDigits: 0 })
    : '';

  const seats = Number(flight.availableSeatsCount) || 0;
  const soldOut = seats === 0;

  // תגיות הטיסה — מגיעות מהשרת כשמות. ריק = אין תגיות
  const tags = Array.isArray(flight.tags) ? flight.tags : [];
  const tagsHtml = tags.length
    ? `<ul class="flight-tags">${tags.map(t => `<li class="flight-tag">${esc(t)}</li>`).join('')}</ul>`
    : '';

  return `
    <article class="flight-card">
      <div class="flight-head">
        <span class="flight-number">${esc(flight.flightNumber)}</span>
        <span class="flight-price">${price}</span>
      </div>

      ${tagsHtml}

<div class="flight-route">
        <div class="route-side">
          <span class="route-code" dir="ltr">${esc(flight.originCode)}</span>
          <span class="route-city">${esc(flight.originCity)}</span>
          <span class="route-time" dir="ltr">${departure}</span>
        </div>
        <div class="route-arrow" aria-hidden="true">←</div>
        <div class="route-side">
          <span class="route-code" dir="ltr">${esc(flight.destinationCode)}</span>
          <span class="route-city">${esc(flight.destinationCity)}</span>
          <span class="route-time" dir="ltr">${arrival}</span>
        </div>
      </div>

        
      

      <div class="flight-foot">
        <span class="seats ${soldOut ? 'seats-none' : ''}">
          ${soldOut ? 'אזל המקום' : `${seats} מקומות פנויים`}
        </span>
        <a class="btn btn-primary ${soldOut ? 'btn-disabled' : ''}"
           href="${soldOut ? '#' : `seats.html?flightId=${encodeURIComponent(flight.id)}`}"
           ${soldOut ? 'aria-disabled="true" tabindex="-1"' : ''}>
          בחירת מושב
        </a>
      </div>
    </article>
  `;
}

function renderPagination(data, fallbackPage) {
  const pagination = document.getElementById('pagination');
  const pageNumber = data.pageNumber ?? fallbackPage;
  const totalPages = data.totalPages ?? 1;

  // שומרים גובה קבוע לעימוד — שלא ייעלם ויחזור (ומושך את העמוד)
  pagination.innerHTML = '';
  if (totalPages <= 1) return;

  const hasPrevious = data.hasPrevious ?? pageNumber > 1;
  const hasNext = data.hasNext ?? pageNumber < totalPages;

  pagination.innerHTML = `
    <button class="btn btn-outline" ${hasPrevious ? '' : 'disabled'} data-page="${pageNumber - 1}">
      הקודם
    </button>
    <span class="page-indicator">עמוד ${pageNumber} מתוך ${totalPages}</span>
    <button class="btn btn-outline" ${hasNext ? '' : 'disabled'} data-page="${pageNumber + 1}">
      הבא
    </button>
  `;

  pagination.querySelectorAll('button[data-page]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = Number(btn.dataset.page);
      if (!target || target < 1 || target > totalPages) return;
      loadCatalog(target);
      // גלילה מיידית (לא חלקה) — גלילה אנימטיבית נראית כמו "העמוד זז לבד"
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
  });
}

function hideMessage(elementId) {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.textContent = '';
  el.className = 'message hidden';
  el.style.display = 'none';
}

/** ממיר Date למחרוזת YYYY-MM-DD לפי השעון המקומי (לא UTC) */
function toIsoDate(d) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-');
}

function formatDateTime(value) {
  const d = parseServerDate(value);
  if (!d) return value ?? '';
  return d.toLocaleString('he-IL', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

