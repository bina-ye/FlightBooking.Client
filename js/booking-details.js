// דף פרטי הזמנה בודדת
const detailsEl = document.getElementById("bookingDetails");
const detailsMessage = document.getElementById("detailsMessage");

function formatDateTime(isoString) {
    const date = parseServerDate(isoString);
    return date
        ? date.toLocaleString("he-IL", {
            day: "2-digit", month: "2-digit", year: "numeric",
            hour: "2-digit", minute: "2-digit"
        })
        : "";
}

function formatPrice(amount) {
    return new Intl.NumberFormat("he-IL", {
        style: "currency", currency: "ILS", maximumFractionDigits: 0
    }).format(amount);
}

function showDetailsMessage(text, type = "error") {
    detailsMessage.textContent = text;
    detailsMessage.classList.remove("message-error", "message-info", "message-success");
    if (text) detailsMessage.classList.add(`message-${type}`);
    detailsMessage.style.display = text ? "block" : "none";
}

// הגנה מפני הזרקת HTML — הערכים מוצגים ב-innerHTML
function escapeHtml(str) {
    return String(str ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
}

function renderBooking(booking) {
    // השדות עשויים לחזור ב-PascalCase או ב-camelCase
    const pick = (obj, ...keys) => {
        for (const key of keys) {
            if (obj[key] !== undefined && obj[key] !== null) return obj[key];
        }
        return null;
    };

    const id = pick(booking, "id", "Id");
    const reference = pick(booking, "bookingReference", "BookingReference");
    const status = pick(booking, "status", "Status");
    const createdAt = pick(booking, "createdAt", "CreatedAt");
    const totalAmount = pick(booking, "totalAmount", "TotalAmount");
    const seats = pick(booking, "seats", "Seats") || [];
    const flights = pick(booking, "flights", "Flights") || [];

    detailsEl.innerHTML = `
        <section class="flight-card">
            <div class="flight-main">
                <div class="flight-number">קוד הזמנה: ${escapeHtml(reference ?? "-")}</div>
                <div class="flight-route"><span class="badge">${escapeHtml(status ?? "-")}</span></div>
                <div class="flight-time">
                    <span>נוצרה: ${formatDateTime(createdAt)}</span>
                    <span>מזהה: ${id}</span>
                </div>
            </div>
            <div class="flight-side">
                <div class="flight-price">${formatPrice(totalAmount ?? 0)}</div>
            </div>
        </section>
    `;

    if (flights.length > 0) {
        const list = document.createElement("section");
        list.innerHTML = "<h2>טיסות</h2>";
        flights.forEach(f => {
            const row = document.createElement("div");
            row.className = "flight-card";
            row.innerHTML = `
                <div class="flight-main">
                    <div class="flight-number">${escapeHtml(pick(f, "flightNumber", "FlightNumber") ?? "")}</div>

                    <div class="flight-route">
                        <span class="airport" dir="ltr">${escapeHtml(pick(f, "originCode", "OriginCode") ?? "")}</span>
                        <span class="arrow" aria-hidden="true">←</span>
                        <span class="airport" dir="ltr">${escapeHtml(pick(f, "destinationCode", "DestinationCode") ?? "")}</span>
                    </div>

                   

                    <div class="flight-time">
                        <span>יציאה: ${formatDateTime(pick(f, "departureTime", "DepartureTime"))}</span>
                        <span>נחיתה: ${formatDateTime(pick(f, "arrivalTime", "ArrivalTime"))}</span>
                    </div>
                </div>
            `;
            list.appendChild(row);
        });
        detailsEl.appendChild(list);
    }

    if (seats.length > 0) {
        const seatSection = document.createElement("section");
        seatSection.innerHTML = "<h2>מושבים</h2>";
        const names = seats.map(s => pick(s, "seatNumber", "SeatNumber")).filter(Boolean);
        const p = document.createElement("p");
        p.textContent = names.join(", ");
        seatSection.appendChild(p);
        detailsEl.appendChild(seatSection);
    }

    detailsEl.hidden = false;
}

// קישור "חזרה": מנהל שהגיע ממסך "כל ההזמנות" חוזר לשם (עם עמוד/סינון שנשמרו),
// וזו הרשאה שקיימת רק למנהל. לקוח ממשיך לחזור ל"ההזמנות שלי".
// ה-hidden על שני הקישורים מובטח ע"י מאפיין hidden ב-HTML, גם לפני ש-auth.js רץ.
function setupBackLink() {
    const backLink = document.getElementById("backLink");
    const backToAllLink = document.getElementById("backToAllLink");

    const params = new URLSearchParams(window.location.search);
    const from = params.get("from");

    if (from === "all" && isLoggedIn() && isAdmin()) {
        backLink.hidden = true;
        backToAllLink.hidden = false;

        // משחזרים את העמוד והסינון של המנהל — כדי שישוב לאותה רשימה
        const backParams = new URLSearchParams();
        ["page", "email", "bookingCode"].forEach(key => {
            const value = params.get(key);
            if (value) backParams.set(key, value);
        });
        backToAllLink.href = "admin-bookings.html" +
            (backParams.toString() ? `?${backParams}` : "");
    } else {
        // "from=all" רלוונטי רק למנהל; כל מקרה אחר מקבל את הקישור הרגיל
        backLink.href = "my-bookings.html";
    }
}

(async function init() {
    setupBackLink();

    if (!isLoggedIn()) {
        // קישור התחברות ששומר את דף פרטי ההזמנה הזה (כולל ה-id) לחזרה
        detailsMessage.classList.remove("message-error", "message-info", "message-success");
        detailsMessage.classList.add("message-info");
        detailsMessage.style.display = "block";
        detailsMessage.textContent = "יש להתחבר כדי לצפות בפרטי ההזמנה. ";

        const loginLink = document.createElement("a");
        loginLink.href = "login.html";
        loginLink.textContent = "למעבר להתחברות";
        loginLink.addEventListener("click", event => {
            event.preventDefault();
            goToLogin();
        });

        detailsMessage.appendChild(loginLink);
        return;
    }

    const params = new URLSearchParams(window.location.search);
    const id = params.get("id");

    if (!id) {
        showDetailsMessage("לא צוין מזהה הזמנה.");
        return;
    }

    try {
        const booking = await apiFetch(`/bookings/${id}`);

        if (!booking) {
            showDetailsMessage("לא נמצאו פרטי הזמנה.", "info");
            return;
        }

        renderBooking(booking);
    } catch (error) {
        if (error.status === 404) {
            showDetailsMessage("ההזמנה לא נמצאה.", "info");
        } else if (error.status === 403) {
            showDetailsMessage("אין לך הרשאה לצפות בהזמנה זו.");
        } else {
            showDetailsMessage("אירעה שגיאה בטעינת ההזמנה.");
            console.error(error);
        }
    }
})();