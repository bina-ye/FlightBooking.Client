/* ============================================================
   השלמה אוטומטית לבחירת שדה תעופה
   ------------------------------------------------------------
   כל שדה מורכב מ:
     • input גלוי  — המשתמש מקליד בו (חיפוש חופשי)
     • input נסתר  — מחזיק את קוד IATA שנבחר בפועל (זה שנשלח לשרת)
     • ul          — רשימת ההצעות

   חשוב: הטופס שולח את ה-input הנסתר. אם המשתמש הקליד בלי לבחור
   מהרשימה — השדה הנסתר ריק, והשליחה נחסמת עם הודעה ברורה.
   ============================================================ */

/* הגנה מפני הזרקת HTML — הערכים מוצגים ב-innerHTML.
   מוגדר מקומית ולא נשען על esc() שקיים בקבצים אחרים,
   כדי שהקובץ יעבוד גם בעמוד שאינו טוען אותם. */
function airportEsc(str) {
    return String(str ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
}

function createAirportAutocomplete({ input, hidden, list, onSelect }) {
    let items = [];
    let activeIndex = -1;
    let debounceTimer = null;
    let requestSeq = 0;      // מונע מרוץ בין בקשות — רק האחרונה מנצחת
    let lastQuery = "";

    const DEBOUNCE_MS = 220;

    function closeList() {
        list.hidden = true;
        list.innerHTML = "";
        input.setAttribute("aria-expanded", "false");
        activeIndex = -1;
    }

    function openList() {
        if (!items.length) { closeList(); return; }
        list.hidden = false;
        input.setAttribute("aria-expanded", "true");
    }

    function renderList() {
        list.innerHTML = "";

        items.forEach((airport, index) => {
            const li = document.createElement("li");
            li.className = "airport-suggestion" + (index === activeIndex ? " is-active" : "");
            li.setAttribute("role", "option");
            li.setAttribute("aria-selected", index === activeIndex ? "true" : "false");
            li.dataset.index = String(index);
            li.dataset.code = airport.code;

            // כל הערכים מוצגים ב-innerHTML — לכן עוברים airportEsc()
            li.innerHTML = `
                <span class="airport-suggestion__main">${airportEsc(airport.city)} — ${airportEsc(airport.name)}</span>
                <span class="airport-suggestion__meta">
                    <span class="airport-suggestion__code">${airportEsc(airport.code)}</span>
                    <span class="airport-suggestion__country">${airportEsc(airport.country)}</span>
                </span>`;

            // mousedown ולא click — כדי שזה יקרה לפני איבוד הפוקוס
            li.addEventListener("mousedown", event => {
                event.preventDefault();
                choose(index);
            });

            list.appendChild(li);
        });

        openList();
    }

    function choose(index) {
        const airport = items[index];
        if (!airport) return;

        // מציגים למשתמש תיאור קריא, אבל שומרים את הקוד בשדה הנסתר
        input.value = `${airport.city} — ${airport.name} (${airport.code})`;
        hidden.value = airport.code;
        items = [];
        closeList();

        if (typeof onSelect === "function") onSelect(airport);
    }

    // כשהמשתמש מקליד — מחפשים מחדש; התוצאה הקודמת נזרקת
    async function search(term) {
        const seq = ++requestSeq;

        try {
            const data = await apiFetch(
                `/flights/airports?search=${encodeURIComponent(term)}&limit=20`,
                { cache: "no-store" });

            // הגיעה תשובה מאוחרת של חיפוש קודם — מתעלמים
            if (seq !== requestSeq) return;

            items = Array.isArray(data) ? data : (data.items || []);
            activeIndex = items.length ? 0 : -1;
            if (items.length) renderList(); else closeList();
        } catch {
            if (seq !== requestSeq) return;
            items = [];
            closeList();
        }
    }

    function scheduleSearch(term) {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => search(term), DEBOUNCE_MS);
    }

    input.addEventListener("input", () => {
        const term = input.value.trim();
        // המשתמש שינה את הטקסט — הבחירה הקודמת כבר לא תקפה
        hidden.value = "";
        lastQuery = term;

        if (term.length < 1) {
            items = [];
            closeList();
            return;
        }
        scheduleSearch(term);
    });

    // ניווט מקלדת — נדרש לנגישות ולחוויה נוחה
    input.addEventListener("keydown", event => {
        if (list.hidden && event.key !== "ArrowDown") return;

        switch (event.key) {
            case "ArrowDown":
                event.preventDefault();
                if (list.hidden && items.length) { openList(); break; }
                activeIndex = Math.min(activeIndex + 1, items.length - 1);
                renderList();
                break;

            case "ArrowUp":
                event.preventDefault();
                activeIndex = Math.max(activeIndex - 1, 0);
                renderList();
                break;

            case "Enter":
                // רק אם נבחרה הצעה — אחרת נותנים לטופס להישלח ולתת הודעת שגיאה
                if (!list.hidden && activeIndex >= 0 && items[activeIndex]) {
                    event.preventDefault();
                    choose(activeIndex);
                }
                break;

            case "Escape":
                closeList();
                break;
        }
    });

    input.addEventListener("blur", () => {
        // השהיה קצרה — מאפשרת ל-mousedown של ההצעה להשלים
        setTimeout(closeList, 120);
    });

    input.addEventListener("focus", () => {
        if (items.length) openList();
    });

    // API למקרה שנרצה לאפס מבחוץ
    return {
        reset() {
            items = [];
            activeIndex = -1;
            hidden.value = "";
            lastQuery = "";
            closeList();
        }
    };
}
