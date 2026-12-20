/* ============================================================
   כל ההזמנות — למנהל בלבד
   ============================================================ */

const bookingsList = document.getElementById("bookingsList");
const paginationEl = document.getElementById("pagination");
const bookingsMessage = document.getElementById("bookingsMessage");
const bookingsMeta = document.getElementById("bookingsMeta");
const adminNotice = document.getElementById("adminNotice");

const filterForm = document.getElementById("filterForm");
const bookingsFilter = document.getElementById("bookingsFilter");
const filterEmail = document.getElementById("filterEmail");
const filterBookingCode = document.getElementById("filterBookingCode");
const filterMessage = document.getElementById("filterMessage");

let currentPage = 1;
const pageSize = 12;

// הפריטים בעמוד הנוכחי — נדרשים לבדיקת זמני ההמראה לפני ביטול
let currentItems = [];

// תנאי הסינון הפעילים. נשמרים כדי להעבירם גם בעמודי ההמשך (pagination).
let activeFilters = { email: "", bookingCode: "" };

function hasActiveFilters() {
    return Boolean(activeFilters.email || activeFilters.bookingCode);
}

/* ---------- פורמט ---------- */

function formatDateTime(isoString) {
    if (!isoString) return "—";
    const d = parseServerDate(isoString);
    return d
        ? d.toLocaleString("he-IL", {
            day: "2-digit", month: "2-digit", year: "numeric",
            hour: "2-digit", minute: "2-digit"
        })
        : "—";
}

function formatPrice(amount) {
    return new Intl.NumberFormat("he-IL", {
        style: "currency", currency: "ILS", maximumFractionDigits: 0
    }).format(amount || 0);
}

