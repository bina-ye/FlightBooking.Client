// כתובת ה-API — זיהוי אוטומטי לפי הסביבה
// פיתוח מקומי: השרת רץ על localhost:5069
// פרודקשן (Render): לקוח סטטי שנטען מדומיין ציבורי → API של Render
//
// עדיף לפתוח את הלקוח דרך אותו פורט/מארח של השרת עצמו (http://localhost:5069).
// אם הלקוח נפתח באמצעות Live Server בפורט אחר, הבקשה לשרת נחשבת "cross-origin"
// ודורשת CORS. במקרה כזה מנגנון "פולינג" של Live Server מרענן את הדף בכל שינוי קובץ.
const API_BASE = (() => {
    const isLocal = ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
    return isLocal
        ? "http://localhost:5069/api"
        : "https://flyby-api-2ebo.onrender.com/api";
})();

// שמירת הטוקן
const TOKEN_KEY = "flightbooking_token";

// מפתחות מצב זמני (sessionStorage) — נשמרים לזמן ההתחברות וחוזרים איתם
const RETURN_TO_KEY = "returnTo";
const PENDING_BOOKING_KEY = "pendingBooking";


function getToken() {
    return localStorage.getItem(TOKEN_KEY);
}


function setToken(token) {
    localStorage.setItem(TOKEN_KEY, token);
}

function clearToken() {
    localStorage.removeItem(TOKEN_KEY);
}
function isLoggedIn() {
    return !!getToken();
}

/* ============================================================
   שמירת יעד חזרה אחרי התחברות
   ------------------------------------------------------------
   בכל מקום שבו נדרשת התחברות שומרים כאן את כתובת הדף הנוכחי,
   ולאחר התחברות מוצלחת חוזרים אליו במקום לדף הבית.
   ============================================================ */

/**
 * מחזיר כתובת בטוחה לחזרה — רק נתיב יחסי פנימי בתוך האתר.
 * דוחה כתובות חיצוניות (http:, //, javascript:) כדי למנוע open redirect.
 */
function getSafeReturnTo(fallback = "index.html") {
    const saved = sessionStorage.getItem(RETURN_TO_KEY);
    if (!saved) return fallback;

    const value = String(saved).trim();

    // must be a relative, same-site path: no scheme, no protocol-relative, no backslashes
    const isUnsafe =
        !value ||
        /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value) ||  // http:, javascript:, data:, ...
        value.startsWith("//") ||
        value.includes("\\");

    return isUnsafe ? fallback : value;
}

/**
 * מעביר למסך ההתחברות תוך שמירת הדף הנוכחי (כולל query) לחזרה אוטומטית.
 * @param {string} [target] כתובת להחזיר אליה בסוף. ברירת מחדל: הדף הנוכחי.
 */
function goToLogin(target) {
    const back = target || (window.location.pathname.split("/").pop() + window.location.search);
    sessionStorage.setItem(RETURN_TO_KEY, back);
    window.location.href = "login.html";
}

/* ============================================================
   שמירת טופס הזמנה בכותרת התחברות (401 בזמן שליחה)
   ------------------------------------------------------------
   כשהטוקן פג בזמן מילוי הטופס, שומרים את שדות הנוסע כדי שלא
   ימלאו הכול מחדש. מספר כרטיס ו-CVV אינם נשמרים מטעמי אבטחה.
   ============================================================ */

function savePendingBooking(data) {
    try {
        sessionStorage.setItem(PENDING_BOOKING_KEY, JSON.stringify(data));
    } catch {
        // אין מקום / מצב פרטי — לא קריטי
    }
}

function takePendingBooking() {
    const raw = sessionStorage.getItem(PENDING_BOOKING_KEY);
    sessionStorage.removeItem(PENDING_BOOKING_KEY);
    if (!raw) return null;

    try {
        const data = JSON.parse(raw);
        return data && typeof data === "object" ? data : null;
    } catch {
        return null;
    }
}

// קריאה כללית ל-API
async function apiFetch(path, options = {}) {
    const headers = {
        "Content-Type": "application/json",
        ...(options.headers || {})
    };

    const token = getToken();
    if (token) {
        headers["Authorization"] = `Bearer ${token}`;
    }

    let response;
    try {
        response = await fetch(`${API_BASE}${path}`, { ...options, headers });
    } catch (err) {
        // TypeError = השרת לא מגיב בכלל (כבוי / לא נטען / חסימת רשת)
        if (err?.name === "TypeError") {
            const e = new Error("אין חיבור לשרת ה-API. ודאו שהשרת רץ על http://localhost:5069.");
            e.status = 0;
            e.cause = err;
            throw e;
        }
        throw err;
    }

    // 401 — הטוקן פג או לא תקין
    if (response.status === 401) {
        clearToken();
    }

    let body = null;
    const text = await response.text();
    if (text) {
        try {
            body = JSON.parse(text);
        } catch {
            body = text;
        }
    }

    if (!response.ok) {
        const message = body?.message
            || body?.title
            || (body?.errors ? Object.values(body.errors).flat().join(" ") : null)
            || `שגיאה (${response.status})`;
        const error = new Error(message);
        error.status = response.status;
        error.body = body;
        throw error;
    }

    return body;
}

