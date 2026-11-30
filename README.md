# FlightBooking — צד הלקוח

## תיאור

ממשק Web לצפייה, סינון והזמנת טיסות, המדבר אל FlightBooking.API.
המשתמש יכול לחפש טיסות, לסנן לפי מוצא, יעד וטווח תאריכים, לבחור מושב פנוי,
להשלים הזמנה עם תשלום מדומה, ולנהל את ההזמנות שלו.

## דרישות

דפדפן מודרני בלבד. אין תהליך build ואין תלויות npm — הקבצים מוגשים כפי שהם.

## כתובת ה-API

`API_BASE` מוגדר ב-[js/api.js](js/api.js) ומזוהה אוטומטית לפי הסביבה:

| סביבה | כתובת |
|---|---|
| מקומי (localhost / 127.0.0.1) | `http://localhost:5069/api` |
| פרודקשן (Render) | `https://flyby-api-2ebo.onrender.com/api` |

## הרצה מקומית

1. השרת צריך לרוץ על `http://localhost:5069` — ראו את ריפו השרת.
2. הגישו את הקבצים דרך שרת HTTP מקומי (Live Server, `npx serve`, או `python -m http.server 5500`) — לא דרך `file://`.
3. אם הדף מוגש מפורט אחר, הוסיפו אותו ל-CORS ב-`Program.cs` של השרת.

## מבנה הפרויקט

```
FlightBooking.Client/
  *.html                 מסכי הממשק (11 דפים — ראו טבלת "מסכים")
  css/
    style.css            הסגנון הראשי — נטען בכל המסכים
    flights.css          סגנון ייעודי לדף הקטלוג (flights.html)
  js/
    api.js               שכבת התקשורת — API_BASE, apiFetch, ניהול הטוקן, עזרי תאריך
    auth.js              עזרי התחברות/הרשאה בצד הלקוח
    airport-autocomplete.js   השלמה אוטומטית של שדות תעופה (index, admin)
    index/flights/seats/booking/confirmation/
    my-bookings/booking-details/register/admin/admin-bookings .js
                         סקריפט ייעודי לכל מסך
  images/                תמונות ואייקונים
```

## פרסום ב-Render (Static Site)

הפרויקט סטטי לחלוטין — אין Build Command. הקובץ [render.yaml](render.yaml) מגדיר את השירות:

- **Type**: Static Site
- **Name**: `flyby` (השם היה תפוס — Render הוסיף סיומת)
- **URL בפועל**: `https://flyby-18gb.onrender.com`
- **Build Command**: ריק
- **Publish Directory**: `.`
- **CORS בצד שרת**: חובה להוסיף `https://flyby-18gb.onrender.com` לרשימת ה-Origins המותרים (`Program.cs` בריפו השרת).

## מסכים

| דף | תיאור |
|---|---|
| `index.html` | חיפוש טיסות לפי מוצא, יעד ותאריך |
| `flights.html` | קטלוג כל הטיסות, עם סינון ועימוד מול השרת |
| `seats.html` | מפת מושבים ובחירת מושב פנוי |
| `booking.html` | השלמת הזמנה, תשלום מדומה והעדפות אוכל וכשרות |
| `confirmation.html` | אישור הזמנה עם פרטי הטיסה וההזמנה |
| `my-bookings.html` | ההזמנות של המשתמש המחובר |
| `booking-details.html` | פרטי הזמנה בודדת, כולל עדכון וביטול |
| `login.html` | התחברות |
| `register.html` | הרשמה |
| `admin.html` | הוספת טיסה חדשה (מנהל בלבד) |
| `admin-bookings.html` | כל ההזמנות במערכת, עם סינון לפי מייל וקוד הזמנה (מנהל בלבד) |

## משתמשי דמו

| תפקיד | אימייל | סיסמה |
|---|---|---|
| מנהל | admin@flightbooking.local | Password123! |
| לקוח | customer@flightbooking.local | Password123! |

הסיסמאות נקבעות ב-seed של השרת. אם הוגדרו `Seed:AdminPassword` /
`Seed:CustomerPassword` (ב-User Secrets או במשתני סביבה), אלו הסיסמאות
שישמשו בפועל.

## טיפול בהתנגשות (409)

כשהשרת מחזיר 409 — כלומר המושב נתפס על ידי משתמש אחר בין בחירתו לשמירת ההזמנה —
הדף מציג הודעה ברורה למשתמש ומציע לבחור מושב אחר, בלי לאבד את שאר פרטי ההזמנה.
זהו המצב שבו נבחנת ההתאמה בין השרת ללקוח: השרת מחזיר סטטוס מדויק, והלקוח מתרגם אותו להודעה מובנת.