function escapeHtml(str) {
    return String(str ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
}

const STATUS_LABELS = {
    Pending: "ממתין",
    Confirmed: "מאושר",
    Cancelled: "מבוטל",
    Completed: "הושלם"
};

function statusLabel(raw) {
    return STATUS_LABELS[raw] || raw || "—";
}

/* ---------- כרטיס הזמנה ---------- */

// קישור לפרטי הזמנה — מסמן שהמנהל הגיע מ"כל ההזמנות" ושומר את העמוד והסינון,
// כדי שכפתור "חזרה לכל ההזמנות" בדף הפרטים יחזיר אותו לאותה רשימה.
function detailsHref(bookingId) {
    const params = new URLSearchParams({
        id: String(bookingId),
        from: "all",
        page: String(currentPage)
    });
    if (activeFilters.email) params.set("email", activeFilters.email);
    if (activeFilters.bookingCode) params.set("bookingCode", activeFilters.bookingCode);

    return `booking-details.html?${params.toString()}`;
}

function renderBooking(item) {
    const card = document.createElement("article");
    card.className = "flight-card";

    const isCancelled = String(item.status || "").toLowerCase() === "cancelled";
    // טיסה שכבר המריאה (או יצאה לדרך) — אסור לבטל
    const hasDeparted = isPastServerDate(item.firstDepartureTime);
    const cancelDisabled = isCancelled || hasDeparted;

    card.innerHTML = `
        <div class="flight-main">
            <div class="flight-number">קוד הזמנה: ${escapeHtml(item.bookingReference)}</div>
            <div class="flight-route">
                <span class="badge">${escapeHtml(statusLabel(item.status))}</span>
            </div>
            <div class="flight-time">
                <span><strong>${escapeHtml(item.passengerFullName || "—")}</strong></span>
                <span>${escapeHtml(item.customerEmail || "—")}</span>
                <span>נוצרה: ${formatDateTime(item.createdAt)}</span>
                <span>המראה: ${formatDateTime(item.firstDepartureTime)}</span>
                <span>${item.seatsCount ?? 0} מושבים · ${item.flightsCount ?? 0} טיסות</span>
            </div>
        </div>
        <div class="flight-side">
            <div class="flight-price">${formatPrice(item.totalAmount)}</div>
            <a class="btn btn-secondary" href="${detailsHref(item.id)}">פרטים</a>
            <div class="booking-actions">
                <button type="button" class="btn btn-danger"
                        onclick="cancelBookingRow(${Number(item.id)}, this.dataset.reference)"
                        data-reference="${escapeHtml(item.bookingReference)}"
                        ${cancelDisabled ? "disabled" : ""}
                        ${hasDeparted && !isCancelled ? 'title="לא ניתן לבטל טיסה שכבר המריאה"' : ""}>ביטול</button>
            </div>
        </div>
    `;

    return card;
}

/* ---------- עימוד ---------- */

function renderPagination(pageNumber, totalPages) {
    paginationEl.innerHTML = "";
    if (totalPages <= 1) return;

    const add = (label, page, disabled = false) => {
        const btn = document.createElement("button");
        btn.className = "btn btn-page" + (page === pageNumber ? " active" : "");
        btn.textContent = label;
        btn.disabled = disabled;
        btn.addEventListener("click", () => { currentPage = page; loadAllBookings(); });
        paginationEl.appendChild(btn);
    };

    add("הקודם", pageNumber - 1, pageNumber <= 1);
    for (let p = 1; p <= totalPages; p++) add(String(p), p, p === pageNumber);
    add("הבא", pageNumber + 1, pageNumber >= totalPages);
}

/* ---------- טעינה ---------- */

async function loadAllBookings() {
    showMessage(bookingsMessage, "");

    // שלדים — כדי שהעמוד לא "יקפוץ" בזמן הטעינה
    bookingsList.innerHTML = Array.from({ length: 6 }, () => `
        <div class="skeleton-card" aria-hidden="true">
            <span class="skeleton-bar is-head"></span>
            <span class="skeleton-box"></span>
            <span class="skeleton-bar is-line"></span>
        </div>`).join("");
    paginationEl.innerHTML = "";
    bookingsMeta.textContent = "טוען הזמנות…";

    try {
        const data = await getAllBookings({
            pageNumber: currentPage,
            pageSize,
            email: activeFilters.email,
            bookingCode: activeFilters.bookingCode
        });

        const items = data.items || [];
        currentItems = items;
        bookingsList.innerHTML = "";

        if (items.length === 0) {
            bookingsMeta.textContent = hasActiveFilters() ? "אין תוצאות" : "";
            bookingsList.innerHTML = hasActiveFilters()
                ? '<div class="message message-info" style="display:block">לא נמצאו הזמנות המתאימות לסינון.</div>'
                : '<div class="message message-info" style="display:block">עדיין לא בוצעו הזמנות במערכת.</div>';
            return;
        }

        const totalPages = data.totalPages || Math.ceil((data.totalCount || items.length) / pageSize);
        bookingsMeta.textContent = hasActiveFilters()
            ? `${data.totalCount ?? items.length} תוצאות · עמוד ${currentPage} מתוך ${totalPages}`
            : `${data.totalCount ?? items.length} הזמנות · עמוד ${currentPage} מתוך ${totalPages}`;

        items.forEach(item => bookingsList.appendChild(renderBooking(item)));
        renderPagination(currentPage, totalPages);

    } catch (error) {
        bookingsMeta.textContent = "";
        bookingsList.innerHTML = "";

        if (error.status === 403) {
            adminNotice.style.display = "block";
            showMessage(bookingsMessage, "הדף זמין למנהל בלבד.");
            bookingsMeta.textContent = "אין הרשאה";
        } else {
            showMessage(bookingsMessage,
                error.status === 0
                    ? error.message
                    : (error.message || "לא ניתן לטעון את ההזמנות."));
        }
    }
}

/* ---------- ביטול ---------- */

// מודאל אישור ביטול — מחזיר Promise<boolean>.
// השאלה: האם הביטול נעשה באישור הלקוח?
//   • אישור  → הביטול מתבצע.
//   • ביטול   → הביטול אינו מתבצע.
function askCustomerApproval(bookingReference) {
    return new Promise(resolve => {
        const modal = document.getElementById("cancelModal");
        const question = document.getElementById("cancelModalQuestion");
        const errorEl = document.getElementById("cancelModalError");
        const confirmBtn = document.getElementById("cancelModalConfirm");
        const rejectBtn = document.getElementById("cancelModalReject");
        const closeBtn = document.getElementById("cancelModalClose");

        const finish = answer => {
            modal.classList.remove("open");
            modal.setAttribute("aria-hidden", "true");
            confirmBtn.onclick = rejectBtn.onclick = closeBtn.onclick = null;
            modal.onclick = null;
            document.removeEventListener("keydown", onKeydown);
            resolve(answer);
        };

        const onKeydown = event => {
            if (event.key === "Escape") finish(false);
        };

        question.textContent =
            `ביטול הזמנה ${bookingReference || ""} — האם הביטול נעשה באישור הלקוח?`.replace(/\s+/g, " ");
        errorEl.style.display = "none";

        confirmBtn.onclick = () => finish(true);
        rejectBtn.onclick = () => {
            // הביטול לא יתבצע: מוצגת שגיאה, והמודאל נשאר פתוח עד סגירה מפורשת
            errorEl.textContent = "לא ניתן לבטל את ההזמנה ללא אישור הלקוח.";
            errorEl.style.display = "block";
        };
        closeBtn.onclick = () => finish(false);

        // לחיצה על הרקע סוגרת — כמו ביטול
        modal.onclick = event => {
            if (event.target === modal) finish(false);
        };
        document.addEventListener("keydown", onKeydown);

        modal.classList.add("open");
        modal.setAttribute("aria-hidden", "false");
        confirmBtn.focus();
    });
}

async function cancelBookingRow(id, bookingReference) {
    // הגנה נוספת — גם אם הכפתור נלחץ בדרך עקיפה (קונסולה / קישור ישיר)
    const departure = currentItems.find(item => Number(item.id) === Number(id))?.firstDepartureTime;
    if (isPastServerDate(departure)) {
        showMessage(bookingsMessage, "לא ניתן לבטל טיסה שכבר הייתה.", "error");
        return;
    }

    const approved = await askCustomerApproval(bookingReference);
    if (!approved) return;

    try {
        await apiFetch(`/bookings/${id}`, { method: "DELETE" });
        showMessage(bookingsMessage, "ההזמנה בוטלה בהצלחה", "success");
        await loadAllBookings();
    } catch (error) {
        showMessage(bookingsMessage, error.message);
    }
}

/* ---------- סינון ---------- */

// איסוף תנאי הסינון מהטופס, איפוס לעמוד הראשון וטעינה מהשרת
function applyFilters() {
    activeFilters = {
        email: filterEmail.value.trim(),
        bookingCode: filterBookingCode.value.trim()
    };
    currentPage = 1;

    showMessage("filterMessage",
        hasActiveFilters() ? "מציג תוצאות מסוננות" : "", "success");

    loadAllBookings();
}

function wireFilters() {
    if (!filterForm) return;

    filterForm.addEventListener("submit", event => {
        event.preventDefault();
        applyFilters();
    });

    // "נקה" — מחזיר את הטופס למצבו ההתחלתי ומציג את כל ההזמנות
    filterForm.addEventListener("reset", () => {
        // ה-reset של הדפדפן מתבצע אחרי האירוע — לכן דוחים את הקריאה לתור הבא
        setTimeout(() => {
            activeFilters = { email: "", bookingCode: "" };
            currentPage = 1;
            showMessage("filterMessage", "");
            loadAllBookings();
        }, 0);
    });
}

/* ---------- אתחול ---------- */

(function init() {
    // הסתרת הדף ממי שאינו מנהל — לפני כל קריאה לשרת
    if (!isLoggedIn()) {
        adminNotice.style.display = "block";
        bookingsMeta.textContent = "";
        return;
    }

    if (!isAdmin()) {
        adminNotice.style.display = "block";
        bookingsList.innerHTML = "";
        bookingsMeta.textContent = "";
        return;
    }

    adminNotice.style.display = "none";
    // שורת הסינון נחשפת רק למנהל — כדי שלא תוצג למי שאין הרשאה
    if (bookingsFilter) bookingsFilter.hidden = false;

    // שחזור עמוד/סינון כשחוזרים מדף פרטי הזמנה
    const params = new URLSearchParams(window.location.search);
    const restoredPage = parseInt(params.get("page"), 10);
    if (Number.isInteger(restoredPage) && restoredPage > 0) currentPage = restoredPage;

    activeFilters = {
        email: (params.get("email") || "").trim(),
        bookingCode: (params.get("bookingCode") || "").trim()
    };
    filterEmail.value = activeFilters.email;
    filterBookingCode.value = activeFilters.bookingCode;

    wireFilters();
    loadAllBookings();
})();
