// טופס הוספת טיסה — למנהל בלבד
const flightForm = document.getElementById("flightForm");
const adminMessage = document.getElementById("adminMessage");
const adminNotice = document.getElementById("adminNotice");
const navAdmin = document.getElementById("navAdmin");

// מופעי ההשלמה האוטומטית — מאותחלים ב-init (רק למנהל)
let originAutocomplete = null;
let destinationAutocomplete = null;

// חילוץ התפקיד מתוך ה-JWT
function getUserRole() {
    const token = getToken();
    if (!token) return null;

    try {
        const payload = JSON.parse(atob(token.split(".")[1]));
        return payload["http://schemas.microsoft.com/ws/2008/06/identity/claims/role"] || null;
    } catch {
        return null;
    }
}

// הגנה מפני הזרקת HTML — שמות התגיות מוצגים ב-innerHTML
function esc(str) {
    return String(str ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
}

function showAdminMessage(text, type = "error") {
    adminMessage.textContent = text;
    adminMessage.classList.remove("message-error", "message-info", "message-success");
    if (text) adminMessage.classList.add(`message-${type}`);
    adminMessage.style.display = text ? "block" : "none";
}

// אתחול — הצגת הטופס רק למנהל
(function init() {
    if (getUserRole() !== "Admin") {
        adminNotice.style.display = "block";
        flightForm.hidden = true;
        return;
    }

    adminNotice.style.display = "none";
    flightForm.hidden = false;
    if (navAdmin) navAdmin.hidden = false;

    // השלמה אוטומטית לשדות המוצא והיעד (קוד נשמר בשדות הנסתרים)
    const originInput = document.getElementById("originCode");
    const originValue = document.getElementById("originCodeValue");
    const originList = document.getElementById("originSuggestions");
    const destinationInput = document.getElementById("destinationCode");
    const destinationValue = document.getElementById("destinationCodeValue");
    const destinationList = document.getElementById("destinationSuggestions");

    if (originInput && originValue && originList) {
        originAutocomplete = createAirportAutocomplete({
            input: originInput, hidden: originValue, list: originList
        });
    }
    if (destinationInput && destinationValue && destinationList) {
        destinationAutocomplete = createAirportAutocomplete({
            input: destinationInput, hidden: destinationValue, list: destinationList
        });
    }

    loadTags();

    // תצוגה מקדימה של הזמנים — בכל שינוי בשדות ההמראה/הנחיתה
    const depInput = document.getElementById("departureTime");
    const arrInput = document.getElementById("arrivalTime");
    depInput?.addEventListener("input", updateTimePreview);
    arrInput?.addEventListener("input", updateTimePreview);
})();

// ---------- תצוגה מקדימה של הזמנים ----------
// השרת שומר זמנים ב-UTC. הדפדפן מפרש datetime-local לפי שעון מקומי,
// ואז toISOString() ממיר ל-UTC — ולכן שעה מאוחרת בערב עלולה להזיז
// את התאריך אחורה ביום. התצוגה הזו מציגה את שני הצדדים.

/** מעצב תאריך+שעה בעברית לפי שעון מקומי */
function formatLocal(date) {
    return date.toLocaleString("he-IL", {
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit"
    });
}

/** מעצב תאריך+שעה בעברית לפי שעון UTC, עם ציון אזור הזמן */
function formatUtc(date) {
    return date.toLocaleString("he-IL", {
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit",
        timeZone: "UTC"
    }) + " UTC";
}

/** האם המרה ל-UTC מזיזה את התאריך? (ההמראה בשעות הלילה) */
function dateShiftsToUtc(localDate) {
    return localDate.getDate() !== Number(
        localDate.toISOString().slice(8, 10));
}

function updateTimePreview() {
    const box = document.getElementById("timePreview");
    if (!box) return;

    const depEl = document.getElementById("departureTime");
    const arrEl = document.getElementById("arrivalTime");
    const note = document.getElementById("previewNote");

    const dep = depEl?.value ? new Date(depEl.value) : null;
    const arr = arrEl?.value ? new Date(arrEl.value) : null;

    // אין מה להציג עד שיש זמן המראה תקין
    if (!dep || Number.isNaN(dep.getTime())) {
        box.hidden = true;
        return;
    }

    box.hidden = false;

    document.getElementById("previewDepLocal").textContent = formatLocal(dep);
    document.getElementById("previewDepUtc").textContent = formatUtc(dep);

    document.getElementById("previewArrLocal").textContent =
        arr && !Number.isNaN(arr.getTime()) ? formatLocal(arr) : "—";

    // הזמנים הנגזרים בשרת: צ'ק-אין 3 שעות לפני, עלייה 40 דקות לפני
    const checkIn = new Date(dep.getTime() - 3 * 60 * 60 * 1000);
    const boarding = new Date(dep.getTime() - 40 * 60 * 1000);
    document.getElementById("previewDerived").textContent =
        `צ׳ק-אין ${formatLocal(checkIn)} · עלייה ${formatLocal(boarding)}`;

    // אזהרה כשהתאריך זז בהמרה ל-UTC — הסיבה השכיחה ל"טיסה לא נמצאה"
    if (dateShiftsToUtc(dep)) {
        note.hidden = false;
        note.textContent =
            "שימו לב: שעת ההמראה בשעות הלילה — בהמרה ל-UTC התאריך נשמר " +
            "כיום הקודם. החיפוש בדף הבית יצטרך את התאריך " +
            formatUtc(dep).split(",")[0] + ".";
    } else {
        note.hidden = true;
        note.textContent = "";
    }
}

// טעינת התגיות מהשרת לבורר — כישלון לא חוסם יצירת טיסה,
// פשוט משאיר את הבורר עם הודעה.
async function loadTags() {
    const box = document.getElementById("tagOptions");
    if (!box) return;

    try {
        const tags = await apiFetch("/flights/tags", { cache: "no-store" });

        if (!Array.isArray(tags) || tags.length === 0) {
            box.innerHTML = '<span class="tags-empty">אין תגיות זמינות.</span>';
            return;
        }

        box.innerHTML = tags.map(t => `
            <label class="tag-option">
                <input type="checkbox" name="tagIds" value="${Number(t.id)}">
                <span>${esc(t.name)}</span>
            </label>`).join("");

    } catch (error) {
        console.error("טעינת תגיות נכשלה:", error);
        box.innerHTML = '<span class="tags-empty">לא ניתן לטעון תגיות.</span>';
    }
}

// איסוף התגיות המסומנות בבורר
function getSelectedTagIds() {
    return Array.from(document.querySelectorAll('input[name="tagIds"]:checked'))
        .map(cb => Number(cb.value))
        .filter(Number.isInteger);
}

// שליחת הטופס
flightForm.addEventListener("submit", async event => {
    event.preventDefault();
    showAdminMessage("");

    const flightNumber = document.getElementById("flightNumber").value.trim().toUpperCase();
    // הקוד נלקח מהשדה הנסתר — כלומר חייב נמל שנבחר מהרשימה, לא טקסט חופשי
    const originCode = document.getElementById("originCodeValue").value.trim().toUpperCase();
    const destinationCode = document.getElementById("destinationCodeValue").value.trim().toUpperCase();
    const departureTime = document.getElementById("departureTime").value;
    const arrivalTime = document.getElementById("arrivalTime").value;
    const price = document.getElementById("price").value;
    const gate = document.getElementById("gate").value.trim();
    const aircraftType = document.getElementById("aircraftType").value.trim();

    // ולידציה: המשתמש חייב לבחור נמל מהרשימה בכל אחד מהשדות
    if (!originCode) {
        showAdminMessage("יש לבחור נמל מוצא מהרשימה.");
        return;
    }
    if (!destinationCode) {
        showAdminMessage("יש לבחור נמל יעד מהרשימה.");
        return;
    }

    if (originCode === destinationCode) {
        showAdminMessage("נמל המוצא ונמל היעד חייבים להיות שונים.");
        return;
    }

    // בדיקות מקדימות שתואמות את השרת — כדי לקבל הודעה ברורה ולא 400 סתמי
    const dep = departureTime ? new Date(departureTime) : null;
    const arr = arrivalTime ? new Date(arrivalTime) : null;

    if (!dep || Number.isNaN(dep.getTime()) || !arr || Number.isNaN(arr.getTime())) {
        showAdminMessage("יש להזין זמן המראה וזמן נחיתה תקינים.");
        return;
    }
    if (dep <= new Date()) {
        showAdminMessage("זמן ההמראה חייב להיות בעתיד.");
        return;
    }
    if (arr <= dep) {
        showAdminMessage("זמן הנחיתה חייב להיות אחרי זמן ההמראה.");
        return;
    }
    if (!Number.isFinite(Number(price)) || Number(price) < 1 || Number(price) > 100000) {
        showAdminMessage("המחיר חייב להיות בין 1 ל-100,000 ש\"ח.");
        return;
    }

    const payload = {
        flightNumber,
        originCode,
        destinationCode,
        // datetime-local מחזיר שעה מקומית; dep/arr נבנו ואומתו למעלה
        departureTime: dep.toISOString(),
        arrivalTime: arr.toISOString(),
        price: Number(price),
        gate,
        aircraftType,
        tagIds: getSelectedTagIds()
    };

    try {
        const created = await apiFetch("/flights", {
            method: "POST",
            body: JSON.stringify(payload)
        });

        showAdminMessage(
            `הטיסה ${created.flightNumber} נוצרה בהצלחה (מזהה ${created.id}), עם ${created.availableSeatsCount} מושבים.`,
            "success");

        flightForm.reset();
        // ניקוי ההשלמה האוטומטית — אחרת נשארים טקסט וקוד של הטיסה הקודמת
        if (originAutocomplete) originAutocomplete.reset();
        if (destinationAutocomplete) destinationAutocomplete.reset();
        // ניקוי סימוני התגיות — reset() מחזיר את תיבות הסימון, אבל במפורש ליתר ביטחון
        document.querySelectorAll('input[name="tagIds"]:checked')
            .forEach(cb => { cb.checked = false; });
        // הסתרת התצוגה המקדימה של הזמנים — השדות אופסו
        document.getElementById("timePreview").hidden = true;

    } catch (error) {
        if (error.status === 409) {
            showAdminMessage(`מספר הטיסה ${flightNumber} כבר קיים במערכת.`);
        } else if (error.status === 403) {
            showAdminMessage("אין לך הרשאת מנהל.");
        } else if (error.status === 400) {
            // 400 יכול לכלול מספר שגיאות ולידציה — מציגים את כולן, לא רק את הראשונה
            const body = error.body;
            const details = body?.errors
                ? Object.entries(body.errors)
                    .map(([field, msgs]) => `${field}: ${[].concat(msgs).join(", ")}`)
                    .join(" · ")
                : null;
            showAdminMessage(details || error.message);
            console.warn("400 ValidationProblem:", body);
        } else {
            showAdminMessage("אירעה שגיאה. נסו שוב או פנו לתמיכה.");
            console.error(error);
        }
    }
});