// הודעות למשתמש
function showMessage(elementId, text, type = "error") {
    const el = document.getElementById(elementId);
    if (!el) return;
    el.textContent = text;
    el.className = `message message-${type}`;
    el.style.display = text ? "block" : "none";
}

/* ============================================================
   פרסור תאריכים מהשרת
   ------------------------------------------------------------
   השרת שומר את כל הזמנים ב-UTC. אם המחרוזת מגיעה בלי סיומת אזור
   זמן (למשל "2026-12-20T08:00:00"), הדפדפן היה מפרש אותה כשעה
   מקומית — וזו שגיאה של שעתיים-שלוש. לכן מוסיפים "Z" לפני הפרסור.
   ============================================================ */
function parseServerDate(value) {
    if (!value) return null;
    if (value instanceof Date) return value;

    let normalized = String(value);
    // DateTime ללא סיומת אזור זמן מגיע מהשרת כ-UTC
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(normalized)) {
        normalized += "Z";
    }

    const d = new Date(normalized);
    return Number.isNaN(d.getTime()) ? null : d;
}

/** האם התאריך שהגיע מהשרת כבר עבר (לפי UTC)? מחזיר false אם אין תאריך תקין. */
function isPastServerDate(value) {
    const d = parseServerDate(value);
    return d ? d <= new Date() : false;
}

/* ============================================================
   הזמנות — עדכון ומחיקה
   ============================================================ */

// שליפת הזמנה בודדת (נדרש לטופס עריכה — ממלאים את השדות מהשרת)
async function getBooking(id) {
    if (!id) throw new Error("חסר מזהה הזמנה");
    return apiFetch(`/bookings/${id}`);
}

// עדכון הזמנה — PUT מלא. חייב לשלוח את כל השדות + SeatsIds
// מחזיר BookingResponse (200)
async function updateBooking(id, bookingUpdateRequest) {
    if (!id) throw new Error("חסר מזהה הזמנה");
    if (!bookingUpdateRequest) throw new Error("חסרים נתוני עדכון");

    const seatIds = Array.isArray(bookingUpdateRequest.seatIds)
        ? bookingUpdateRequest.seatIds
        : [];
    if (seatIds.length === 0) {
        throw new Error("חובה לבחור לפחות מושב אחד");
    }

    const payload = {
        passengerFullName: (bookingUpdateRequest.passengerFullName || "").trim(),
        passportNumber: (bookingUpdateRequest.passportNumber || "").trim(),
        mealType: Number(bookingUpdateRequest.mealType) || 0,
        kashrutLevel: Number(bookingUpdateRequest.kashrutLevel) || 0,
        specialRequests: bookingUpdateRequest.specialRequests
            ? bookingUpdateRequest.specialRequests.trim()
            : null,
        seatIds: seatIds.map(Number)
    };

    return apiFetch(`/bookings/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload)
    });
}

// ביטול הזמנה (DELETE) — מחזיר 204 ללא גוף
async function cancelBooking(id) {
    if (!id) throw new Error("חסר מזהה הזמנה");

    await apiFetch(`/bookings/${id}`, { method: "DELETE" });
    return true;
}

// רשימת ההזמנות שלי (לתצוגה לפני בחירת הזמנה לעריכה/ביטול)
async function getMyBookings(pageNumber = 1, pageSize = 10) {
    const params = new URLSearchParams({
        pageNumber: String(pageNumber),
        pageSize: String(pageSize)
    });
    return apiFetch(`/bookings/my?${params.toString()}`);
}

// האם המשתמש המחובר הוא מנהל (לפי הטענה בטוקן). משמש רק להצגה —
// ההרשאה האמיתית נבדקת תמיד בשרת.
function isAdmin() {
    try {
        const payload = JSON.parse(atob(getToken().split(".")[1]));
        return payload["http://schemas.microsoft.com/ws/2008/06/identity/claims/role"] === "Admin";
    } catch {
        return false;
    }
}

// כל ההזמנות במערכת (מנהל בלבד) — עם סינון אופציונלי לפי מיל וקוד הזמנה.
// כל סינון נשלח לשרת רק אם הוזן; אחרת הפרמטר לא נכלל בבקשה.
async function getAllBookings({ pageNumber = 1, pageSize = 10, email = "", bookingCode = "" } = {}) {
    const params = new URLSearchParams({
        pageNumber: String(pageNumber),
        pageSize: String(pageSize)
    });

    const trimmedEmail = String(email).trim();
    const trimmedCode = String(bookingCode).trim();

    if (trimmedEmail) params.set("email", trimmedEmail);
    if (trimmedCode) params.set("bookingCode", trimmedCode);

    return apiFetch(`/bookings/all?${params.toString()}`, { cache: "no-store" });
}